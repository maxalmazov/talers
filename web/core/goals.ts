import { N } from "../i18n";
import { uid } from "./util";
import { A, balances, db, today } from "./model";
import {
  type Goal,
  type GoalMove,
  type GoalStatus,
  covered,
  freeToAllocate,
  movesTotal,
  measure,
} from "./goalcalc";

/*
 * Savings goals in the data (db.goals, kept like every other setting: SQLite "meta", JSON and
 * Drive backups; never in Money Manager files). The calculations are in goalcalc.ts.
 * A goal never adds money: progress is either the goal's own record of money put aside, or the
 * part of one account's balance set aside for it.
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
  }
  return db.goals;
}
export const goalById = (id: string): Goal | undefined => goals().find(g => g.id === id);

/** An amount in one currency in another, through the rates to the ruble used everywhere else. */
export const exchange = (amount: number, from: string, to: string): number =>
  from === to ? amount : Math.round((amount * (db.rates[from] || 1)) / (db.rates[to] || 1));

/** The linked account, when it still exists. */
export const goalAccount = (g: Goal) => (g.acc && A[g.acc] && !A[g.acc].gone ? A[g.acc] : null);

/** Goals that hold part of an account; archived ones hold nothing. */
export const linkedTo = (acc: string): Goal[] =>
  goals().filter(g => g.acc === acc && g.status !== "archived");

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
    balance = bal[acc] || 0,
    allocated = l.reduce((s, g) => s + movesTotal(g), 0);
  return {
    balance,
    allocated,
    free: freeToAllocate(l, balance),
    short: allocated > Math.max(0, balance),
    covered: covered(l, balance),
  };
}

/** What a goal has, in its own currency. */
export function savedOf(g: Goal, bal?: Record<string, number>): number {
  if (!g.acc) return movesTotal(g);
  const a = goalAccount(g);
  if (!a || g.status === "archived") return 0;
  return exchange(accountShare(a.id, bal).covered[g.id] || 0, a.cur, g.cur);
}

export const goalProgress = (g: Goal, bal?: Record<string, number>) =>
  measure(g, savedOf(g, bal), today);

export interface GoalInput {
  name: string;
  desc?: string;
  icon?: string;
  target: number;
  cur: string;
  date?: string;
  acc?: string;
}

/** What is wrong with a goal as typed, as texts to translate; empty when it can be saved. */
export function checkGoal(x: GoalInput): string[] {
  const out: string[] = [];
  if (!x.name.trim()) out.push(N("Введите название"));
  if (!(Number.isSafeInteger(x.target) && x.target > 0))
    out.push(N("Сумма цели должна быть больше нуля"));
  if (x.date && !/^\d{4}-\d\d-\d\d$/.test(x.date)) out.push(N("Неверная дата"));
  if (x.acc && !A[x.acc]) out.push(N("Счёт не найден"));
  return out;
}

/** Creates or changes a goal. History stays as it is; linking to an account takes its currency. */
export function saveGoal(x: GoalInput, id?: string): Goal {
  const g = id ? goalById(id) : undefined,
    acc = x.acc && A[x.acc] ? x.acc : "";
  const fields = {
    name: x.name.trim(),
    desc: x.desc?.trim() || "",
    icon: x.icon?.trim() || "",
    target: x.target,
    cur: acc ? A[acc].cur : x.cur,
    date: x.date || "",
    acc,
  };
  if (g) {
    Object.assign(g, fields);
    return g;
  }
  const made: Goal = { id: uid(), created: today, status: "active", moves: [], ...fields };
  goals().push(made);
  return made;
}

/** The most that can be added now; Infinity for an independent goal. */
export function canAdd(g: Goal): number {
  return g.acc && goalAccount(g) ? accountShare(g.acc).free : Infinity;
}
/** The most that can be taken out now. */
export const canTake = (g: Goal): number => movesTotal(g);

/**
 * Records money put aside (amount > 0) or taken out (< 0). Returns a text to translate when it
 * cannot be done; then nothing changes.
 */
export function addMove(g: Goal, amount: number, date: string, note = ""): string {
  if (!Number.isSafeInteger(amount) || amount === 0) return N("Введите сумму");
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return N("Неверная дата");
  if (g.acc && !goalAccount(g)) return N("Счёт цели удалён");
  if (amount > 0 && amount > canAdd(g)) return N("На счёте нет столько свободных денег");
  if (amount < 0 && -amount > canTake(g)) return N("Нельзя снять больше, чем отложено");
  g.moves.push({ id: uid(), date, amount, ...(note.trim() ? { note: note.trim() } : {}) });
  g.moves.sort((a, b) => a.date.localeCompare(b.date));
  return "";
}
/** Removes one entry of the history; refused when the rest would go below zero. */
export function dropMove(g: Goal, id: string): string {
  const rest = g.moves.filter(m => m.id !== id);
  let run = 0;
  for (const m of rest)
    if ((run += m.amount) < 0) return N("Без этой записи отложенное уйдёт в минус");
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
