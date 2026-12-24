/**
 * Loan repayment schedules: annuity and differentiated, monthly, with fees and extra payments.
 * Pure functions without imports, so tests/plan_test.mjs runs them directly in Node.
 *
 * Money is in integer minor units (kopecks, cents). The annual rate is in basis points
 * (12.5 % = 1250). Assumptions of the model, shown to the user next to every result:
 * - interest of a period = outstanding principal × annual rate ÷ 12, rounded half away from zero
 *   to a minor unit ("30/360": every month is the same twelfth of a year, whatever its days);
 * - the annuity payment is the textbook formula rounded to a minor unit; the last payment is
 *   whatever closes the loan exactly;
 * - a differentiated loan repays principal ÷ payments each time, the last one takes the rest;
 * - an extra payment goes entirely to principal on the date of the regular payment it is made with;
 *   after it either the payment is worked out again over the remaining payments ("payment") or the
 *   payment stays and the loan ends sooner ("term"), or the principal is paid ahead ("ahead"): the
 *   schedule of principal stays, the next payments are interest only until it catches up;
 * - a monthly fee is added to every payment, a one-off fee is paid at the start;
 * - a floating rate is a list of changes by date: a new rate applies to the interest of every
 *   period (from one payment date to the next) that starts on or after its date; when it changes,
 *   an annuity payment is worked out again over the payments left, a differentiated loan keeps its
 *   principal part. Rates after the last known change are assumed to stay.
 * Banks differ (actual/365 day counts, rounding, when extra payments are applied): the result is an
 * estimate, not the bank's schedule.
 */

export type LoanKind = "annuity" | "diff";
export type Strategy = "payment" | "term" | "ahead";

export interface LoanTerms {
  /** principal the schedule starts from (the original one, or what is left at `from`) */
  principal: number;
  /** annual nominal rate, basis points */
  rateBp: number;
  /** number of payments still to make */
  payments: number;
  kind: LoanKind;
  /** date of the first payment of this schedule, YYYY-MM-DD */
  first: string;
  /** day of the month payments fall on (1–31; short months take their last day) */
  day?: number;
  /** fee added to every payment, minor units */
  fee?: number;
  /** fee paid once at the start, minor units */
  initialFee?: number;
  /** a floating rate: from a date (YYYY-MM-DD) on, another annual rate in basis points */
  rateChanges?: RateChange[];
  /** "ahead" only: the principal that should be left after each payment; missing: this loan's own schedule */
  targets?: number[];
}

export interface RateChange {
  from: string;
  rateBp: number;
}

/** Extra payments: `regular` from payment number `from` on (until a later entry changes it, 0 stops it), `once` on one payment. */
export interface Extra {
  regular?: { from: number; amount: number }[];
  once?: { n: number; amount: number }[];
  strategy?: Strategy;
}

export interface Installment {
  n: number;
  date: string;
  /** annual rate of this period, basis points */
  rateBp: number;
  begin: number;
  /** regular payment of principal and interest, without fee and extra */
  payment: number;
  principal: number;
  interest: number;
  extra: number;
  fee: number;
  end: number;
  /** everything paid on this date */
  total: number;
}

export interface Schedule {
  rows: Installment[];
  interest: number;
  fees: number;
  /** principal + interest + fees, initial fee included */
  total: number;
  principal: number;
  extra: number;
  first: number;
  last: string;
  average: number;
}

export class LoanError extends Error {}

/** a ÷ b rounded half away from zero, for integers a and positive b */
export function divRound(a: number, b: number): number {
  const q = Math.trunc(a / b),
    r = a - q * b;
  return 2 * Math.abs(r) >= b ? q + Math.sign(a) : q;
}

/** Interest of one month on `balance` at `rateBp`. Exact integer arithmetic up to 2^53. */
export function monthInterest(balance: number, rateBp: number): number {
  return divRound(balance * rateBp, 120000);
}

/** The annuity payment that repays `principal` in `n` monthly payments, rounded to a minor unit. */
export function annuityPayment(principal: number, rateBp: number, n: number): number {
  if (n <= 0) throw new LoanError("payments");
  if (rateBp === 0) return Math.ceil(principal / n);
  const r = rateBp / 120000;
  return Math.round((principal * r) / (1 - Math.pow(1 + r, -n)));
}

const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** The date `k` months after `first`, on `day` of that month (or its last day). */
export function paymentDate(first: string, k: number, day?: number): string {
  const y = +first.slice(0, 4),
    m = +first.slice(5, 7) - 1 + k,
    yy = y + Math.floor(m / 12),
    mm = ((m % 12) + 12) % 12,
    d = Math.min(day || +first.slice(8, 10), daysIn(yy, mm));
  return yy + "-" + pad(mm + 1) + "-" + pad(d);
}

/** Checks terms; throws LoanError with the name of the first bad field. */
export function checkTerms(t: LoanTerms): void {
  const int = (v: unknown, min: number) => Number.isSafeInteger(v) && (v as number) >= min;
  if (!int(t.principal, 1)) throw new LoanError("principal");
  if (!int(t.rateBp, 0) || t.rateBp > 100000) throw new LoanError("rate");
  if (!int(t.payments, 1) || t.payments > 1200) throw new LoanError("payments");
  if (!/^\d{4}-\d\d-\d\d$/.test(t.first || "")) throw new LoanError("first");
  if (t.day != null && !(int(t.day, 1) && t.day <= 31)) throw new LoanError("day");
  if (t.fee != null && !int(t.fee, 0)) throw new LoanError("fee");
  if (t.initialFee != null && !int(t.initialFee, 0)) throw new LoanError("fee");
  if (t.kind !== "annuity" && t.kind !== "diff") throw new LoanError("kind");
  for (const c of t.rateChanges || [])
    if (!/^\d{4}-\d\d-\d\d$/.test(c.from || "") || !int(c.rateBp, 0) || c.rateBp > 100000)
      throw new LoanError("rate");
}

