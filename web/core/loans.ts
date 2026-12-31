import { N } from "../i18n";
import { TRF, EXP, uid } from "./util";
import { A, balances, bynRate, db, root, today, ownBalance } from "./model";
import {
  type Extra,
  type Installment,
  type LoanKind,
  type LoanTerms,
  type RateChange,
  type Schedule,
  type Strategy,
  LoanError,
  compare,
  paymentDate,
  schedule,
} from "./loancalc";

/*
 * Loans in the data (db.loans, a setting like any other: SQLite "meta", JSON and Drive backups,
 * never in Money Manager files). Schedules are worked out by loancalc.ts and never stored; no
 * record is ever created from a schedule. Actual payments are the existing records: transfers to
 * the loan's account repay principal, expenses in its interest category pay interest. Several loans
 * may share the category: see interestBook.
 */

export type { Installment, LoanKind, RateChange, Schedule, Strategy };

export interface Scenario {
  id: string;
  name: string;
  strategy: Strategy;
  /** a regular extra payment from a month (YYYY-MM) on; a later entry changes it, 0 stops it */
  regular: { from: string; amount: number }[];
  /** one-off extra payments, with the payment of that month */
  once: { month: string; amount: number }[];
  /** "what if" rate changes from a month (YYYY-MM) on, on top of the loan's own */
  rates?: { from: string; rateBp: number }[];
}

export interface Reconciliation {
  /** the date the balance was true on */
  date: string;
  /** principal still owed then, minor units */
  balance: number;
  /** when it was recorded */
  at: string;
  /** "account": taken from the loan account; "typed": entered by the user */
  from: "account" | "typed";
}

export interface Loan {
  id: string;
  name: string;
  cur: string;
  /** original principal, minor units */
  principal: number;
  /** annual nominal rate at the start, basis points */
  rateBp: number;
  /** a floating rate: the known changes, by date */
  rates: RateChange[];
  kind: LoanKind;
  /** loan start (money received) */
  start: string;
  /** first payment date */
  first: string;
  /** number of monthly payments in the contract */
  term: number;
  /** payment day of the month */
  day: number;
  /** fee with every payment / once at the start, minor units */
  fee: number;
  initialFee: number;
  /** account that holds the debt (negative balance) */
  acc?: string;
  /** expense category of the interest */
  cat?: string;
  /** every reconciliation with the real debt, oldest first; the last one is in force */
  recon: Reconciliation[];
  scenarios: Scenario[];
  created: string;
  /** what the user said about transfers to the account and interest expenses, by record id */
  marks: Record<string, PayMark>;
  /** what an early repayment changes: the term (default), the payment, or the next payments' principal */
  earlyStrategy?: Strategy;
  /** "by": the payment is due by the payment day, any day of the period counts; default "day": on that day */
  due?: "day" | "by";
  /** days before a payment to remind of it; 1 when absent, -1: never */
  remind?: number;
  /** repaid and put away: the last day of the loan and when it was closed */
  closed?: { date: string; at: string };
}

/**
 * A transfer to the loan account, as the user marked it: "own" — a payment of this loan;
 * "early" — of this loan, `early` of it (all of it when missing) repays early; "not" — not this loan.
 * An expense: "own" — interest, "fine" — a penalty for being late, "not".
 */
export interface PayMark {
  as: "own" | "early" | "fine" | "not";
  early?: number;
  /** interest that stays with the loan though its category is not the loan's (the category moved) */
  kept?: boolean;
}

/** The loans, made usable whatever was stored; nothing is dropped. */
export function loans(): Loan[] {
  if (!Array.isArray(db.loans)) db.loans = [];
  for (const l of db.loans as Loan[]) {
    if (!l.id) l.id = uid();
    if (!Array.isArray(l.recon)) l.recon = [];
    if (!Array.isArray(l.scenarios)) l.scenarios = [];
    if (!Array.isArray(l.rates)) l.rates = [];
    if (!l.marks || typeof l.marks !== "object" || Array.isArray(l.marks)) l.marks = {};
    for (const s of l.scenarios) {
      if (!Array.isArray(s.regular)) s.regular = [];
      if (!Array.isArray(s.once)) s.once = [];
      if (s.strategy !== "payment" && s.strategy !== "ahead") s.strategy = "term";
    }
    if (l.kind !== "diff") l.kind = "annuity";
    l.fee ||= 0;
    l.initialFee ||= 0;
  }
  return db.loans;
}
/** Loans still being repaid. */
export const openLoans = (): Loan[] => loans().filter(l => !l.closed);
export const loanById = (id: string): Loan | undefined => loans().find(l => l.id === id);

/** The last date of the contract's schedule. */
export const maturity = (l: Pick<Loan, "first" | "term" | "day">): string =>
  paymentDate(l.first, l.term - 1, l.day);

/** How many contract payments fall on or before a date. */
export function paymentsBy(l: Loan, date: string): number {
  let k = 0;
  while (k < l.term && paymentDate(l.first, k, l.day) <= date) k++;
  return k;
}

/**
 * The schedule from now on: from the original terms, or, after a reconciliation, from the
 * principal really owed on that date over the contract's remaining payments.
 */
