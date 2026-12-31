import { dates, daysIn, shiftDays } from "./recurcalc.ts";

/**
 * Sums and dates of instalment purchases, grace periods, deposits and investments. Pure functions,
 * tests/account_test.mjs runs them directly in Node. Money is in minor units, dates are YYYY-MM-DD.
 */

const at = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m, 1)),
    [yy, mm] = [t.getUTCFullYear(), t.getUTCMonth()];
  return (
    yy +
    "-" +
    String(mm + 1).padStart(2, "0") +
    "-" +
    String(Math.min(d, daysIn(yy, mm))).padStart(2, "0")
  );
};
const parts = (d: string) => [+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)] as const;
/** The same day n months later, or the last day of a shorter month. */
export const addMonths = (d: string, n: number): string => {
  const [y, m, day] = parts(d);
  return at(y, m + n, day);
};

/* ---------- a purchase paid in instalments ---------- */

export interface Instalment {
  id: string;
  name: string;
  sum: number;
  months: number;
  /** the day of the purchase */
  date: string;
  /** the first payment; the next ones a month apart */
  first: string;
  /** the payment of a month when the bank has named it; missing: the sum divided evenly */
  pay?: number;
  /** days before a payment to remind of it; missing: no reminder */
  remind?: number;
  /** payment number (from 1) → the record made, or "" when paid without one */
  paid: Record<string, string>;
  /** payment number → the money of a payment made without a record */
  sums?: Record<string, number>;
}
export interface InstalmentRow {
  k: number;
  date: string;
  sum: number;
}
/** The payment of a month: rounded down, the last one takes the rest. */
export const monthly = (p: Pick<Instalment, "sum" | "months" | "pay">): number =>
  p.pay || Math.floor(p.sum / p.months);
export function instalmentRows(p: Instalment): InstalmentRow[] {
  const each = monthly(p);
  return Array.from({ length: p.months }, (_, i) => ({
    k: i + 1,
    date: addMonths(p.first, i),
    sum: i < p.months - 1 ? each : p.sum - each * (p.months - 1),
  }));
}
/** What payment `k` is when every payment is made as planned. */
export const plannedSum = (p: Instalment, k: number): number =>
  k === p.months ? p.sum - monthly(p) * (p.months - 1) : monthly(p);
/**
 * The payments as they stand: those made with the money paid (`got`: number → sum), and what is left
 * of the purchase divided over the rest. Left to pay is therefore always the purchase less the money
 * paid, also when the number of months was changed; if every month is paid and money is still owed,
 * one more payment follows.
 */
export function instalmentPlan(
  p: Instalment,
  got: Record<string, number>
): (InstalmentRow & { paid: boolean })[] {
  const made = Object.keys(got).map(Number),
    given = made.reduce((s, k) => s + got[k], 0),
    open: number[] = [];
  let rest = Math.max(0, p.sum - given);
  for (let k = 1; k <= p.months; k++) if (!(k in got)) open.push(k);
  if (!open.length && rest) open.push(Math.max(p.months, ...made) + 1);
  /* while payments go as planned the rest of the plan stays as it was */
  const asPlanned = given === made.reduce((s, k) => s + plannedSum(p, k), 0),
    each = p.pay || (asPlanned ? monthly(p) : Math.floor(rest / open.length));
  const rows = made.map(k => ({ k, date: addMonths(p.first, k - 1), sum: got[k], paid: true }));
  open.forEach((k, i) => {
    const sum = i < open.length - 1 ? Math.min(each, rest) : rest;
    rest -= sum;
    /* nothing left to ask for: the month counts as paid */
    rows.push({ k, date: addMonths(p.first, k - 1), sum, paid: !sum });
  });
  return rows.sort((a, b) => a.k - b.k);
}
/** A named payment has to leave something for the last month. */
export const instalmentFits = (sum: number, months: number, pay?: number): boolean =>
  sum > 0 &&
  Number.isInteger(months) &&
  months >= 1 &&
  months <= 120 &&
  (pay ? pay * (months - 1) < sum && pay * months >= sum : sum >= months);

/* ---------- a period without interest ---------- */

