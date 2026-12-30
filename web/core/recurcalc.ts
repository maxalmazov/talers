/**
 * Dates of recurring payments. Pure functions without imports, so tests/recur_test.mjs runs them
 * directly in Node.
 *
 * Dates are calendar days (YYYY-MM-DD) and all arithmetic is done on UTC midnights, so daylight
 * saving and time zones cannot move a payment to another day; "today" is the phone's own date.
 * Months are counted by the calendar, never as 30 days: a payment on the 31st falls on the last day
 * of shorter months (28 or 29 February, 30 April) and comes back to the 31st when the month has it.
 */

export type Unit = "day" | "week" | "month" | "year";

/** How a monthly or yearly payment picks its day. */
export type DayRule =
  | { kind: "date" } // the day of the month of the start date (31st → last day in shorter months)
  | { kind: "day"; day: number } // a fixed day of the month, 1–31
  | { kind: "last" } // the last day of the month
  | { kind: "weekday"; nth: number; weekday: number }; // nth (1–4, −1 = last) weekday (0 = Monday … 6 = Sunday)

export interface Repeat {
  unit: Unit;
  /** every how many units, 1 or more */
  every: number;
  /** for months and years */
  day?: DayRule;
  /** for weeks: the weekday (0 = Monday); the start date's weekday when absent */
  weekday?: number;
  /** first possible date */
  start: string;
  /**
   * No payment before this date, set when the schedule is edited. `start` stays, so the day of the
   * month, the weeks of "every other week" and the number of payments are still counted from it.
   */
  since?: string;
  /** last possible date, inclusive */
  end?: string;
  /** at most this many payments in all */
  count?: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ms = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fmt = (t: number) => {
  const d = new Date(t);
  return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
};
export const isDate = (d: unknown): d is string =>
  typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && fmt(ms(d)) === d;
export const shiftDays = (d: string, n: number): string => fmt(ms(d) + n * 864e5);
export const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
/** 0 = Monday … 6 = Sunday */
export const weekday = (d: string): number => (new Date(ms(d)).getUTCDay() + 6) % 7;

/** The day a monthly rule falls on in month m (0–11) of year y; null when that month has none. */
export function dayInMonth(y: number, m: number, rule: DayRule, startDay: number): string | null {
  const last = daysIn(y, m),
    at = (d: number) => y + "-" + pad(m + 1) + "-" + pad(d);
  if (rule.kind === "last") return at(last);
  if (rule.kind === "day") return at(Math.min(rule.day, last));
  if (rule.kind === "date") return at(Math.min(startDay, last));
  const first = weekday(at(1)),
    firstHit = 1 + ((rule.weekday - first + 7) % 7);
  if (rule.nth === -1) {
    let d = firstHit;
    while (d + 7 <= last) d += 7;
    return at(d);
  }
  const d = firstHit + (rule.nth - 1) * 7;
  return d <= last ? at(d) : null;
}

/** What is wrong with a repeat rule, as keys; empty when it is usable. */
export function checkRepeat(r: Repeat): string[] {
  const out: string[] = [];
  if (!["day", "week", "month", "year"].includes(r.unit)) out.push("unit");
  if (!Number.isSafeInteger(r.every) || r.every < 1 || r.every > 1000) out.push("every");
  if (!isDate(r.start)) out.push("start");
  if (r.end != null && r.end !== "" && (!isDate(r.end) || r.end < r.start)) out.push("end");
  if (r.count != null && (!Number.isSafeInteger(r.count) || r.count < 1)) out.push("count");
  if (r.weekday != null && !(Number.isInteger(r.weekday) && r.weekday >= 0 && r.weekday <= 6))
    out.push("weekday");
  const d = r.day;
  if (d) {
    if (d.kind === "day" && !(Number.isInteger(d.day) && d.day >= 1 && d.day <= 31))
      out.push("day");
    if (
      d.kind === "weekday" &&
      !([1, 2, 3, 4, -1].includes(d.nth) && d.weekday >= 0 && d.weekday <= 6)
    )
      out.push("day");
    if (!["date", "day", "last", "weekday"].includes(d.kind)) out.push("day");
  }
  return out;
}

/**
 * The payment dates of a rule within [from, to], in order. Counting always starts at the rule's
 * start, so the same rule gives the same dates whenever it is asked: generating is idempotent.
 * `limit` stops runaway lists (a daily rule over decades).
 */
export function dates(r: Repeat, from: string, to: string, limit = 5000): string[] {
  if (checkRepeat(r).length) return [];
  const out: string[] = [],
    end = r.end && r.end < to ? r.end : to;
  let n = 0; // payments so far, for `count`
  const take = (d: string) => {
    if (d < r.start) return true;
    if (d > end) return false;
    n++;
    if (r.count && n > r.count) return false;
    if (d >= from && !(r.since && d < r.since)) out.push(d);
    return out.length < limit;
  };
  if (r.unit === "day" || r.unit === "week") {
    let d = r.start;
    if (r.unit === "week" && r.weekday != null) d = shiftDays(d, (r.weekday - weekday(d) + 7) % 7);
    const step = r.unit === "day" ? r.every : 7 * r.every;
    /* skip ahead without walking every step when only later dates are asked for and nothing is counted */
    if (!r.count && from > d) {
      const k = Math.floor((ms(from) - ms(d)) / 864e5 / step);
      d = shiftDays(d, k * step);
    }
    while (take(d)) d = shiftDays(d, step);
    return out;
  }
  const months = r.unit === "year" ? 12 * r.every : r.every,
    rule: DayRule = r.day || { kind: "date" },
    startDay = +r.start.slice(8, 10);
  let y = +r.start.slice(0, 4),
    m = +r.start.slice(5, 7) - 1;
  for (let guard = 0; guard < 100000; guard++) {
    const d = dayInMonth(y, m, rule, startDay);
    if (d && !take(d)) break;
    if (!d && y + "-" + pad(m + 1) + "-01" > end) break;
    m += months;
    y += Math.floor(m / 12);
    m %= 12;
  }
  return out;
}

/** The first day of the week, month or year `d` is in, by the unit of a rule. */
export const periodStart = (d: string, unit: Unit): string =>
  unit === "year"
    ? d.slice(0, 4) + "-01-01"
    : unit === "month"
      ? d.slice(0, 7) + "-01"
      : unit === "week"
        ? shiftDays(d, -weekday(d))
        : d;
/** The last day of that week, month or year. */
export const periodEnd = (d: string, unit: Unit): string =>
  unit === "year"
    ? d.slice(0, 4) + "-12-31"
    : unit === "month"
      ? d.slice(0, 7) + "-" + pad(daysIn(+d.slice(0, 4), +d.slice(5, 7) - 1))
      : unit === "week"
        ? shiftDays(periodStart(d, unit), 6)
        : d;

/** The first payment on or after `from`, or null when the rule has ended. */
export const nextDate = (r: Repeat, from: string): string | null =>
  dates(r, from, shiftDays(from, 366 * 10 * Math.max(1, r.unit === "year" ? r.every : 1)), 1)[0] ||
  null;
