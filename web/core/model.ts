import { late, provide } from "../late";
import { T } from "../i18n";
import { ADJ, EXP, INC, iso, uid } from "./util";
import { type Holding, gainOf } from "./accountcalc.ts";

provide({
  get db() {
    return db;
  },
});

/** Data model: everything the app knows lives in the global `db` (see types/model.d.ts), persisted by data/storage.js. */
export let db: Db;
/* Lookups */
export let A: Record<string, Account>, C: Record<string, Category>;
export function index() {
  if (typeof splitParents === "function" && db.tx) splitParents();
  A = Object.fromEntries(db.accounts.map(a => [a.id, a]));
  C = Object.fromEntries(db.cats.map(c => [c.id, c]));
  db.tx.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.t - b.t));
}
export const root = id => {
  const c = C[id];
  return c && c.parent && C[c.parent] ? c.parent : id;
};
export const cname = id => (C[id] ? late.catName(C[id]) : T("Без категории"));
export const full = id => {
  const r = root(id);
  return r === id ? cname(id) : cname(r) + " / " + cname(id);
};
export const aname = id => {
  const a = A[id];
  if (!a) return "?";
  return db.accounts.filter(x => x.name === a.name).length > 1
    ? a.name + " (" + a.group + ")"
    : a.name;
};
/* the eye: amounts are masked everywhere but where they are typed or set up */
export const amountsHidden = () =>
  !!(db && db.hide) && !["add", "settings", "chat"].includes(S.tab);