export interface Grace {
  /** the day of the month a statement is made for, 29–31: the last day of shorter months */
  day: number;
  /** pay within n days after the statement, or by the n-th day of a month after it */
  due: { kind: "days" | "day"; n: number };
  remind?: number;
}
/** Statement days before `until`, the latest first. */
export function statements(g: Grace, until: string, count: number): string[] {
  const [y, m] = parts(until),
    out: string[] = [];
  for (let i = 0; out.length < count && i <= count + 1; i++) {
    const d = at(y, m - i, g.day);
    if (d < until) out.push(d);
  }
  return out;
}
/** The last day to pay what a statement says. */
export function dueOf(g: Grace, statement: string): string {
  if (g.due.kind === "days") return shiftDays(statement, g.due.n);
  const [y, m] = parts(statement),
    same = at(y, m, g.due.n);
  return same > statement ? same : at(y, m + 1, g.due.n);
}

/* ---------- deposits ---------- */

export interface Deposit {
  /** a year's rate in hundredths of a percent */
  rate: number;
  start: string;
  end?: string;
  /** monthly and added to the deposit, monthly to another account, or all at the end */
  pay: "cap" | "out" | "end";
  /** "out": the account interest goes to */
  to?: string;
  remind?: number;
  /** payout date → the record made */
  got?: Record<string, string>;
}
export interface Payout {
  date: string;
  sum: number;
  /** what is on the deposit after it */
  balance: number;
}
/** Payout days within [from, to]. */
export function payoutDates(d: Deposit, from: string, to: string): string[] {
  const till = d.end && d.end < to ? d.end : to;
  if (d.pay === "end") return d.end && d.end >= from && d.end <= to ? [d.end] : [];
  const l = dates({ unit: "month", every: 1, start: d.start }, from, till).filter(x => x > d.start);
  if (d.end && d.end >= from && d.end <= to && d.end > d.start && !l.includes(d.end)) l.push(d.end);
  return l;
}
/**
 * Payouts from today to `to`. Interest runs day by day on the balance at the end of the day, a year
 * is 365 days: days already gone are counted on the real balances, days ahead on today's one plus
 * the interest added to it.
 */
export function payouts(
  d: Deposit,
  balanceOn: (day: string) => number,
  today: string,
  to: string,
  /** today's payout is on the balance already */
  paidToday = false
): Payout[] {
  const from = paidToday ? shiftDays(today, 1) : today,
    days = payoutDates(d, from, to);
  if (!days.length) return [];
  const before = payoutDates(d, d.start, shiftDays(from, -1)).pop() || d.start;
  let run = 0,
    added = 0,
    day = before;
  const now = balanceOn(today),
    out: Payout[] = [];
  for (const date of days) {
    for (; day < date; day = shiftDays(day, 1))
      run += (Math.max(0, day < today ? balanceOn(day) : now + added) * d.rate) / 10000 / 365;
    const sum = Math.round(run);
    run = 0;
    if (d.pay !== "out") added += sum;
    out.push({ date, sum, balance: now + added });
  }
  return out;
}

/* ---------- investments ---------- */

export interface Holding {
  id: string;
  name: string;
  /** how many, fractions allowed */
  qty: number;
  /** average price paid and the price now, in units of the account's currency */
  cost: number;
  price: number;
  /** when the price was set */
  date: string;
}
/* 0.5 × 2.01 × 100 is 100.49999999999999 to the machine: the excess digits go before rounding */
const cents = (qty: number, price: number) =>
  Math.round(Number((qty * price * 100).toPrecision(15)));
export const investedIn = (h: Holding) => cents(h.qty, h.cost);
export const valueOf = (h: Holding) => cents(h.qty, h.price);
export const gainOf = (h: Holding) => valueOf(h) - investedIn(h);
const tidy = (v: number) => Number(v.toPrecision(12));
/** More of the same: the price paid becomes the average. */
export function buyMore(h: Holding, qty: number, price: number) {
  const all = tidy(h.qty + qty);
  h.cost = tidy((h.qty * h.cost + qty * price) / all);
  h.qty = all;
}
/**
 * Sells a part and returns the profit it brought (minus: the loss), minor units: what the holding
 * had gained at this price less what the rest of it has, so that not a kopeck appears or is lost.
 */
export function sellPart(h: Holding, qty: number, price: number): number {
  const before = gainOf({ ...h, price });
  h.qty = Math.max(0, tidy(h.qty - qty));
  return before - gainOf({ ...h, price });
}