export function currentTerms(l: Loan): LoanTerms | null {
  const r = l.recon[l.recon.length - 1];
  const base = contractTerms(l);
  if (!r) return base;
  const done = paymentsBy(l, r.date);
  if (r.balance <= 0 || done >= l.term) return null; // repaid
  return {
    ...base,
    principal: r.balance,
    payments: l.term - done,
    first: paymentDate(l.first, done, l.day),
    initialFee: 0,
    /* paid ahead: the principal keeps to the contract, whatever is owed now */
    ...(l.earlyStrategy === "ahead"
      ? {
          targets: contractRows(l)
            .slice(done)
            .map(x => x.end),
        }
      : {}),
  };
}

/** The terms of the contract as signed, whatever was checked since. */
export function contractTerms(l: Loan): LoanTerms {
  return {
    principal: l.principal,
    rateBp: l.rateBp,
    payments: l.term,
    kind: l.kind,
    first: l.first,
    day: l.day,
    fee: l.fee,
    initialFee: l.initialFee,
    rateChanges: [...l.rates].sort((a, b) => a.from.localeCompare(b.from)),
  };
}

const monthOf = (d: string) => d.slice(0, 7);
/** A scenario's months turned into payment numbers of a schedule starting at `first`. */
export function scenarioExtra(s: Scenario, t: LoanTerms): Extra {
  const n = (month: string) => {
    const k =
      (+month.slice(0, 4) - +t.first.slice(0, 4)) * 12 +
      (+month.slice(5, 7) - +t.first.slice(5, 7));
    return k + 1;
  };
  return {
    strategy: s.strategy,
    regular: s.regular.map(r => ({ from: Math.max(1, n(r.from)), amount: r.amount })),
    once: s.once.filter(o => n(o.month) >= 1).map(o => ({ n: n(o.month), amount: o.amount })),
  };
}

/* ===== Actual payments: transfers to the loan account, shared out between the loans on it ===== */

export interface LoanPayment {
  tx: Tx;
  /** in the loan's currency, minor units */
  amount: number;
  /** the part that repays early */
  early: number;
  /** how it came to this loan: marked by the user, the only loan on the account, or matched */
  how: "mark" | "only" | "auto";
  /** a penalty, not interest */
  fine?: boolean;
}
export interface LoanBook {
  by: Map<string, LoanPayment[]>;
  /** transfers to a loan account that no loan takes and the user has not looked at yet */
  loose: Tx[];
  /** transfers the user turned down: not a payment of any loan of that account */
  rejected: Tx[];
}

const dayNo = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
const contractDates = (l: Loan) =>
  Array.from({ length: l.term }, (_, k) => paymentDate(l.first, k, l.day));
/** The contract payment a date belongs to: the nearest payment date (the earlier one on a tie). */
function nearest(dates: string[], date: string): number {
  const d = dayNo(date);
  let best = 0;
  dates.forEach((x, k) => {
    if (Math.abs(dayNo(x) - d) < Math.abs(dayNo(dates[best]) - d)) best = k;
  });
  return best;
}
/**
 * The contract payment a transfer counts for. Paid "by" a day: every transfer of the period up to
 * that day (after the previous one) counts for it. Paid "on" a day: the nearest payment date.
 */
export function slotOf(l: Loan, dates: string[], date: string): number {
  if (l.due !== "by") return nearest(dates, date);
  const k = dates.findIndex(d => date <= d);
  return k < 0 ? dates.length - 1 : k;
}
function contractRows(l: Loan): Installment[] {
  try {
    return schedule(contractTerms(l)).rows;
  } catch {
    return [];
  }
}
/** A transfer in the loan's currency: what reached the account, or its value at today's rate. */
export function paidIn(l: Loan, x: Tx): number {
  if (l.acc && A[l.acc] && A[l.acc].cur === l.cur) return x.toAmt ?? x.amt;
  return bynRate(l.cur) ? Math.round(x.byn / bynRate(l.cur)) : 0;
}
/** The loan's own period: from the start to a month and a half after its last payment. */
export const during = (l: Loan, date: string) =>
  date >= l.start && (l.closed ? date <= l.closed.date : dayNo(date) <= dayNo(maturity(l)) + 45);

/**
 * Who each transfer to a loan account belongs to. A loan the user marked takes it; otherwise the
 * only loan on the account in its period; with several, the one whose contract payment is nearest
 * in date and amount (days ÷ 30 + relative difference from the planned principal). Records are
 * never changed; marks live in the loans.
 */
export function loanBook(all: Loan[] = loans()): LoanBook {
  const by = new Map<string, LoanPayment[]>(all.map(l => [l.id, []])),
    loose: Tx[] = [],
    rejected: Tx[] = [],
    accs = new Set(all.filter(l => l.acc && A[l.acc]).map(l => l.acc)),
    rows = new Map<string, Installment[]>(),
    dates = new Map<string, string[]>();
  const score = (l: Loan, x: Tx) => {
    if (!dates.has(l.id)) dates.set(l.id, contractDates(l));
    if (!rows.has(l.id)) rows.set(l.id, contractRows(l));
    const ds = dates.get(l.id)!,
      k = slotOf(l, ds, x.date),
      planned = rows.get(l.id)![k]?.principal || 0,
      inside = l.due === "by" && x.date <= ds[k] && (k === 0 || x.date > ds[k - 1]);
    return (
      (inside ? 0 : Math.abs(dayNo(ds[k]) - dayNo(x.date)) / 30) +
      Math.abs(paidIn(l, x) - planned) / Math.max(planned, 1)
    );
  };
  for (const x of db.tx) {
    if (x.type !== TRF || !x.to || !accs.has(x.to) || x.acc === x.to) continue;
    const here = all.filter(l => l.acc === x.to);
    let owner = here.find(l => l.marks[x.id] && l.marks[x.id].as !== "not"),
      how: LoanPayment["how"] = "mark";
    if (!owner) {
      const free = here.filter(l => l.marks[x.id]?.as !== "not" && during(l, x.date));
      if (free.length === 1) [owner, how] = [free[0], "only"];
      else if (free.length > 1) {
        owner = free.map(l => [l, score(l, x)] as const).sort((a, b) => a[1] - b[1])[0][0];
        how = "auto";
      }
    }
    if (!owner) {
      (here.every(l => l.marks[x.id]?.as === "not") ? rejected : loose).push(x);
      continue;
    }
    const m = owner.marks[x.id],
      amount = paidIn(owner, x),
      early = m?.as === "early" ? Math.max(0, Math.min(amount, m.early ?? amount)) : 0;
    by.get(owner.id)!.push({ tx: x, amount, early, how });
  }
  return { by, loose, rejected };
}

