import { T } from "../i18n";
import { ADJ, INC, TRF } from "./util";
import {
  A,
  canExchange,
  canHaveLimit,
  credit,
  db,
  index,
  moves,
  today,
  typeOf,
  toByn,
} from "./model";
import { exchange } from "./goals";
import { NO_RATE, checkRecord, makeRecord, type RecordInput } from "./record";
import {
  type Deposit,
  type Grace,
  type Holding,
  type Instalment,
  type InstalmentRow,
  type Payout,
  addMonths,
  dueOf,
  gainOf,
  instalmentPlan,
  plannedSum,
  payoutDates,
  payouts,
  statements,
} from "./accountcalc";

/*
 * What an account is for, beyond its balance: instalment purchases and the grace period of an
 * account with a limit, the terms of a deposit, the holdings of an investment account (fields of the
 * account), and debts between people (db.owes). As with recurring payments, dates ahead are
 * expectations: only a record moves money. What was paid is known by the id of its record; delete
 * the record and the payment is due again.
 */

const recordIds = () => new Set(db.tx.map(x => x.id));
const recordsById = () => new Map(db.tx.map(x => [x.id, x]));
/** Payments marked as made: with a record that is still there, or without one ("" as the id). */
const isPaid = (mark: string | undefined, ids: Set<string>) =>
  mark === "" || (!!mark && ids.has(mark));

/* ---------- instalment purchases ---------- */

export const instalments = (a: Account): Instalment[] =>
  canHaveLimit(a) && Array.isArray(a.parts) ? a.parts : [];
export interface InstalmentState {
  rows: (InstalmentRow & { paid: boolean })[];
  next?: InstalmentRow;
  /** not paid yet */
  left: number;
  paidCount: number;
}
/** The money of each payment made: of its record, or as noted when there is none. */
export function paidSums(p: Instalment, byId = recordsById()): Record<string, number> {
  const got: Record<string, number> = {};
  for (const [k, mark] of Object.entries(p.paid || {})) {
    if (mark === "") got[k] = p.sums?.[k] ?? plannedSum(p, +k);
    else {
      const x = byId.get(mark);
      if (x?.type === TRF) got[k] = x.toAmt ?? x.amt;
      else if (x?.type === INC) got[k] = x.amt;
    }
  }
  return got;
}
export function instalmentState(p: Instalment, byId = recordsById()): InstalmentState {
  const got = paidSums(p, byId),
    rows = instalmentPlan(p, got),
    open = rows.filter(r => !r.paid);
  return {
    rows,
    next: open[0],
    left: open.reduce((s, r) => s + r.sum, 0),
    paidCount: rows.length - open.length,
  };
}

/* ---------- the grace period ---------- */

export interface GraceNeed {
  statement: string;
  due: string;
  /** still to pay by `due` */
  sum: number;
}
/** The balance of the records at the end of a day; undefined before the first of them. */
function rawOn(id: string, day: string): number | undefined {
  let v: number | undefined;
  for (const x of db.tx)
    if (x.date <= day) for (const [a, m] of moves(x)) if (a === id) v = (v || 0) + m;
  return v;
}
/**
 * What has to be paid for the closed statements: the debt of the statement day less what came in
 * since. Instalment purchases are not in it, they have payments of their own. The first item can be
 * late, the others are ahead; statements that are paid give nothing.
 */
export function graceNeeds(a: Account): GraceNeed[] {
  const g: Grace | undefined = canHaveLimit(a) ? a.grace : undefined;
  if (!g || !credit(a, 0)) return [];
  const byParts = new Map<string, string>();
  for (const p of instalments(a))
    for (const [k, tx] of Object.entries(p.paid || {})) if (tx) byParts.set(tx, p.id + k);
  const dateOf = new Map(db.tx.map(x => [x.id, x.date])),
    all = statements(g, today, 6)
      .map(st => ({ statement: st, due: dueOf(g, st) }))
      .sort((x, y) => x.due.localeCompare(y.due)),
    gone = all.filter(s => s.due < today).slice(-1);
  return [...gone, ...all.filter(s => s.due >= today)]
    .map(s => {
      const raw = rawOn(a.id, s.statement);
      if (raw === undefined) return { ...s, sum: 0 };
      let need = credit(a, raw)!.debt;
      for (const p of instalments(a))
        if (p.date <= s.statement)
          for (const r of instalmentState(p).rows) {
            const mark = p.paid?.[r.k],
              before = r.paid && (!mark || dateOf.get(mark)! <= s.statement);
            if (!before) need -= r.sum;
          }
      for (const x of db.tx)
        if (x.date > s.statement && x.date <= today && !byParts.has(x.id))
          for (const [id, v] of moves(x)) if (id === a.id && v > 0) need -= v;
      return { ...s, sum: Math.max(0, need) };
    })
    .filter(s => s.sum > 0);
}