export const num = (k, d?) => (amountsHidden() ? "•••" : numText(k, d));
/** The same however amounts are shown: for what leaves the screen. */
export const numText = (k, d?) => {
  if (typeof d !== "number") d = late.digits("BYN");
  /* the number of digits is how round sums look: cents that are there are always shown */
  if (d < 2 && Math.round(Math.abs(k)) % 10 ** (2 - d)) d = 2;
  const f = 10 ** d,
    v = Math.round((Math.abs(k) * f) / 100);
  return (
    (k < 0 && v ? "−" : "") +
    String(Math.floor(v / f)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") +
    (d ? "," + String(v % f).padStart(d, "0") : "")
  );
};
export const money = (k, c = "BYN") => num(k, late.digits(c)) + " " + late.sym(c);
export const moneyText = (k, c = "BYN") => numText(k, late.digits(c)) + " " + late.sym(c);
/* Effect of a record on each account, in that account's currency */
export function moves(x) {
  if (x.type === INC || x.type === ADJ) return [[x.acc, x.amt]];
  if (x.type === EXP) return [[x.acc, -x.amt]];
  return [
    [x.acc, -x.amt],
    [x.to, x.toAmt],
  ];
}
/* What is on each account at the end of `day`, today by default. Records dated later are not money
   yet: every screen takes "now" from here. */
export function balances(day = today) {
  const b = {};
  for (const x of db.tx) if (x.date <= day) for (const [a, v] of moves(x)) b[a] = (b[a] || 0) + v;
  return b;
}
/** A day after every record: balances(ALL_TIME) counts those dated ahead too, as "Accounts" does. */
export const ALL_TIME = "9999-12-31";
/** Types that work the same are one type; the name of the old one stays for Money Manager files. */
const SAME_TYPE: Record<string, string> = { Card: "Accounts", "Debit Card": "Accounts" };
export const typeOf = (group: string): string => SAME_TYPE[group] || group;

/** What the holdings of an investment account have gained over the money paid for them: now, or on a
 *  day in the past as it was noted then. */
export function gainThen(a: Account, day?: string): number {
  if (a?.group !== "Investments" || !Array.isArray(a.hold)) return 0;
  if (!day || day >= today) return a.hold.reduce((s: number, h: Holding) => s + gainOf(h), 0);
  let v = 0;
  for (const [d, k] of (a.gains || []) as [string, number][]) if (d <= day) v = k;
  return v;
}
/* ===== Accounts with a limit: overdrafts and instalments ===== */

export interface Credit {
  limit: number;
  /** what has to be repaid; negative when more was paid in than was used */
  debt: number;
  /** what can still be used */
  left: number;
}
export const canHaveLimit = (a: Account) => a.group === "Overdrafts";
/** The limit of an account, what of it is used and what is left; null without one. `raw` is the
 *  balance of the records, undefined when there are none yet: then nothing is used. */
export function credit(a: Account, raw?: number): Credit | null {
  const limit = canHaveLimit(a) ? a.limit || 0 : 0;
  if (!(limit > 0)) return null;
  const left = raw === undefined ? limit : a.limitAs === "left" ? raw : limit + raw;
  return { limit, left, debt: limit - left };
}
const minus = (v: number) => (v ? -v : 0);
/** What an account shows as its balance: with a limit, the money that can still be used, or the debt
 *  with a minus when the user prefers it. */
export function shownBalance(a: Account, raw?: number, day?: string): number {
  const c = credit(a, raw);
  return c && a.limitShow !== "debt" ? c.left : ownBalance(a, raw, day);
}
/** The user's own money on an account: borrowed money is none, what is used of a limit is a debt. */
export function ownBalance(a: Account, raw?: number, day?: string): number {
  const c = credit(a, raw);
  return c ? minus(c.debt) : (raw || 0) + gainThen(a, day);
}
/** What an account adds to net worth, in its own currency. */
export function worthOf(a: Account, raw?: number, day?: string): number {
  const c = credit(a, raw);
  return c ? (a.limitCount === "left" ? c.left : minus(c.debt)) : (raw || 0) + gainThen(a, day);
}
/** The same at some moment of the past: before its first record an account did not exist. */
export const worthThen = (a: Account, raw?: number, day?: string): number =>
  raw === undefined ? 0 : worthOf(a, raw, day);
/** "Can be used 5 000 of 10 000", or "" for an account without a limit. */
export function creditText(a: Account, raw?: number): string {
  const c = credit(a, raw);
  return c
    ? T("доступно {left} из {limit}", { left: money(c.left, a.cur), limit: money(c.limit, a.cur) })
    : "";
}
/** Of the debt and what is left, the one the balance does not say already. */
export function creditSide(a: Account, raw?: number): string {
  const c = credit(a, raw);
  if (!c || a.limitShow === "debt") return creditText(a, raw);
  const limit = T("лимит {sum}", { sum: money(c.limit, a.cur) });
  return c.debt > 0 ? T("погасить {sum}", { sum: money(c.debt, a.cur) }) + " · " + limit : limit;
}
/** The colour of an account with a limit, told against the limit: less than it is red, exactly it the
 *  theme's colour, more is green. "" for an account without a limit. */
export function limitTone(a: Account, raw?: number): string {
  const c = credit(a, raw);
  return !c ? "" : c.left < c.limit ? "out" : c.left > c.limit ? "in" : "accent";
}
/** Rubles for one unit of a currency; 0 while no rate is known: that is never taken for one. */
export const bynRate = (cur: string): number =>
  !cur || cur === "BYN" ? 1 : db.rates[cur] > 0 ? db.rates[cur] : 0;
/** Whether a sum in one currency can be said in another. */
export const canExchange = (from: string, to: string): boolean =>
  from === to || (bynRate(from) > 0 && bynRate(to) > 0);
/** The National Bank's rate as last loaded, for a currency that has one; else 0. */
export const offeredRate = (cur: string): number =>
  (db.rc?.nbrb?.[cur.toLowerCase()] || 0) / (cur === "RUB" ? 100 : 1);
/** An account's sum in rubles; 0 without a rate, so that totals leave it out (and say so). */
export const toByn = (v, a) => v * bynRate(A[a].cur);
/* State */
/** The day it is now; refreshDay() moves it on while the app stays open. */
export let today = iso(new Date());
export const S: AppState = {
  tab: "home",
  open: "",
  edited: "",
  more: "",
  from_tab: "home",
  sub: "days",
  day: "",
  nq: "",
  mode: "month",
  anchor: today,
  from: today.slice(0, 8) + "01",
  to: today,
  acc: "",
  kind: EXP,
  cat: "",
  q: "",
  chart: "donut",
  shown: 100,
  form: { type: EXP },
  edit: null,
};
/**
 * True when the day has changed. A period that ran to the old day follows it; one the person chose
 * stays where it is.
 */
export function refreshDay(): boolean {
  const was = today,
    now = iso(new Date());
  if (was === now) return false;
  today = now;
  if (S.anchor === was) S.anchor = now;
  if (S.to === was) {
    if (S.from === was.slice(0, 8) + "01") S.from = now.slice(0, 8) + "01";
    S.to = now;
  }
  return true;
}
/** A form that got today's date by itself follows the day. */
export function followDay(f: Record<string, any>) {
  if (f.dateAuto) f.date = today;
}
export function group(list, key) {
  const m = new Map();
  for (const x of list) {
    const k = key(x);
    m.set(k, (m.get(k) || 0) + x.byn);
  }
  return [...m].sort((a, b) => b[1] - a[1]);
}
/* ===== Categories: cleanup and manager ===== */
export const usage = () => {
  const m = {};
  db.tx.forEach(x => {
    if (x.cat) m[x.cat] = (m[x.cat] || 0) + 1;
  });
  return m;
};
/* ===== Grouped settings, one rates card, loan chart ===== */
export const hasKids = id => db.cats.some(c => c.parent === id && !c.gone);
/* a category with subcategories holds no records of its own: they move to a subcategory of the same name */
export function splitParents() {
  let moved = false;
  for (const p of db.cats.filter(c => !c.parent)) {
    if (!db.cats.some(c => c.parent === p.id && !c.gone)) continue;
    const own = db.tx.filter(x => x.cat === p.id);
    if (!own.length) continue;
    let k = db.cats.find(c => c.parent === p.id && c.name.toLowerCase() === p.name.toLowerCase());
    if (!k) {
      k = { id: uid(), name: p.name, type: p.type, parent: p.id, icon: p.icon || "" };
      db.cats.push(k);
    }
    k.gone = false;
    own.forEach(x => (x.cat = k.id));
    moved = true;
  }
  return moved;
}

export function setDb(value: typeof db) {
  db = value;
}