/**
 * "Ahead" loans: what was paid in each contract period over the principal due then, by the number of
 * the payment from 0. The surplus lowers what is due next, so nothing has to be marked.
 */
function paidAhead(l: Loan, book: LoanBook): Map<number, number> {
  const out = new Map<number, number>(),
    r = l.recon[l.recon.length - 1],
    from = r ? paymentsBy(l, r.date) : 0,
    ds = contractDates(l),
    rows = contractRows(l),
    paid = new Map<number, number>();
  for (const p of book.by.get(l.id) || []) {
    if (r && p.tx.date <= r.date) continue;
    const k = slotOf(l, ds, p.tx.date);
    paid.set(k, (paid.get(k) || 0) + p.amount);
  }
  let left = r ? r.balance : l.principal;
  for (let k = from; k <= Math.max(-1, ...paid.keys()) && k < rows.length; k++) {
    const due = Math.max(0, left - rows[k].end),
      over = Math.min(left - due, (paid.get(k) || 0) - due),
      extra = over > Math.max(100, due / 100) ? over : 0;
    if (extra) out.set(k, extra);
    left -= due + extra;
  }
  return out;
}

/** Early repayments of the records, as extra payments of the current schedule. */
export function actualExtra(l: Loan, book: LoanBook = loanBook()): Extra | undefined {
  const t = currentTerms(l);
  if (!t) return undefined;
  const r = l.recon[l.recon.length - 1],
    done = r ? paymentsBy(l, r.date) : 0,
    ds = contractDates(l),
    once: { n: number; amount: number }[] = [];
  if (l.earlyStrategy === "ahead") {
    for (const [k, amount] of paidAhead(l, book))
      if (k >= done) once.push({ n: k - done + 1, amount });
    return { strategy: "ahead", once };
  }
  for (const p of book.by.get(l.id) || []) {
    if (!p.early || (r && p.tx.date <= r.date)) continue;
    const k = slotOf(l, ds, p.tx.date);
    if (k >= done) once.push({ n: k - done + 1, amount: p.early });
  }
  return once.length ? { strategy: l.earlyStrategy || "term", once } : undefined;
}

export interface PaidInstallment {
  /** contract payment number, from 1 */
  n: number;
  date: string;
  /** regular principal expected */
  planned: number;
  /** regular principal paid: the transfers less their early parts */
  paid: number;
  early: number;
  payments: LoanPayment[];
  status: "ok" | "less" | "more" | "missed" | "ahead";
}

/**
 * The schedule next to the records: for each contract payment, the transfers nearest to it, from
 * the first recorded payment (or the last check) on, up to the next payment.
 */
export function paidSchedule(l: Loan, book: LoanBook = loanBook()): PaidInstallment[] {
  const mine = book.by.get(l.id) || [];
  if (!mine.length) return [];
  const ds = contractDates(l);
  /* a loan whose terms give no schedule, as from a damaged copy */
  if (!ds.length) return [];
  const base = contractRows(l),
    plan = loanState(l, balances(), book).plan,
    planned = new Map((plan?.rows || []).map(r => [r.date, r.principal])),
    buckets = ds.map(() => [] as LoanPayment[]),
    r = l.recon[l.recon.length - 1];
  for (const p of mine) buckets[slotOf(l, ds, p.tx.date)].push(p);
  const firstPaid = buckets.findIndex(b => b.length),
    from = Math.max(firstPaid, r ? paymentsBy(l, r.date) : 0),
    next = ds.findIndex(d => d >= today),
    to = l.closed ? lastSlot(l, ds, buckets) : next < 0 ? ds.length - 1 : next,
    ahead = l.earlyStrategy === "ahead" ? paidAhead(l, book) : null;
  const out: PaidInstallment[] = [];
  for (let k = from; k <= to; k++) {
    const pays = buckets[k],
      early = ahead ? ahead.get(k) || 0 : pays.reduce((a, p) => a + p.early, 0),
      paid = pays.reduce((a, p) => a + p.amount, 0) - early,
      want = planned.get(ds[k]) ?? base[k]?.principal ?? 0,
      tol = Math.max(100, Math.round(want / 100)),
      status: PaidInstallment["status"] = !pays.length
        ? !want && ds[k] < today
          ? "ok"
          : ds[k] < today
            ? "missed"
            : "ahead"
        : paid < want - tol
          ? "less"
          : paid > want + tol
            ? "more"
            : "ok";
    out.push({ n: k + 1, date: ds[k], planned: want, paid, early, payments: pays, status });
  }
  return out;
}