/* ---------- deposits ---------- */

export const depositOf = (a: Account): Deposit | undefined =>
  typeOf(a.group) === "Savings" && a.deposit?.rate > 0 ? a.deposit : undefined;
/** Interest ahead: to the end of the term, without one for a year. */
export function depositPayouts(a: Account): Payout[] {
  const d = depositOf(a);
  if (!d) return [];
  const by = new Map<string, number>();
  for (const x of db.tx)
    for (const [id, v] of moves(x)) if (id === a.id) by.set(x.date, (by.get(x.date) || 0) + v);
  const steps = [...by].sort((x, y) => x[0].localeCompare(y[0])),
    known = new Map<string, number>();
  const balanceOn = (day: string) => {
    const had = known.get(day);
    if (had !== undefined) return had;
    const v = steps.reduce((s, [at, m]) => (at <= day ? s + m : s), 0);
    known.set(day, v);
    return v;
  };
  return payouts(
    d,
    balanceOn,
    today,
    d.end || addMonths(today, 12),
    isPaid(d.got?.[today], recordIds())
  );
}

/** The interest of a payout day in the past, by the balances of the time. */
export function payoutOn(a: Account, day: string): number {
  const d = depositOf(a);
  return (d && payouts(d, x => rawOn(a.id, x) || 0, day, day)[0]?.sum) || 0;
}
/** The last payout day that has passed without a record; "" when there is none. */
export function payoutMissed(a: Account): string {
  const d = depositOf(a);
  if (!d) return "";
  const day = payoutDates(d, d.start, today)
    .filter(x => x < today)
    .pop();
  return day && !isPaid(d.got?.[day], recordIds()) ? day : "";
}

/* ---------- investments ---------- */

export const holdings = (a: Account): Holding[] =>
  typeOf(a.group) === "Investments" && Array.isArray(a.hold) ? a.hold : [];
/** After holdings or prices change: what they had gained by today, for net worth in the past. */
export function noteGain(a: Account) {
  const log: [string, number][] = (a.gains || []).filter(([d]: [string, number]) => d !== today);
  log.push([today, holdings(a).reduce((s, h) => s + gainOf(h), 0)]);
  a.gains = log;
}

/* ---------- debts between people ---------- */

/** A part paid back: `sum` in the debt's currency. */
export interface OweBack {
  id: string;
  date: string;
  sum: number;
  tx?: string;
  /** what the record moved on the other side when `sum` was noted, and in which currency */
  paid?: number;
  paidCur?: string;
}
export interface Owe {
  id: string;
  who: string;
  /** true: I owe; false: they owe me */
  mine: boolean;
  sum: number;
  cur: string;
  date: string;
  due?: string;
  remind?: number;
  note?: string;
  /** the account of the debt, when it is kept with records, and the one the money went from or to */
  acc?: string;
  from?: string;
  /** the record it began with */
  tx?: string;
  /** what was paid back: by a record, or just noted */
  back: OweBack[];
  /** forgiven or settled some other way */
  closed?: string;
  /** when it was put into the archive, once nothing was left */
  archived?: string;
  /** the correction that took the rest off the account then */
  closedTx?: string;
}
/** The other side of a record of a debt than the debt account: its sum and account. */
const otherSide = (x: Tx, acc?: string): [number, string] =>
  !!acc && x.acc === acc && x.to ? [x.toAmt ?? x.amt, x.to] : [x.amt, x.acc];
