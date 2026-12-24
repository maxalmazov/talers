/**
 * Savings goals: progress, what is still needed and a forecast. Pure functions without imports,
 * so tests/plan_test.mjs runs them directly in Node. Money is in integer minor units.
 *
 * Funding: a goal either keeps its own record of money put aside (contributions and withdrawals,
 * "independent"), or sets aside parts of the balances of one or more accounts ("linked"). Neither adds
 * money: the account balances stay the only source of net worth.
 */

export type GoalStatus = "active" | "paused" | "completed" | "archived";

export interface GoalMove {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** minor units of the account's currency, of the goal's without an account; withdrawals are negative */
  amount: number;
  /** the account the money is set aside on */
  acc?: string;
  note?: string;
}

export interface Goal {
  id: string;
  name: string;
  desc?: string;
  /** minor units of `cur` */
  target: number;
  cur: string;
  /** target date, YYYY-MM-DD */
  date?: string;
  created: string;
  /** when it was marked completed */
  done?: string;
  status: GoalStatus;
  icon?: string;
  /** linked accounts, in any currencies: the moves then set aside parts of their balances */
  accs?: string[];
  moves: GoalMove[];
}

/** What has been put aside by the moves, never below zero. */
export const movesTotal = (g: Pick<Goal, "moves">): number =>
  Math.max(
    0,
    (g.moves || []).reduce((s, m) => s + m.amount, 0)
  );

/** What is put aside on one account; on all of them (or without any) when none is named. */
export const heldOn = (g: Pick<Goal, "moves">, acc?: string): number =>
  movesTotal(acc === undefined ? g : { moves: (g.moves || []).filter(m => m.acc === acc) });

const pad = (n: number) => String(n).padStart(2, "0");
const parse = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const addDays = (d: string, n: number): string => {
  const t = new Date(parse(d) + n * 864e5);
  return t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate());
};
export const daysBetween = (a: string, b: string): number =>
  Math.round((parse(b) - parse(a)) / 864e5);

/**
 * Calendar months from a to b: whole months by the calendar, plus the rest of the days as a share
 * of the month they fall in (31 January to 28 February is one month, 1 to 16 March is 15/31).
 */
export function monthsBetween(a: string, b: string): number {
  if (b <= a) return 0;
  const y = +a.slice(0, 4),
    m = +a.slice(5, 7) - 1,
    day = +a.slice(8, 10);
  let whole = 0;
  const at = (k: number) => {
    const yy = y + Math.floor((m + k) / 12),
      mm = (m + k) % 12,
      dd = Math.min(day, new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate());
    return yy + "-" + pad(mm + 1) + "-" + pad(dd);
  };
  while (at(whole + 1) <= b) whole++;
  const from = at(whole),
    next = at(whole + 1);
  return whole + daysBetween(from, b) / daysBetween(from, next);
}

/**
 * Average saving per day over the recent past: what the moves added in the last `window` days (180)
 * divided by those days, counted from the first move when it is younger. Withdrawals count against
 * it. Null when the history is shorter than `minDays` (30) or nothing was saved in the window:
 * then no forecast is made.
 */
export function savingRate(
  moves: GoalMove[],
  today: string,
  window = 180,
  minDays = 30
): number | null {
  const past = (moves || []).filter(m => m.date <= today);
  if (!past.length) return null;
  const first = past.reduce((d, m) => (m.date < d ? m.date : d), past[0].date),
    span = Math.min(window, daysBetween(first, today));
  if (span < minDays) return null;
  const from = addDays(today, -span),
    net = past.filter(m => m.date >= from).reduce((s, m) => s + m.amount, 0);
  return net > 0 ? net / span : null;
}

export interface Progress {
  target: number;
  saved: number;
  remaining: number;
  /** 0–100, more when the goal is exceeded; 0 for a goal without a target */
  percent: number;
  reached: boolean;
  /** days to the target date; negative when past */
  daysLeft: number | null;
  overdue: boolean;
  /** to put aside per month / week to reach the target on its date; null without a date, when reached, overdue or not active */
  perMonth: number | null;
  perWeek: number | null;
  /** less than a month (week) is left: everything is needed by the date */
  allByDate: boolean;
  /** forecast at the recent saving rate; null when there is too little history */
  forecast: string | null;
  /** true / false when there is a date and a forecast, null otherwise */
  onTrack: boolean | null;
}

/**
 * Progress of a goal with `saved` set aside (already in the goal's currency).
 * Required amounts are rounded up to a minor unit so that paying them reaches the target.
 */
export function measure(g: Goal, saved: number, today: string): Progress {
  const target = Math.max(0, g.target || 0),
    have = Math.max(0, saved),
    remaining = Math.max(target - have, 0),
    reached = target > 0 && have >= target,
    active = g.status === "active",
    daysLeft = g.date ? daysBetween(today, g.date) : null,
    overdue = !!g.date && daysLeft! < 0 && !reached && g.status !== "completed";
  let perMonth: number | null = null,
    perWeek: number | null = null,
    allByDate = false;
  if (active && g.date && !reached && !overdue && remaining > 0) {
    const months = monthsBetween(today, g.date),
      weeks = daysLeft! / 7;
    allByDate = months < 1;
    perMonth = Math.ceil(remaining / Math.max(months, 1));
    perWeek = Math.ceil(remaining / Math.max(weeks, 1));
  }
  const rate = savingRate(g.moves, today);
  const forecast =
    !reached && remaining > 0 && rate ? addDays(today, Math.ceil(remaining / rate)) : null;
  return {
    target,
    saved: have,
    remaining,
    percent: target > 0 ? (have / target) * 100 : 0,
    reached,
    daysLeft,
    overdue,
    perMonth,
    perWeek,
    allByDate,
    forecast,
    onTrack: reached ? true : g.date && forecast ? forecast <= g.date : null,
  };
}

/**
 * The part of each linked goal's allocation the account can actually cover. Allocations are what
 * the goals' moves set aside; when the account holds less than all of them together (money was
 * spent), every goal gets the same share of what is there, rounded down, so the goals together
 * never show more than the balance. Returns goal id → amount, in the account's currency.
 */
export function covered(goals: Goal[], balance: number, acc?: string): Record<string, number> {
  const asked = goals.map(g => [g.id, heldOn(g, acc)] as const),
    total = asked.reduce((s, [, a]) => s + a, 0),
    have = Math.max(0, balance),
    out: Record<string, number> = {};
  for (const [id, a] of asked)
    out[id] = total <= have ? a : total ? Math.floor((a * have) / total) : 0;
  return out;
}

/** What can still be set aside from an account: its balance less what the other goals hold. */
export function freeToAllocate(
  goals: Goal[],
  balance: number,
  except?: string,
  acc?: string
): number {
  return Math.max(
    0,
    balance - goals.filter(g => g.id !== except).reduce((s, g) => s + heldOn(g, acc), 0)
  );
}