/** The rate of the period that ends with payment n: the last change dated on or before the day the period starts. */
export function rateFor(t: LoanTerms, n: number): number {
  const starts = paymentDate(t.first, n - 2, t.day);
  let rate = t.rateBp,
    at = "";
  for (const c of t.rateChanges || [])
    if (c.from <= starts && c.from >= at) {
      at = c.from;
      rate = c.rateBp;
    }
  return rate;
}

/** The extra payment made with payment number n. */
export function extraAt(x: Extra | undefined, n: number): number {
  let regular = 0,
    from = 0;
  for (const r of x?.regular || [])
    if (r.from <= n && r.from >= from) {
      from = r.from;
      regular = r.amount;
    }
  return regular + (x?.once || []).filter(o => o.n === n).reduce((s, o) => s + o.amount, 0);
}

function checkExtra(x: Extra | undefined) {
  for (const r of [...(x?.regular || []), ...(x?.once || [])])
    if (!Number.isSafeInteger(r.amount) || r.amount < 0) throw new LoanError("extra");
  for (const r of x?.regular || [])
    if (!Number.isSafeInteger(r.from) || r.from < 1) throw new LoanError("extra");
  for (const r of x?.once || [])
    if (!Number.isSafeInteger(r.n) || r.n < 1) throw new LoanError("extra");
}

/** The whole repayment schedule. */
export function schedule(t: LoanTerms, x?: Extra): Schedule {
  checkTerms(t);
  checkExtra(x);
  const strategy = x?.strategy || "term",
    fee = t.fee || 0,
    rows: Installment[] = [],
    targets = strategy === "ahead" ? (t.targets ?? schedule(t).rows.map(r => r.end)) : null;
  let rate = rateFor(t, 1),
    balance = t.principal,
    left = t.payments,
    payment = t.kind === "annuity" ? annuityPayment(balance, rate, left) : 0,
    part = t.kind === "diff" ? divRound(balance, left) : 0;
  for (let n = 1; balance > 0; n++) {
    const now = rateFor(t, n);
    if (now !== rate) {
      /* a new rate: the annuity payment is worked out again over the payments left */
      rate = now;
      if (t.kind === "annuity" && left > 1) payment = annuityPayment(balance, rate, left);
    }
    const begin = balance,
      interest = monthInterest(balance, rate),
      last = left <= 1;
    let principal: number;
    if (targets) principal = last ? balance : Math.max(0, balance - (targets[n - 1] ?? 0));
    else if (t.kind === "annuity") {
      if (!last && payment <= interest) throw new LoanError("payment does not cover interest");
      principal = last ? balance : Math.min(balance, payment - interest);
    } else principal = last ? balance : Math.min(balance, part);
    balance -= principal;
    const extra = Math.min(balance, extraAt(x, n));
    balance -= extra;
    rows.push({
      n,
      date: paymentDate(t.first, n - 1, t.day),
      rateBp: rate,
      begin,
      payment: principal + interest,
      principal,
      interest,
      extra,
      fee,
      end: balance,
      total: principal + interest + extra + fee,
    });
    left--;
    if (balance > 0 && left <= 0) left = 1; // safety: a schedule never ends with principal left
    if (n > 2400) throw new LoanError("schedule too long");
    if (extra > 0 && balance > 0 && !targets) {
      /* the extra payment changes what is left to repay */
      if (strategy === "payment") {
        if (t.kind === "annuity") payment = annuityPayment(balance, rate, left);
        else part = divRound(balance, left);
      } else {
        /* term: the payment stays; the number of payments left shrinks with the balance */
        if (t.kind === "diff") left = Math.max(1, Math.ceil(balance / part));
        else left = remainingAnnuityPayments(balance, rate, payment);
      }
    }
  }
  const sum = (f: (r: Installment) => number) => rows.reduce((s, r) => s + f(r), 0),
    interest = sum(r => r.interest),
    fees = sum(r => r.fee) + (t.initialFee || 0),
    principal = sum(r => r.principal + r.extra);
  return {
    rows,
    interest,
    fees,
    principal,
    extra: sum(r => r.extra),
    total: principal + interest + fees,
    first: rows[0].payment + rows[0].fee,
    last: rows[rows.length - 1].date,
    average: Math.round(sum(r => r.payment + r.fee) / rows.length),
  };
}

/** How many payments of `payment` it takes to repay `balance` (the last one may be smaller). */
export function remainingAnnuityPayments(balance: number, rateBp: number, payment: number): number {
  let n = 0;
  for (let b = balance; b > 0 && n < 1200; n++) {
    const i = monthInterest(b, rateBp);
    if (payment <= i) throw new LoanError("payment does not cover interest");
    b -= Math.min(b, payment - i);
  }
  return Math.max(1, n);
}

export interface Comparison {
  name: string;
  schedule: Schedule;
  payments: number;
  saved: number;
  interestSaved: number;
  costDifference: number;
}

/** Each scenario against the first one (the baseline); a scenario may assume other rate changes. */
export function compare(
  t: LoanTerms,
  scenarios: { name: string; extra?: Extra; rateChanges?: RateChange[] }[]
): Comparison[] {
  const all = scenarios.map(s => ({
      name: s.name,
      schedule: schedule(s.rateChanges ? { ...t, rateChanges: s.rateChanges } : t, s.extra),
    })),
    base = all[0].schedule;
  return all.map(s => ({
    ...s,
    payments: s.schedule.rows.length,
    saved: base.rows.length - s.schedule.rows.length,
    interestSaved: base.interest - s.schedule.interest,
    costDifference: s.schedule.total - base.total,
  }));
}
