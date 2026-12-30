import { N } from "../i18n";
import { uid } from "./util";
import { A, balances, bynRate, canExchange, db, today, ownBalance } from "./model";
import {
  type Goal,
  type GoalMove,
  type GoalStatus,
  covered,
  freeToAllocate,
  heldOn,
  movesTotal,
  measure,
} from "./goalcalc";

/*
 * Savings goals in the data (db.goals, kept like every other setting: SQLite "meta", JSON and
 * Drive backups; never in Money Manager files). The calculations are in goalcalc.ts.
 * A goal never adds money: progress is either the goal's own record of money put aside, or the
 * parts of some accounts' balances set aside for it. Accounts may be in other currencies than the goal:
 * money is set aside in the account's own and shown in the goal's at today's rates.
 */

export type { Goal, GoalMove, GoalStatus };
const STATUSES: GoalStatus[] = ["active", "paused", "completed", "archived"];

/**
 * The goals, made usable whatever was stored: a missing list becomes empty, missing fields get
 * defaults. Nothing is dropped: a goal without an id gets one.
 */
export function goals(): Goal[] {
  if (!Array.isArray(db.goals)) db.goals = [];
  for (const g of db.goals as Goal[]) {
    if (!g.id) g.id = uid();
    if (!Array.isArray(g.moves)) g.moves = [];
    if (!STATUSES.includes(g.status)) g.status = "active";
    if (typeof g.target !== "number" || !isFinite(g.target)) g.target = 0;
    if (!g.cur) g.cur = "BYN";
    if (!g.created) g.created = today;
    if (!Array.isArray(g.accs)) {
      /* before 1.0.57 a goal had one account, and its moves did not name it */
      const one = (g as any).acc;
      g.accs = one ? [one] : [];
      if (one) for (const m of g.moves) m.acc ??= one;
    }
    delete (g as any).acc;
  }
  return db.goals;
}
export const goalById = (id: string): Goal | undefined => goals().find(g => g.id === id);

/** An amount in one currency in another, through the rates to the ruble used everywhere else. */
export const exchange = (amount: number, from: string, to: string): number =>
  from === to
    ? amount
    : canExchange(from, to)
      ? Math.round((amount * bynRate(from)) / bynRate(to))
      : 0;

const live = (id: string) => !!A[id] && !A[id].gone;
/** The accounts of a goal: the chosen ones and any other that still holds money for it. */
export const goalAccs = (g: Goal): string[] => [
  ...new Set([
    ...(g.accs || []),
    ...g.moves.map(m => m.acc || "").filter(id => id && heldOn(g, id) > 0),
  ]),
];
/** Those of them that still exist. */
export const liveAccs = (g: Goal): string[] => goalAccs(g).filter(live);

/** Goals that hold part of an account; archived ones hold nothing. */
export const linkedTo = (acc: string): Goal[] =>
  goals().filter(g => g.status !== "archived" && goalAccs(g).includes(acc));

export interface AccountShare {
  balance: number;
  /** set aside by all goals of the account */
  allocated: number;
  /** what is still free to set aside */
  free: number;
  /** the account holds less than the goals set aside */
  short: boolean;
  covered: Record<string, number>;
}
/** How an account's balance is shared between its goals, in the account's currency. */
export function accountShare(acc: string, bal: Record<string, number> = balances()): AccountShare {
  const l = linkedTo(acc),
    /* borrowed money cannot be set aside */
    balance = ownBalance(A[acc], bal[acc]),
    allocated = l.reduce((s, g) => s + heldOn(g, acc), 0);
  return {
    balance,
    allocated,
    free: freeToAllocate(l, balance, undefined, acc),
    short: allocated > Math.max(0, balance),
    covered: covered(l, balance, acc),
  };
}

/** What a goal has, in its own currency. */
export function savedOf(g: Goal, bal?: Record<string, number>): number {
  if (!goalAccs(g).length) return movesTotal(g);
  if (g.status === "archived") return 0;
  bal ??= balances();
  return liveAccs(g).reduce(
    (s, id) => s + exchange(accountShare(id, bal).covered[g.id] || 0, A[id].cur, g.cur),
    0
  );
}
/** A move's amount in the goal's currency, at today's rate. */
export const moveValue = (g: Goal, m: GoalMove): number =>
  m.acc && A[m.acc] ? exchange(m.amount, A[m.acc].cur, g.cur) : m.amount;

export const goalProgress = (g: Goal, bal?: Record<string, number>) =>
  measure(
    { ...g, moves: g.moves.map(m => ({ ...m, amount: moveValue(g, m) })) },
    savedOf(g, bal),
    today
  );

export interface GoalInput {
  name: string;
  desc?: string;
  icon?: string;
  target: number;
  cur: string;
  date?: string;
  accs?: string[];
}

