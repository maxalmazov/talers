import { N } from "../i18n";
import { TRF, EXP, uid } from "./util";
import { A, balances, db, root, today } from "./model";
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
 * the loan's account repay principal, expenses in its interest category pay interest — the same
 * reading as the "Loan service" chart (stats-loan.ts).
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
  /** what the user said about transfers to the account, by record id */
  marks: Record<string, PayMark>;
  /** what an early repayment shortens: the term (default) or the payment */
  earlyStrategy?: Strategy;
  /** "by": the payment is due by the payment day, any day of the period counts; default "day": on that day */
  due?: "day" | "by";
}

/**
 * A transfer to the loan account, as the user marked it: "own" — a payment of this loan;
 * "early" — of this loan, `early` of it (all of it when missing) repays early; "not" — not this loan.
 */
export interface PayMark {
  as: "own" | "early" | "not";
  early?: number;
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
      if (s.strategy !== "payment") s.strategy = "term";
    }
    if (l.kind !== "diff") l.kind = "annuity";
    l.fee ||= 0;
    l.initialFee ||= 0;
  }
  return db.loans;
}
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
  return Math.round(x.byn / ((db.rates[l.cur] || 1) as number));
}
/** The loan's own period: from the start to a month and a half after its last payment. */
const during = (l: Loan, date: string) => date >= l.start && dayNo(date) <= dayNo(maturity(l)) + 45;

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

/** Early repayments of the records, as extra payments of the current schedule. */
export function actualExtra(l: Loan, book: LoanBook = loanBook()): Extra | undefined {
  const t = currentTerms(l);
  if (!t) return undefined;
  const r = l.recon[l.recon.length - 1],
    done = r ? paymentsBy(l, r.date) : 0,
    ds = contractDates(l),
    once: { n: number; amount: number }[] = [];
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
  const ds = contractDates(l),
    base = contractRows(l),
    plan = loanState(l, balances(), book).plan,
    planned = new Map((plan?.rows || []).map(r => [r.date, r.principal])),
    buckets = ds.map(() => [] as LoanPayment[]),
    r = l.recon[l.recon.length - 1];
  for (const p of mine) buckets[slotOf(l, ds, p.tx.date)].push(p);
  const firstPaid = buckets.findIndex(b => b.length),
    from = Math.max(firstPaid, r ? paymentsBy(l, r.date) : 0),
    next = ds.findIndex(d => d >= today),
    to = next < 0 ? ds.length - 1 : next;
  const out: PaidInstallment[] = [];
  for (let k = from; k <= to; k++) {
    const pays = buckets[k],
      early = pays.reduce((a, p) => a + p.early, 0),
      paid = pays.reduce((a, p) => a + p.amount, 0) - early,
      want = planned.get(ds[k]) ?? base[k]?.principal ?? 0,
      tol = Math.max(100, Math.round(want / 100)),
      status: PaidInstallment["status"] = !pays.length
        ? ds[k] < today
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

/** The loan a transfer pays, as the book reads it, or null. */
export function txLoan(x: Tx, book: LoanBook = loanBook()): { loan: Loan; early: boolean } | null {
  for (const l of loans()) {
    const p = (book.by.get(l.id) || []).find(q => q.tx.id === x.id);
    if (p) return { loan: l, early: p.early > 0 };
  }
  return null;
}

/** From the record form: this transfer pays that loan (early or not), or no loan at all. */
export function setTxLoan(x: Tx, loanId: string, early: boolean) {
  const l = loanId ? loanById(loanId) : undefined;
  if (l) return markPayment(l, x.id, early ? "early" : "own");
  for (const o of loans()) if (o.acc && o.acc === x.to) o.marks[x.id] = { as: "not" };
}

/** Marks a transfer: this loan's payment, an early repayment (of `early`, all when missing) or another loan's. */
export function markPayment(l: Loan, txId: string, as: PayMark["as"] | "", early?: number) {
  for (const o of loans())
    if (o !== l && o.acc === l.acc && as && as !== "not") delete o.marks[txId];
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
  const next = plan?.rows.find(r => r.date >= today) || null,
    acc = l.acc && A[l.acc] && A[l.acc].cur === l.cur ? l.acc : "",
    shared = !!acc && loans().filter(x => x.acc === acc).length > 1;
  if (acc && !shared)
    return { terms, plan, owed: Math.max(0, -(bal[acc] || 0)), owedFrom: "account", next, error };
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

/** What the records say was paid in a month: principal to the account, interest in the category, in the loan's currency. */
export function actualIn(l: Loan, month: string): { principal: number; interest: number } | null {
  if (!l.acc || !A[l.acc]) return null;
  const rate = (db.rates[l.cur] || 1) as number;
  let principal = 0,
    interest = 0;
  for (const p of loanBook().by.get(l.id) || [])
    if (monthOf(p.tx.date) === month) principal += p.amount;
  for (const x of db.tx)
    if (
      monthOf(x.date) === month &&
      l.cat &&
      x.type === EXP &&
      (x.cat === l.cat || root(x.cat) === l.cat)
    )
      interest += Math.round(x.byn / rate);
  return { principal, interest };
}

/** Interest actually paid in a year (records), or null without an interest category. */
export function interestPaid(l: Loan, year: string): number | null {
  if (!l.cat) return null;
  const rate = (db.rates[l.cur] || 1) as number;
  return db.tx
    .filter(
      x => x.date.startsWith(year) && x.type === EXP && (x.cat === l.cat || root(x.cat) === l.cat)
    )
    .reduce((s, x) => s + Math.round(x.byn / rate), 0);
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
}

/** What is wrong with a loan as typed, as texts to translate. */
export function checkLoan(x: LoanInput): string[] {
  const out: string[] = [],
    date = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d);
  if (!x.name.trim()) out.push(N("Введите название"));
  if (!(Number.isSafeInteger(x.principal) && x.principal > 0))
    out.push(N("Сумма кредита должна быть больше нуля"));
  if (!(Number.isSafeInteger(x.rateBp) && x.rateBp >= 0 && x.rateBp <= 100000))
    out.push(N("Ставка от 0 до 1000 %"));
  if (!(Number.isSafeInteger(x.term) && x.term >= 1 && x.term <= 600))
    out.push(N("Срок от 1 до 600 месяцев"));
  if (!date(x.start) || !date(x.first)) out.push(N("Неверная дата"));
  else if (x.first < x.start) out.push(N("Первый платёж не может быть раньше выдачи"));
  if (!(x.day >= 1 && x.day <= 31)) out.push(N("День платежа от 1 до 31"));
  if (!(x.fee >= 0 && x.initialFee >= 0)) out.push(N("Комиссии не могут быть отрицательными"));
  for (const c of x.rates)
    if (!date(c.from) || !(Number.isSafeInteger(c.rateBp) && c.rateBp >= 0 && c.rateBp <= 100000))
      out.push(N("Проверьте изменения ставки"));
  if (x.acc && A[x.acc] && A[x.acc].cur !== x.cur)
    out.push(N("Валюта кредита и счёта должна совпадать"));
  if (!out.length) {
    try {
      schedule({ ...x, payments: x.term, rateChanges: x.rates });
    } catch (e) {
      if (e instanceof LoanError)
        out.push(N("С такими условиями кредит не гасится: платёж меньше процентов"));
    }
  }
  return out;
}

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