/** One payment of a loan in a period, with what the records say about it. */
export interface LoanRow {
  loan: Loan;
  date: string;
  /** what is still to pay (all of the payment when it is done, to show it), in the loan's currency */
  sum: number;
  /** the principal in `sum` */
  principal: number;
  state: "paid" | "short" | "missed" | "due";
}
/** The payments of the loans still being repaid that fall in [from, to], by date. */
export function loanRows(from: string, to: string, book: LoanBook = loanBook()): LoanRow[] {
  const out: LoanRow[] = [];
  for (const loan of openLoans()) {
    const plan = new Map(
        (loanState(loan, balances(), book).plan?.rows || []).map(r => [r.date, r] as const)
      ),
      facts = new Map(paidSchedule(loan, book).map(r => [r.date, r] as const));
    for (const date of new Set([...plan.keys(), ...facts.keys()])) {
      if (date < from || date > to) continue;
      const row = plan.get(date),
        fact = facts.get(date),
        state: LoanRow["state"] =
          fact?.status === "ok" || fact?.status === "more"
            ? "paid"
            : fact?.status === "less"
              ? "short"
              : fact?.status === "missed"
                ? "missed"
                : "due",
        short = state === "short" ? fact!.planned - fact!.paid : 0,
        sum = short || (row?.total ?? fact!.planned);
      out.push({
        loan,
        date,
        sum,
        principal: short || Math.min(sum, row?.principal ?? fact!.planned),
        state,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The last contract payment of a closed loan: the last one due by then or paid at all. */
function lastSlot(l: Loan, ds: string[], buckets: unknown[][]): number {
  const due = ds.filter(d => d <= l.closed!.date).length - 1,
    paid = buckets.reduce((a: number, b, k) => (b.length ? k : a), 0);
  return Math.max(0, due, paid);
}

/* ===== Interest: expenses in the category of one loan or of several ===== */

/** The loans whose interest category holds this one; a loan set to the subcategory itself goes first. */
export function interestLoans(cat: string | undefined, all: Loan[] = loans()): Loan[] {
  if (!cat) return [];
  const exact = all.filter(l => l.cat === cat);
  return exact.length ? exact : all.filter(l => l.cat && l.cat === root(cat));
}
/** An expense in the loan's currency. */
export const interestIn = (l: Loan, x: Pick<Tx, "acc" | "amt" | "byn">): number =>
  A[x.acc] && A[x.acc].cur === l.cur
    ? x.amt
    : bynRate(l.cur)
      ? Math.round(x.byn / bynRate(l.cur))
      : 0;

/** The schedule's row a date belongs to: the current plan's, before its start the contract's. */
type Rows = Map<string, { dates: string[]; plan: Map<string, Installment>; base: Installment[] }>;
function rowAt(
  l: Loan,
  date: string,
  seen: Rows
): { row?: Installment; k: number; dates: string[] } {
  let r = seen.get(l.id);
  if (!r) {
    const plan = loanState(l).plan;
    r = {
      dates: contractDates(l),
      plan: new Map((plan?.rows || []).map(x => [x.date, x])),
      base: contractRows(l),
    };
    seen.set(l.id, r);
  }
  const k = slotOf(l, r.dates, date);
  return { row: r.plan.get(r.dates[k]) || r.base[k], k, dates: r.dates };
}

export interface InterestGuess {
  loan: Loan;
  /** interest the schedule expects around that date (with the fee of the payment, if any) */
  expected: number;
  /** how far the record is from it: relative difference of the sums + days ÷ 30 */
  score: number;
}
/**
 * Whose interest an expense looks like, the likeliest first. `sure` only when the sum is within 30%
 * of the schedule and no other loan is nearly as close; otherwise the user is asked.
 */
export function guessInterest(
  among: Loan[],
  x: Pick<Tx, "acc" | "amt" | "byn" | "date">,
  seen: Rows = new Map()
): { list: InterestGuess[]; sure: Loan | null } {
  const off = new Map<string, number>(),
    list = among
      .map(l => {
        const { row, k, dates } = rowAt(l, x.date, seen),
          sum = interestIn(l, x),
          want = row ? [row.interest, row.interest + row.fee].filter(w => w > 0) : [],
          gap = (w: number) => Math.abs(sum - w) / Math.max(sum, w),
          best = want.sort((a, b) => gap(a) - gap(b))[0] || 0,
          inside = l.due === "by" && x.date <= dates[k] && (k === 0 || x.date > dates[k - 1]);
        off.set(l.id, best ? gap(best) : 1);
        return {
          loan: l,
          expected: row ? row.interest + row.fee : 0,
          score: off.get(l.id)! + (inside ? 0 : Math.abs(dayNo(dates[k]) - dayNo(x.date)) / 30),
        };
      })
      .sort((a, b) => a.score - b.score),
    [a, b] = list;
  return {
    list,
    sure: a && off.get(a.loan.id)! <= 0.3 && (!b || b.score - a.score >= 0.1) ? a.loan : null,
  };
}

type InterestOwner = { loan: Loan; how: LoanPayment["how"] } | "loose" | "not" | null;
/**
 * The loan an interest expense belongs to: the one the user marked; the only one of the category;
 * with several, the only one running on that day or the one its schedule points to. "loose": it
 * cannot be told; "not": turned down, or no loan of the category was running; null: no interest.
 */
function interestOwner(x: Tx, all: Loan[], seen: Rows): InterestOwner {
  if (x.type !== EXP) return null;
  const here = interestLoans(x.cat, all),
    own = (l: Loan) => !!l.marks[x.id] && l.marks[x.id].as !== "not",
    /* a penalty may be written in a category of its own, a payment's half anywhere */
    marked =
      here.find(own) ||
      all.find(l => l.marks[x.id]?.as === "fine" || (!!(x.pay || l.marks[x.id]?.kept) && own(l)));
  if (marked) return { loan: marked, how: "mark" };
  if (!here.length) return null;
  const free = here.filter(l => l.marks[x.id]?.as !== "not");
  if (!free.length) return "not";
  if (here.length === 1) {
    const c = here[0].closed;
    return c && x.date > c.date ? "not" : { loan: here[0], how: "only" };
  }
  const live = free.filter(l => during(l, x.date));
  if (!live.length) return "not";
  /* the rest were turned down or not running */
  if (live.length === 1) return { loan: live[0], how: "only" };
  const { sure } = guessInterest(live, x, seen);
  return sure ? { loan: sure, how: "auto" } : "loose";
}
/** Interest expenses shared out between the loans, like loanBook does with transfers. */
export function interestBook(all: Loan[] = loans()): LoanBook {
  const by = new Map<string, LoanPayment[]>(all.map(l => [l.id, []])),
    loose: Tx[] = [],
    rejected: Tx[] = [],
    seen: Rows = new Map();
  if (all.length)
    for (const x of db.tx) {
      const o = interestOwner(x, all, seen);
      if (o === "loose") loose.push(x);
      else if (o === "not") rejected.push(x);
      else if (o)
        by.get(o.loan.id)!.push({
          tx: x,
          amount: interestIn(o.loan, x),
          early: 0,
          how: o.how,
          ...(o.loan.marks[x.id]?.as === "fine" ? { fine: true } : {}),
        });
    }
  return { by, loose, rejected };
}

/* ===== One payment written as two records ===== */

/** The other records of the same loan payment. */
export const payPartners = (x: Tx | undefined): Tx[] =>
  x?.pay ? db.tx.filter(y => y.pay === x.pay && y.id !== x.id) : [];
export const isFine = (x: Tx): boolean => loans().some(l => l.marks[x.id]?.as === "fine");
/** What a record of a payment is, to be translated. */
export const partName = (x: Tx): string =>
  x.type === TRF ? N("Тело") : isFine(x) ? N("Штраф") : N("Проценты");

/**
 * What the schedule expects of a payment made on a date, or of the installment `due`: principal and
 * interest (with the payment's fee). An installment that has transfers already gives way to the next.
 */
export function plannedSplit(l: Loan, date: string, due = "") {
  const seen: Rows = new Map(),
    at = rowAt(l, due || date, seen);
  let { row } = at;
  /* with no principal due (paid ahead) the interest alone is the payment */
  const paid = [loanBook(), ...(row && !row.principal ? [interestBook()] : [])].some(b =>
    (b.by.get(l.id) || []).some(p => !p.fine && slotOf(l, at.dates, p.tx.date) === at.k)
  );
  if (!due && paid && date > at.dates[at.k] && at.dates[at.k + 1])
    row = rowAt(l, at.dates[at.k + 1], seen).row;
  return {
    date: row?.date || "",
    body: row ? row.principal : 0,
    interest: row ? row.interest + row.fee : 0,
  };
}

/** The loan a record pays, principal or interest, as the books read it, or null. */
export function txLoan(x: Tx, book?: LoanBook): { loan: Loan; early: boolean } | null {
  if (x.type === EXP) {
    const o = interestOwner(x, loans(), new Map());
    return o && typeof o === "object" ? { loan: o.loan, early: false } : null;
  }
  if (x.type !== TRF) return null;
  book ??= loanBook();
  for (const l of loans()) {
    const p = (book.by.get(l.id) || []).find(q => q.tx.id === x.id);
    if (p) return { loan: l, early: p.early > 0 };
  }
  return null;
}

/**
 * From the record form: this transfer or interest belongs to that loan (early or not), or to none.
 * `sum` is the part repaid early: null for all of it, left out to keep what was said before.
 */
export function setTxLoan(x: Tx, loanId: string, early: boolean, sum?: number | null) {
  const l = loanId ? loanById(loanId) : undefined;
  /* only a part of it repaid early: still that part; a penalty stays one */
  if (l && x.type === EXP && l.marks[x.id]?.as === "fine") return markPayment(l, x.id, "fine");
  if (l) {
    const part = sum === undefined ? l.marks[x.id]?.early : (sum ?? undefined);
    return markPayment(l, x.id, early ? "early" : "own", early ? part : undefined);
  }
  const here = x.type === EXP ? interestLoans(x.cat) : loans().filter(o => o.acc && o.acc === x.to);
  for (const o of here) o.marks[x.id] = { as: "not" };
}

/** Marks a transfer or an interest expense: this loan's payment, an early repayment (of `early`, all when missing) or another loan's. */
export function markPayment(l: Loan, txId: string, as: PayMark["as"] | "", early?: number) {
  for (const o of loans()) if (o !== l && as && as !== "not") delete o.marks[txId];
  if (!as) delete l.marks[txId];
  else l.marks[txId] = early != null && as === "early" ? { as, early } : { as };
}

export interface LoanState {
  terms: LoanTerms | null;
  plan: Schedule | null;
  /** principal owed today: the account balance when linked, otherwise the plan's */
  owed: number;
  owedFrom: "account" | "plan" | "repaid" | "records";
  next: Installment | null;
  error: string;
}

/** The plan (with the early repayments of the records) and where it stands today. */
export function loanState(
  l: Loan,
  bal: Record<string, number> = balances(),
  book?: LoanBook
): LoanState {
  let terms: LoanTerms | null = null,
    plan: Schedule | null = null,
    error = "";
  try {
    terms = currentTerms(l);
    plan = terms ? schedule(terms, l.acc ? actualExtra(l, book || loanBook()) : undefined) : null;
  } catch (e) {
    error = e instanceof LoanError ? e.message : String(e);
  }
  if (l.closed) return { terms, plan, owed: 0, owedFrom: "repaid", next: null, error };
  const next = plan?.rows.find(r => r.date >= today) || null,
    acc = l.acc && A[l.acc] && A[l.acc].cur === l.cur ? l.acc : "",
    shared = !!acc && loans().filter(x => x.acc === acc).length > 1;
  if (acc && !shared)
    return {
      terms,
      plan,
      owed: Math.max(0, -ownBalance(A[acc], bal[acc])),
      owedFrom: "account",
      next,
      error,
    };
  if (shared) {
    /* several loans on one account: what this one started from less what was paid to it since */
    const r = l.recon[l.recon.length - 1],
      since = r ? r.date : "",
      paid = ((book || loanBook()).by.get(l.id) || [])
        .filter(p => !since || p.tx.date > since)
        .reduce((a, p) => a + p.amount, 0);
    return {
      terms,
      plan,
      owed: Math.max(0, (r ? r.balance : l.principal) - paid),
      owedFrom: "records",
      next,
      error,
    };
  }
  if (!plan) return { terms, plan, owed: 0, owedFrom: "repaid", next, error };
  const past = plan.rows.filter(r => r.date < today);
  return {
    terms,
    plan,
    owed: past.length ? past[past.length - 1].end : plan.rows[0].begin,
    owedFrom: "plan",
    next,
    error,
  };
}

/**
 * The loan's rate changes with a scenario's "what if" ones: known changes before the scenario's
 * first one stay, later ones give way to it.
 */
export function scenarioRates(l: Loan, s: Scenario): RateChange[] | undefined {
  if (!s.rates?.length) return undefined;
  const own = s.rates.map(c => ({ from: c.from + "-01", rateBp: c.rateBp })),
    first = own.map(c => c.from).sort()[0];
  return [...l.rates.filter(c => c.from < first), ...own].sort((a, b) =>
    a.from.localeCompare(b.from)
  );
}

/** Every scenario of the loan against the plan without extra payments. */
export function loanComparison(l: Loan, book?: LoanBook) {
  const t = currentTerms(l);
  if (!t) return [];
  const done = l.acc ? actualExtra(l, book || loanBook()) : undefined;
  return compare(t, [
    { name: "", extra: done },
    ...l.scenarios.map(s => {
      const x = scenarioExtra(s, t);
      return {
        name: s.name,
        extra: { ...x, once: [...(x.once || []), ...(done?.once || [])] },
        rateChanges: scenarioRates(l, s),
      };
    }),
  ]);
}

/** The rate in force on a date. */
export function rateOn(l: Loan, date: string): number {
  let rate = l.rateBp,
    at = "";
  for (const c of l.rates)
    if (c.from <= date && c.from >= at) {
      at = c.from;
      rate = c.rateBp;
    }
  return rate;
}

/** What the records say was paid in a month, principal and interest, in the loan's currency. */
export function actualIn(l: Loan, month: string): { principal: number; interest: number } | null {
  if (!l.acc || !A[l.acc]) return null;
  const sum = (b: LoanBook) =>
    (b.by.get(l.id) || [])
      .filter(p => !p.fine && monthOf(p.tx.date) === month)
      .reduce((s, p) => s + p.amount, 0);
  return { principal: sum(loanBook()), interest: sum(interestBook()) };
}

/** Interest actually paid in a year (records), or null without an interest category. */
export function interestPaid(l: Loan, year: string, book = interestBook()): number | null {
  const mine = book.by.get(l.id) || [];
  if (!l.cat && !mine.length) return null;
  return mine.filter(p => !p.fine && p.tx.date.startsWith(year)).reduce((s, p) => s + p.amount, 0);
}

/* ===== A closed loan: what the contract asked for and what was really paid ===== */

/** The day a loan would be closed on: its last recorded payment, or today. */
export function lastPaid(l: Loan): string {
  const all = [loanBook(), interestBook()].flatMap(b => b.by.get(l.id) || []).map(p => p.tx.date);
  return (
    all
      .filter(d => d <= today)
      .sort()
      .pop() || today
  );
}
/** Nothing left to pay by the records or by a check, a trifle aside. */
export function repaid(l: Loan, st: LoanState = loanState(l)): boolean {
  if (l.closed) return false;
  if (st.owedFrom === "repaid") return true;
  /* an account that never held the debt is empty too: something must have been paid */
  return (
    (st.owedFrom === "account" || st.owedFrom === "records") &&
    st.owed <= Math.max(100, l.principal / 1000) &&
    (loanBook().by.get(l.id) || []).length > 0
  );
}
export function closeLoan(l: Loan, date: string): string {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date > today) return N("Неверная дата");
  if (date < l.start) return N("Дата раньше выдачи кредита");
  l.closed = { date, at: today };
  return "";
}
export const reopenLoan = (l: Loan) => void delete l.closed;

export interface ReportRow {
  /** contract payment number, from 1 */
  n: number;
  date: string;
  plan: { principal: number; interest: number };
  fact: { principal: number; interest: number; fine: number };
  /** the day the principal due was all there (or the last transfer), "" without any */
  paidOn: string;
  /** days after the payment date; 0 in time */
  late: number;
  missed: boolean;
}
export interface LoanReport {
  rows: ReportRow[];
  /** by the contract, all of it; interest includes the fees of payments */
  contract: { principal: number; interest: number; total: number; months: number; last: string };
  /** by the records */
  fact: {
    principal: number;
    interest: number;
    fines: number;
    total: number;
    months: number;
    last: string;
  };
  /** contract payments that were not needed */
  spared: { months: number; principal: number; interest: number };
  /** payments with interest due, and how many of them have it in the records */
  due: number;
  covered: number;
  /** the records hold all of the principal */
  whole: boolean;
  /** early repayments marked (or, paid ahead, worked out) */
  early: number;
  earlyTimes: number;
  /** interest (and fees) saved by paying early, by the model of the schedule */
  saved: number;
  late: number;
  lateMost: number;
  missed: number;
}
/** The contract next to the records, for a closed loan; null when the terms give no schedule. */
export function loanReport(l: Loan): LoanReport | null {
  const base = contractRows(l),
    end = l.closed?.date || today;
  if (!base.length) return null;
  const book = loanBook(),
    ds = contractDates(l),
    slots = () => ds.map(() => [] as LoanPayment[]),
    [body, cost] = [slots(), slots()];
  for (const p of book.by.get(l.id) || []) body[slotOf(l, ds, p.tx.date)].push(p);
  for (const p of interestBook().by.get(l.id) || []) cost[slotOf(l, ds, p.tx.date)].push(p);
  const sum = (a: LoanPayment[]) => a.reduce((s, p) => s + p.amount, 0),
    to = lastSlot(
      { ...l, closed: l.closed || { date: end, at: end } },
      ds,
      ds.map((d, k) => [...body[k], ...cost[k]])
    ),
    /* the principal due as the app worked it out then, early repayments counted */
    due = new Map(paidSchedule(l, book).map(r => [r.n, r]));
  const rows: ReportRow[] = [];
  for (let k = 0; k <= to; k++) {
    const pays = [...body[k]].sort((a, b) => a.tx.date.localeCompare(b.tx.date)),
      r = due.get(k + 1),
      want = r ? r.planned : 0,
      enough = want - Math.max(100, want / 100);
    let had = 0,
      paidOn = "";
    for (const p of pays) {
      paidOn = p.tx.date;
      had += p.amount;
      if (had >= enough) break;
    }
    rows.push({
      n: k + 1,
      date: ds[k],
      plan: { principal: base[k].principal, interest: base[k].interest + base[k].fee },
      fact: {
        principal: sum(pays),
        interest: sum(cost[k].filter(p => !p.fine)),
        fine: sum(cost[k].filter(p => p.fine)),
      },
      paidOn,
      late: paidOn && want > 0 ? Math.max(0, dayNo(paidOn) - dayNo(ds[k])) : 0,
      missed: r?.status === "missed",
    });
  }
  const total = (f: (r: ReportRow) => number, of = rows) => of.reduce((s, r) => s + f(r), 0),
    rest = base.slice(to + 1),
    interest = base.reduce((s, r) => s + r.interest + r.fee, 0),
    fact = {
      principal: total(r => r.fact.principal),
      interest: total(r => r.fact.interest),
      fines: total(r => r.fact.fine),
    };
  /* early repayments put into the contract's schedule from its first day */
  const own = { ...l, recon: [] },
    once =
      l.earlyStrategy === "ahead"
        ? [...paidAhead(own, book)].map(([k, amount]) => ({ n: k + 1, amount }))
        : (book.by.get(l.id) || [])
            .filter(p => p.early)
            .map(p => ({ n: slotOf(l, ds, p.tx.date) + 1, amount: p.early }));
  let model = interest;
  try {
    model = schedule(contractTerms(l), { strategy: l.earlyStrategy || "term", once })
      .rows.slice(0, to + 1)
      .reduce((s, r) => s + r.interest + r.fee, 0);
  } catch {
    // no model: nothing is claimed as saved
  }
  const asked = rows.filter(r => r.plan.interest > 0);
  return {
    rows,
    contract: {
      principal: l.principal,
      interest: interest + l.initialFee,
      total: l.principal + interest + l.initialFee,
      months: l.term,
      last: ds[ds.length - 1],
    },
    fact: {
      ...fact,
      total: fact.principal + fact.interest + fact.fines,
      months: to + 1,
      last: end,
    },
    spared: {
      months: rest.length,
      principal: rest.reduce((s, r) => s + r.principal, 0),
      interest: rest.reduce((s, r) => s + r.interest + r.fee, 0),
    },
    due: asked.length,
    covered: asked.filter(r => r.fact.interest > 0).length,
    whole: Math.abs(fact.principal - l.principal) <= Math.max(100, l.principal / 100),
    early: once.reduce((s, o) => s + o.amount, 0),
    earlyTimes: once.length,
    saved: Math.max(0, interest - model),
    late: rows.filter(r => r.late > 0).length,
    lateMost: Math.max(0, ...rows.map(r => r.late)),
    missed: rows.filter(r => r.missed).length,
  };
}

export interface LoanInput {
  name: string;
  cur: string;
  principal: number;
  rateBp: number;
  rates: RateChange[];
  kind: LoanKind;
  start: string;
  first: string;
  term: number;
  day: number;
  fee: number;
  initialFee: number;
  acc: string;
  cat: string;
  earlyStrategy?: Strategy;
  due?: "day" | "by";
  remind?: number;
}

/** What is wrong with a loan as typed, as texts to translate. */
/** What is wrong with a loan's terms, each with the field it is about. */
export function loanProblems(x: LoanInput): [field: string, text: string][] {
  const out: [string, string][] = [],
    date = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d),
    sum = (k: number) => Number.isSafeInteger(k) && k >= 0,
    rate = (bp: number) => Number.isSafeInteger(bp) && bp >= 0 && bp <= 100000;
  if (!x.name.trim()) out.push(["name", N("Введите название")]);
  if (!(Number.isSafeInteger(x.principal) && x.principal > 0))
    out.push(["principal", N("Сумма кредита должна быть больше нуля")]);
  if (!rate(x.rateBp)) out.push(["rate", N("Ставка от 0 до 1000 %")]);
  if (!(Number.isSafeInteger(x.term) && x.term >= 1 && x.term <= 600))
    out.push(["term", N("Срок от 1 до 600 месяцев")]);
  if (!date(x.start)) out.push(["start", N("Укажите дату выдачи")]);
  if (!date(x.first)) out.push(["first", N("Укажите дату первого платежа")]);
  else if (date(x.start) && x.first < x.start)
    out.push(["first", N("Первый платёж не может быть раньше выдачи")]);
  if (!(x.day >= 1 && x.day <= 31)) out.push(["day", N("День платежа от 1 до 31")]);
  if (!sum(x.fee)) out.push(["fee", N("Комиссия с платежа: введите сумму, например 12,50")]);
  if (!sum(x.initialFee))
    out.push(["initialFee", N("Комиссия при выдаче: введите сумму, например 12,50")]);
  x.rates.forEach((c, i) => {
    if (!date(c.from) || !rate(c.rateBp)) out.push(["rates" + i, N("Проверьте изменения ставки")]);
  });
  if (x.acc && A[x.acc] && A[x.acc].cur !== x.cur)
    out.push(["acc", N("Валюта кредита и счёта должна совпадать")]);
  if (!out.length) {
    try {
      schedule({ ...x, payments: x.term, rateChanges: x.rates });
    } catch (e) {
      if (e instanceof LoanError)
        out.push(["rate", N("С такими условиями кредит не гасится: платёж меньше процентов")]);
    }
  }
  return out;
}
export const checkLoan = (x: LoanInput): string[] => loanProblems(x).map(p => p[1]);

export function saveLoan(x: LoanInput, id?: string): Loan {
  const fields = { ...x, name: x.name.trim() };
  const l = id ? loanById(id) : undefined;
  if (l) return Object.assign(l, fields);
  const made: Loan = { id: uid(), recon: [], scenarios: [], marks: {}, created: today, ...fields };
  loans().push(made);
  return made;
}
export function deleteLoan(l: Loan) {
  db.loans = loans().filter(x => x !== l);
}

/**
 * Takes the principal really owed on `date` as the new starting point; earlier ones stay in the
 * list. Records are not touched.
 */
export function reconcile(
  l: Loan,
  balance: number,
  date: string,
  from: Reconciliation["from"]
): string {
  if (!Number.isSafeInteger(balance) || balance < 0)
    return N("Остаток долга не может быть отрицательным");
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date > today) return N("Неверная дата");
  if (date < l.start) return N("Дата раньше выдачи кредита");
  l.recon.push({ date, balance, at: today, from });
  return "";
}

/** Drops a check; the schedule goes back to the one before it, or to the contract without any. */
export function dropRecon(l: Loan, r: Reconciliation) {
  l.recon = l.recon.filter(x => x !== r);
}

/** Deletes a scenario by id: the loan at hand may be a copy from before a change on another device. */
export function deleteScenario(l: Loan, id: string) {
  const now = loanById(l.id) || l;
  now.scenarios = now.scenarios.filter(x => x.id !== id);
}

export interface ScenarioInput {
  name: string;
  strategy: Strategy;
  regular: { from: string; amount: number }[];
  once: { month: string; amount: number }[];
  rates: { from: string; rateBp: number }[];
}
export function checkScenario(s: ScenarioInput): string[] {
  const out: string[] = [],
    month = (m: string) => /^\d{4}-\d\d$/.test(m);
  if (!s.name.trim()) out.push(N("Введите название"));
  if (!s.regular.length && !s.once.length && !s.rates.length)
    out.push(N("Добавьте доплату или изменение ставки"));
  for (const r of s.rates)
    if (!month(r.from) || !(Number.isSafeInteger(r.rateBp) && r.rateBp >= 0 && r.rateBp <= 100000))
      out.push(N("Проверьте изменения ставки"));
  for (const r of s.regular)
    if (!month(r.from) || !(Number.isSafeInteger(r.amount) && r.amount >= 0))
      out.push(N("Проверьте регулярные доплаты"));
  for (const o of s.once)
    if (!month(o.month) || !(Number.isSafeInteger(o.amount) && o.amount > 0))
      out.push(N("Проверьте разовые доплаты"));
  return [...new Set(out)];
}
export function saveScenario(l: Loan, s: ScenarioInput, id?: string): Scenario {
  const old = id ? l.scenarios.find(x => x.id === id) : undefined;
  const value = { ...s, name: s.name.trim() };
  if (old) return Object.assign(old, value);
  const made: Scenario = { id: uid(), ...value };
  l.scenarios.push(made);
  return made;
}