/** What is wrong with a goal as typed, as texts to translate; empty when it can be saved. */
export function checkGoal(x: GoalInput): string[] {
  const out: string[] = [];
  if (!x.name.trim()) out.push(N("Введите название"));
  if (!(Number.isSafeInteger(x.target) && x.target > 0))
    out.push(N("Сумма цели должна быть больше нуля"));
  if (x.date && !/^\d{4}-\d\d-\d\d$/.test(x.date)) out.push(N("Неверная дата"));
  if (x.accs?.some(id => !A[id])) out.push(N("Счёт не найден"));
  return out;
}

/**
 * Creates or changes a goal. History stays as it is. Money held on an account that was deleted and is
 * now taken off the goal is written off with a move, so that the history still adds up.
 */
export function saveGoal(x: GoalInput, id?: string): Goal {
  const g = id ? goalById(id) : undefined,
    accs = [...new Set((x.accs || []).filter(a => A[a]))];
  const fields = {
    name: x.name.trim(),
    desc: x.desc?.trim() || "",
    icon: x.icon?.trim() || "",
    target: x.target,
    cur: x.cur,
    date: x.date || "",
    accs,
  };
  if (g) {
    for (const old of goalAccs(g))
      if (!accs.includes(old) && !live(old) && heldOn(g, old) > 0)
        g.moves.push({ id: uid(), date: today, amount: -heldOn(g, old), acc: old });
    Object.assign(g, fields);
    return g;
  }
  const made: Goal = { id: uid(), created: today, status: "active", moves: [], ...fields };
  goals().push(made);
  return made;
}

/** The most that can be added now; Infinity for an independent goal. */
export const canAdd = (g: Goal, acc = liveAccs(g)[0]): number =>
  acc ? accountShare(acc).free : Infinity;
/** The most that can be taken out now, of one account when it has any. */
export const canTake = (g: Goal, acc = liveAccs(g)[0]): number => heldOn(g, acc);

/**
 * Records money put aside (amount > 0) or taken out (< 0). Returns a text to translate when it
 * cannot be done; then nothing changes.
 */
export function addMove(
  g: Goal,
  amount: number,
  date: string,
  note = "",
  acc: string | undefined = liveAccs(g)[0]
): string {
  if (!Number.isSafeInteger(amount) || amount === 0) return N("Введите сумму");
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return N("Неверная дата");
  if (goalAccs(g).length && !(acc && live(acc) && goalAccs(g).includes(acc)))
    return N("Счёт цели удалён");
  if (amount > 0 && amount > canAdd(g, acc)) return N("На счёте нет столько свободных денег");
  if (amount < 0 && -amount > canTake(g, acc)) return N("Нельзя снять больше, чем отложено");
  g.moves.push({
    id: uid(),
    date,
    amount,
    ...(acc ? { acc } : {}),
    ...(note.trim() ? { note: note.trim() } : {}),
  });
  g.moves.sort((a, b) => a.date.localeCompare(b.date));
  return "";
}
/** The history of one account of a goal going below zero on the way. */
function dips(moves: GoalMove[], acc: string): boolean {
  let run = 0;
  return moves.some(m => (m.acc || "") === acc && (run += m.amount) < 0);
}
/**
 * Changes an entry of the history: its date, amount and note; it stays on its account and stays an
 * addition or a withdrawal. Returns a text to translate when it cannot be done.
 */
export function editMove(g: Goal, id: string, amount: number, date: string, note = ""): string {
  const old = g.moves.find(m => m.id === id);
  if (!old) return N("Этой записи уже нет");
  if (!Number.isSafeInteger(amount) || amount === 0) return N("Введите сумму");
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return N("Неверная дата");
  const acc = old.acc || "",
    more = amount - old.amount;
  /* only what is added to it has to be free now */
  if (more > 0 && acc && (!live(acc) || more > accountShare(acc).free))
    return N("На счёте нет столько свободных денег");
  const rest = { ...old };
  delete rest.note;
  const next = g.moves
      .map(m =>
        m === old ? { ...rest, date, amount, ...(note.trim() ? { note: note.trim() } : {}) } : m
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
    total = next.reduce((s, m) => s + ((m.acc || "") === acc ? m.amount : 0), 0);
  if (total < 0 || (dips(next, acc) && !dips(g.moves, acc)))
    return N("С такой датой или суммой отложенное уйдёт в минус");
  g.moves = next;
  return "";
}
/** Removes one entry of the history; refused when the rest would go below zero. */
export function dropMove(g: Goal, id: string): string {
  const rest = g.moves.filter(m => m.id !== id),
    run: Record<string, number> = {};
  for (const m of rest)
    if ((run[m.acc || ""] = (run[m.acc || ""] || 0) + m.amount) < 0)
      return N("Без этой записи отложенное уйдёт в минус");
  g.moves = rest;
  return "";
}

export function setStatus(g: Goal, status: GoalStatus) {
  g.status = status;
  if (status === "completed") g.done = today;
  else delete g.done;
}
export function moveGoal(g: Goal, by: number) {
  const l = goals(),
    i = l.indexOf(g),
    j = i + by;
  if (i < 0 || j < 0 || j >= l.length) return;
  l.splice(i, 1);
  l.splice(j, 0, g);
}
export function deleteGoal(g: Goal) {
  db.goals = goals().filter(x => x !== g);
}