/* what the record holds now, to scale the noted sum by if it is corrected later */
function notePaid(o: Owe, b: OweBack, x: Tx) {
  const [paid, acc] = otherSide(x, o.acc);
  b.paid = paid;
  b.paidCur = A[acc]?.cur;
}
export function owes(): Owe[] {
  if (!Array.isArray(db.owes)) db.owes = [];
  let byId: Map<string, Tx> | undefined;
  for (const o of db.owes as Owe[]) {
    if (!Array.isArray(o.back)) o.back = [];
    for (const b of o.back) {
      const x = b.tx && !b.paid ? (byId ||= recordsById()).get(b.tx) : undefined;
      if (x) notePaid(o, b, x);
    }
  }
  return db.owes;
}
/* a corrected record in another currency than the debt changes it at the rate of the repayment */
function corrected(o: Owe, b: OweBack, x: Tx): number {
  const [paid, acc] = otherSide(x, o.acc),
    cur = A[acc]?.cur;
  if (cur === o.cur) return paid;
  return b.paid && cur === b.paidCur ? Math.round((b.sum * paid) / b.paid) : b.sum;
}
export function oweBack(o: Owe): OweBack[] {
  const by = recordsById();
  return o.back.flatMap(b => {
    if (!b.tx) return [b];
    const x = by.get(b.tx);
    if (!x) return [];
    /* the record may have been corrected: on an account in the debt's currency it says itself */
    const same = !!o.acc && A[o.acc]?.cur === o.cur,
      sum = !same ? corrected(o, b, x) : x.to === o.acc ? (x.toAmt ?? x.amt) : x.amt;
    return [{ ...b, date: x.date, sum }];
  });
}
export const oweLeft = (o: Owe): number =>
  o.closed ? 0 : Math.max(0, o.sum - oweBack(o).reduce((s, b) => s + b.sum, 0));
const alive = (id?: string) => !!id && !!A[id] && !A[id].gone;
/** The account the debt is kept on, while it is there. */
export const oweAccount = (o: Owe): string => (alive(o.acc) ? o.acc! : "");
/** The account chosen for the last debt: offered for the next one. Accounts the app made by itself
 *  in 1.0.60 (`people`) are not offered. */
export const usualOweAccount = (): string =>
  owes()
    .map(oweAccount)
    .filter(id => id && !A[id].people)
    .pop() || "";
/** Moves the records of a debt to another account; returns what is wrong, or "". */
export function moveOwe(o: Owe, to: string): string {
  const old = o.acc;
  if (!old || old === to) return "";
  const ids = new Set([o.tx, o.closedTx, ...o.back.map(b => b.tx)].filter(Boolean)),
    list = db.tx.filter(x => ids.has(x.id));
  if (list.some(x => (x.acc === old ? x.to : x.acc) === to)) return T("Выберите два разных счёта");
  if (A[old] && !canExchange(A[old].cur, A[to].cur)) return T(NO_RATE);
  /* what was paid back, and what is left, as the debt itself has it before anything is converted */
  const sums = new Map(oweBack(o).map(b => [b.id, b.sum])),
    rest = Math.max(0, o.sum - [...sums.values()].reduce((a, v) => a + v, 0));
  const turn = (v: number) => (A[old] ? exchange(v, A[old].cur, A[to].cur) : v);
  for (const x of list)
    if (x.to === old) {
      x.toAmt = turn(x.toAmt ?? x.amt);
      x.to = to;
    } else if (x.acc === old) {
      if (x.to) x.toAmt ??= x.amt;
      x.amt = turn(x.amt);
      x.acc = to;
      /* in the same currency the value stays what it was */
      if (A[old]?.cur !== A[to].cur) x.byn = Math.round(toByn(x.amt, to));
    }
  o.acc = to;
  const byId = new Map(list.map(x => [x.id, x]));
  /* on an account in the debt's currency the records say the debt: exactly, whatever the rate */
  const exact = (id: string | undefined, sum: number) => {
    const x = id ? byId.get(id) : undefined;
    if (!x || A[to].cur !== o.cur) return;
    if (x.to === to) x.toAmt = sum;
    else {
      x.amt = x.type === ADJ ? Math.sign(x.amt) * sum : sum;
      if (A[old]?.cur !== A[to].cur) x.byn = Math.round(toByn(x.amt, to));
    }
  };
  exact(o.tx, o.sum);
  exact(o.closedTx, rest);
  for (const b of o.back) {
    const x = b.tx ? byId.get(b.tx) : undefined;
    if (!x) continue;
    b.sum = sums.get(b.id)!;
    exact(b.tx, b.sum);
    notePaid(o, b, x);
  }
  /* an account made by the app itself goes away with its last record */
  const a = A[old];
  if (
    a?.people &&
    !db.tx.some(x => x.acc === old || x.to === old) &&
    !owes().some(q => q.acc === old)
  )
    a.gone = true;
  return "";
}

