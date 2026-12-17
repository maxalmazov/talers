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
}

/** The loans, made usable whatever was stored; nothing is dropped. */
export function loans(): Loan[] {
  if (!Array.isArray(db.loans)) db.loans = [];
  for (const l of db.loans as Loan[]) {
    if (!l.id) l.id = uid();
    if (!Array.isArray(l.recon)) l.recon = [];
    if (!Array.isArray(l.scenarios)) l.scenarios = [];
    if (!Array.isArray(l.rates)) l.rates = [];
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
  const base: LoanTerms = {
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

export interface LoanState {
  terms: LoanTerms | null;
  plan: Schedule | null;
  /** principal owed today: the account balance when linked, otherwise the plan's */
  owed: number;
  owedFrom: "account" | "plan" | "repaid";
  next: Installment | null;
  error: string;
}

/** The plan and where it stands today. */
export function loanState(l: Loan, bal: Record<string, number> = balances()): LoanState {
  let terms: LoanTerms | null = null,
    plan: Schedule | null = null,
    error = "";
  try {
    terms = currentTerms(l);
    plan = terms ? schedule(terms) : null;
  } catch (e) {
    error = e instanceof LoanError ? e.message : String(e);
  }
  const next = plan?.rows.find(r => r.date >= today) || null,
    acc = l.acc && A[l.acc] && A[l.acc].cur === l.cur ? l.acc : "";
  if (acc)
    return { terms, plan, owed: Math.max(0, -(bal[acc] || 0)), owedFrom: "account", next, error };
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
export function loanComparison(l: Loan) {
  const t = currentTerms(l);
  if (!t) return [];
  return compare(t, [
    { name: "" },
    ...l.scenarios.map(s => ({
      name: s.name,
      extra: scenarioExtra(s, t),
      rateChanges: scenarioRates(l, s),
    })),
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
  for (const x of db.tx) {
    if (monthOf(x.date) !== month) continue;
    if (x.type === TRF && x.to === l.acc && x.acc !== l.acc)
      principal += A[l.acc].cur === l.cur ? (x.toAmt ?? x.amt) : Math.round(x.byn / rate);
    else if (l.cat && x.type === EXP && (x.cat === l.cat || root(x.cat) === l.cat))
      interest += Math.round(x.byn / rate);
  }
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
  const made: Loan = { id: uid(), recon: [], scenarios: [], created: today, ...fields };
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