/* ---------- what is due, for the calendar, the forecast and reminders ---------- */

export interface Due {
  /** the same for the same payment, whenever it is asked for */
  id: string;
  kind: "part" | "grace" | "deposit" | "owe";
  /** the account, or the debt between people */
  ref: string;
  /** which of them: the purchase and the number of the payment */
  part?: string;
  k?: number;
  date: string;
  name: string;
  sum: number;
  cur: string;
  /** money comes in */
  income: boolean;
  remind?: number;
  /** accounts it would change, when they are known */
  flow: [string, number][];
}
/** Money leaves an account for this one; unknown without the usual account or in another currency. */
const paidFrom = (a: Account, sum: number): [string, number][] =>
  a.payFrom && A[a.payFrom] && !A[a.payFrom].gone && A[a.payFrom].cur === a.cur
    ? [
        [a.payFrom, -sum],
        [a.id, sum],
      ]
    : [];

/** Everything not paid yet with a date up to `to`, late payments included, by date. */
export function dues(to: string): Due[] {
  const out: Due[] = [],
    byId = recordsById(),
    ids = recordIds();
  for (const a of db.accounts) {
    if (a.gone) continue;
    for (const p of instalments(a))
      for (const r of instalmentState(p, byId).rows)
        if (!r.paid && r.date <= to)
          out.push({
            id: ["part", a.id, p.id, r.k].join(":"),
            kind: "part",
            ref: a.id,
            part: p.id,
            k: r.k,
            date: r.date,
            name: p.name,
            sum: r.sum,
            cur: a.cur,
            income: false,
            remind: p.remind,
            flow: paidFrom(a, r.sum),
          });
    /* a later statement repeats what an earlier one still asks for: only the difference is new */
    let asked = 0;
    for (const n of graceNeeds(a)) {
      const more = n.sum - asked;
      asked = Math.max(asked, n.sum);
      if (more > 0 && n.due <= to)
        out.push({
          id: ["grace", a.id, n.statement].join(":"),
          kind: "grace",
          ref: a.id,
          date: n.due,
          name: a.name,
          sum: more,
          cur: a.cur,
          income: false,
          remind: a.grace.remind,
          flow: paidFrom(a, more),
        });
    }
    const d = depositOf(a);
    if (d)
      for (const x of depositPayouts(a))
        if (x.date <= to && x.sum > 0 && !isPaid(d.got?.[x.date], ids)) {
          const into = d.pay === "out" ? d.to || "" : a.id;
          out.push({
            id: ["deposit", a.id, x.date].join(":"),
            kind: "deposit",
            ref: a.id,
            date: x.date,
            name: a.name,
            sum: x.sum,
            cur: a.cur,
            income: true,
            remind: d.remind,
            flow: A[into] && !A[into].gone && A[into].cur === a.cur ? [[into, x.sum]] : [],
          });
        }
  }
  for (const o of owes()) {
    const left = oweLeft(o);
    if (!left || !o.due || o.due > to) continue;
    const known = o.mine && o.acc && o.from && A[o.from] && !A[o.from].gone && A[o.acc];
    out.push({
      id: "owe:" + o.id,
      kind: "owe",
      ref: o.id,
      date: o.due,
      name: o.who,
      sum: left,
      cur: o.cur,
      income: !o.mine,
      remind: o.remind,
      flow:
        known && A[o.from!].cur === o.cur && A[o.acc!].cur === o.cur
          ? [
              [o.from!, -left],
              [o.acc!, left],
            ]
          : [],
    });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || x.name.localeCompare(y.name));
}

/* ---------- making the records ---------- */

/** Writes a record; returns its id, or what is wrong. */
export function writeRecord(f: RecordInput): { id?: string; error?: string } {
  const bad = checkRecord(f);
  if (bad.length) return { error: T(bad[0]) };
  const x = makeRecord(f);
  db.tx.push(x);
  index();
  return { id: x.id };
}
/** The payments of a purchase whose day has passed count as made before the app knew of them. */
export const paidBefore = (p: Pick<Instalment, "first" | "months">): number => {
  let n = 0;
  while (n < p.months && addMonths(p.first, n) < today) n++;
  return n;
};
