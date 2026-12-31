import { N, T } from "../i18n";
import { EXP, INC, TRF, uid } from "./util";
import { A, C, db, index, money, moves, root, today, toByn, credit, moneyText } from "./model";
import { dues } from "./accountplans";
import { exchange } from "./goals";
import { type Loan, type LoanBook, type LoanRow, loanBook, loanRows, openLoans } from "./loans";
import { type RecordInput, checkRecord, makeRecord } from "./record";
import {
  type Repeat,
  shiftDays,
  checkRepeat,
  dates,
  nextDate,
  periodStart,
  periodEnd,
  weekday,
} from "./recurcalc";

/*
 * Recurring payments. Three things are kept apart:
 * - a rule (db.recurring): what should happen and when;
 * - an occurrence: one expected payment of a rule on one date. Occurrences are worked out from the
 *   rule whenever they are needed and never stored, so asking twice gives the same ones and a month
 *   without opening the app loses none. Only what the user decided about a date is stored, in the
 *   rule's `occ` under that date: paid (with the id of the record made), skipped, cancelled, or
 *   changed for this date only;
 * - a record (db.tx): the real money. Only confirming an occurrence makes one, with the same code
 *   as the record form; an expected payment never touches balances, statistics or net worth.
 * Rules are settings like any other (SQLite "meta", JSON and Drive backups), never in Money
 * Manager files.
 */

export type RuleStatus = "active" | "paused" | "archived";
export type OccStatus =
  "upcoming" | "due" | "overdue" | "completed" | "skipped" | "cancelled" | "paused";

/** What an occurrence would make: amounts in minor units of the account's currency. */
export interface Payment {
  amount: number;
  acc: string;
  to?: string;
  toAmount?: number;
  cat?: string;
  note?: string;
}

/** A decision about one date of a rule. */
export interface Decision {
  status?: "completed" | "skipped" | "cancelled";
  /** the record made when it was paid; "": paid, its record went with "delete all records" */
  tx?: string;
  /** when it was decided */
  at?: string;
  /** what was expected then, so later edits of the rule do not rewrite history */
  expected?: Payment & { cur: string };
  /** a change of this date only: other values, or another date */
  change?: Partial<Payment> & { date?: string };
  /** records the user said are not this payment, so they are not suggested again */
  notTx?: string[];
}

export interface Rule extends Payment {
  id: string;
  name: string;
  type: number;
  tags?: string[];
  repeat: Repeat;
  status: RuleStatus;
  /** pauses: no payment is expected from `from` to `to` (open while paused) */
  pauses: { from: string; to?: string }[];
  /** days before a payment to remind of it; empty: no reminders */
  remind: number[];
  /** optional link to a loan of the loan planner */
  loan?: string;
  created: string;
  updated: string;
  occ: Record<string, Decision>;
  /** for "this and following" edits: the rule this one continues */
  prev?: string;
}

export interface Occurrence {
  key: string;
  rule: Rule;
  /** the date in the schedule */
  date: string;
  /** the date it is expected on (moved for this date only, or the same) */
  when: string;
  type: number;
  status: OccStatus;
  pay: Payment;
  cur: string;
  /** the record made, when paid and still there */
  tx: Tx | null;
  /** paid, but its record was deleted since */
  txMissing: boolean;
}

/** Ends an open pause yesterday; one that began today is dropped. */
function closePause(r: Rule) {
  const p = r.pauses[r.pauses.length - 1];
  if (!p || p.to) return;
  p.to = shiftDays(today, -1);
  if (p.to < p.from) r.pauses.pop();
}

/** The rules, made usable whatever was stored; nothing is dropped. */
export function rules(): Rule[] {
  if (!Array.isArray(db.recurring)) db.recurring = [];
  for (const r of db.recurring as Rule[]) {
    if (!r.id) r.id = uid();
    if (!r.occ || typeof r.occ !== "object") r.occ = {};
    if (!Array.isArray(r.pauses)) r.pauses = [];
    if (!Array.isArray(r.remind)) r.remind = [];
    if (!["active", "paused", "archived"].includes(r.status)) r.status = "active";
    if (!r.repeat) r.repeat = { unit: "month", every: 1, start: r.created || today };
    /* a rule taken out of the archive while paused used to keep the pause open for ever */
    if (r.status === "active") closePause(r);
  }
  return db.recurring;
}
export const ruleById = (id: string) => rules().find(r => r.id === id);
export const curOf = (acc: string) => (A[acc] ? A[acc].cur : "BYN");

const paused = (r: Rule, d: string) => r.pauses.some(p => d >= p.from && (!p.to || d <= p.to));
const txById = () => new Map(db.tx.map(x => [x.id, x]));

/**
 * Occurrences expected within [from, to] by their (possibly moved) date, in date order. Archived
 * rules give none unless asked for; dates in a pause count as paused.
 */
export function occurrences(
  from: string,
  to: string,
  opts: { archived?: boolean; rule?: string } = {}
): Occurrence[] {
  const out: Occurrence[] = [],
    tx = txById();
  for (const r of rules()) {
    if (opts.rule && r.id !== opts.rule) continue;
    if (r.status === "archived" && !opts.archived) continue;
    /* a date can be moved for one occurrence: look a little wider and filter by the moved date */
    const ds = new Set(dates(r.repeat, shiftDays(from, -62), shiftDays(to, 62)));
    for (const d of Object.keys(r.occ)) if (r.occ[d].status || r.occ[d].change?.date) ds.add(d);
    for (const d of ds) {
      const o = occurrence(r, d, tx);
      if (o.when >= from && o.when <= to) out.push(o);
    }
  }
  return out.sort((a, b) => a.when.localeCompare(b.when) || a.rule.name.localeCompare(b.rule.name));
}

/** One occurrence of a rule on a schedule date. */
export function occurrence(r: Rule, date: string, tx = txById()): Occurrence {
  const dec = r.occ[date] || {},
    when = dec.change?.date || date,
    base: Payment = {
      amount: r.amount,
      acc: r.acc,
      to: r.to,
      toAmount: r.toAmount,
      cat: r.cat,
      note: r.note,
    },
    pay: Payment = dec.status ? { ...base, ...dec.expected } : { ...base, ...dec.change };
  delete (pay as { date?: string }).date;
  /* in one currency a transfer receives what was sent, also when only the sum sent was changed */
  if (r.type === TRF && pay.to && curOf(pay.acc) === curOf(pay.to)) pay.toAmount = pay.amount;
  const record = dec.tx ? tx.get(dec.tx) || null : null,
    lost = dec.status === "completed" && !record && dec.tx !== "";
  let status: OccStatus;
  if (lost) status = "overdue";
  else if (dec.status) status = dec.status;
  else if (paused(r, when)) status = "paused";
  else status = when < today ? "overdue" : when === today ? "due" : "upcoming";
  return {
    key: r.id + "|" + date,
    rule: r,
    date,
    when,
    type: r.type,
    status,
    pay,
    cur: dec.expected?.cur || curOf(pay.acc),
    tx: record,
    txMissing: lost,
  };
}

/** The next expected payment of a rule from today, or null. */
export function nextOf(r: Rule): Occurrence | null {
  if (r.status !== "active") return null;
  let from = today;
  for (let k = 0; k < 50; k++) {
    const d = nextDate(r.repeat, from);
    if (!d) return null;
    const o = occurrence(r, d);
    if (o.status === "upcoming" || o.status === "due") return o;
    from = shiftDays(d, 1);
  }
  return null;
}

/** Overdue occurrences of every active rule since its start. */
export const overdue = (): Occurrence[] =>
  occurrences("1900-01-01", shiftDays(today, -1)).filter(o => o.status === "overdue");

export interface RuleInput extends Payment {
  name: string;
  type: number;
  repeat: Repeat;
  remind: number[];
  tags?: string[];
  loan?: string;
}

/** What is wrong with a rule as typed, as texts to translate. */
export function checkRule(x: RuleInput): string[] {
  const out: string[] = [];
  if (!x.name.trim()) out.push(N("Введите название"));
  if (![INC, EXP, TRF].includes(x.type)) out.push(N("Выберите тип"));
  out.push(
    ...checkRecord({
      type: x.type,
      date: x.repeat.start,
      acc: x.acc,
      amt: x.amount,
      to: x.to,
      toAmt: x.toAmount,
      cat: x.cat,
    })
  );
  if (x.cat && C[x.cat] && C[x.cat].type !== x.type) out.push(N("Выберите категорию"));
  const bad = checkRepeat(x.repeat);
  if (bad.includes("start")) out.push(N("Неверная дата"));
  if (bad.includes("end")) out.push(N("Дата окончания раньше начала"));
  if (bad.includes("every")) out.push(N("Интервал от 1 до 1000"));
  if (bad.includes("count")) out.push(N("Число платежей должно быть больше нуля"));
  if (bad.some(b => ["unit", "day", "weekday"].includes(b))) out.push(N("Проверьте повторение"));
  if (!x.remind.every(d => Number.isInteger(d) && d >= 0 && d <= 60))
    out.push(N("Напоминание от 0 до 60 дней"));
  return [...new Set(out)];
}

const fields = (x: RuleInput) => ({
  name: x.name.trim(),
  type: x.type,
  amount: x.amount,
  acc: x.acc,
  to: x.type === TRF ? x.to : undefined,
  toAmount: x.type === TRF ? (x.toAmount ?? x.amount) : undefined,
  cat: x.type === TRF ? undefined : x.cat,
  note: (x.note || "").trim(),
  tags: x.tags?.length ? [...x.tags] : undefined,
  repeat: { ...x.repeat, end: x.repeat.end || undefined, count: x.repeat.count || undefined },
  remind: [...new Set(x.remind)].sort((a, b) => a - b),
  loan: x.loan || undefined,
});

/** A new rule. */
export function addRule(x: RuleInput): Rule {
  const r: Rule = {
    id: uid(),
    status: "active",
    pauses: [],
    occ: {},
    created: today,
    updated: today,
    ...fields(x),
  };
  rules().push(r);
  return r;
}

const weekdayOf = (r: Repeat) => r.weekday ?? weekday(r.start);
const later = (a?: string, b?: string) => (a && (!b || a > b) ? a : b);
/** Whether two repeats fall on the same days; where they end does not matter. */
function sameDays(a: Repeat, b: Repeat): boolean {
  const all = (r: Repeat) =>
    dates(
      { ...r, end: undefined, since: undefined, count: undefined },
      r.start,
      shiftDays(today, 1500)
    ).join();
  return a.unit === b.unit && a.every === b.every && all(a) === all(b);
}
/** The last date the user has decided about (paid, skipped, cancelled), or "". */
const lastDecided = (r: Rule) =>
  Object.keys(r.occ)
    .filter(d => r.occ[d].status)
    .sort()
    .pop() || "";
/** Another weekday of "every N weeks" stays in the same weeks as before. */
function sameWeeks(old: Repeat, rp: Repeat): Repeat {
  if (old.unit !== "week" || rp.unit !== "week" || rp.start !== old.start) return rp;
  if (weekdayOf(old) === weekdayOf(rp)) return rp;
  return { ...rp, start: periodStart(rp.start, "week"), weekday: weekdayOf(rp) };
}

/**
 * Changes the whole rule. Paid, skipped and cancelled dates keep what was expected when they were
 * decided; dates changed one by one keep their change. New days never fall in a period that has a
 * decided date or before it, and dates left unpaid before it stay where they were.
 */
export function updateRule(r: Rule, x: RuleInput) {
  const old = r.repeat,
    next: Omit<ReturnType<typeof fields>, "repeat"> & { repeat: Repeat } = fields(x),
    rp = sameWeeks(old, next.repeat),
    kept = rp.start === old.start ? old.since : undefined;
  if (sameDays(old, rp)) next.repeat = { ...rp, since: kept };
  else {
    const last = lastDecided(r);
    if (last) {
      for (const d of dates(old, old.start, last))
        if (d < today && !r.occ[d]?.status)
          r.occ[d] = { ...r.occ[d], change: { date: d, ...r.occ[d]?.change } };
    }
    next.repeat = {
      ...rp,
      since: later(last ? shiftDays(periodEnd(last, old.unit), 1) : undefined, kept),
    };
  }
  Object.assign(r, next, { updated: today });
}

/**
 * Changes this and every following date, counted from the next date of the old schedule on or after
 * `date`: the rule ends before it, and a new rule with the new values covers its period and after,
 * linked to the old one. It keeps the start date unless the user changed it, so the day of the month and
 * the weeks stay. Decisions about later dates move with it.
 */
export function splitRule(r: Rule, date: string, x: RuleInput): Rule {
  const old = r.repeat,
    cut = nextDate(old, date) || date,
    rp = sameWeeks(old, x.repeat);
  let since = periodStart(cut, old.unit);
  const last = lastDecided(r);
  if (!sameDays(old, rp) && last >= since) since = shiftDays(periodEnd(last, old.unit), 1);
  if (since < old.start) since = old.start;
  /* the number of payments counts the whole series: the dates before the change as the old rule had them */
  const counted = (r: Repeat) =>
      dates({ ...r, since: undefined, count: undefined }, r.start, shiftDays(since, -1)).length,
    skipped = counted(rp),
    count = x.repeat.count && Math.max(skipped + 1, x.repeat.count - counted(old) + skipped);
  const next = addRule({ ...x, repeat: { ...rp, since, count } });
  next.prev = r.id;
  for (const d of Object.keys(r.occ))
    if (d >= since) {
      next.occ[d] = r.occ[d];
      delete r.occ[d];
    }
  /* no date of the old schedule lies between the start of the period and `cut` */
  r.repeat = { ...old, end: shiftDays(since > cut ? since : cut, -1) };
  r.updated = today;
  return next;
}

/** Changes one date only (amount, accounts, category, or the date itself). */
export function changeOne(r: Rule, date: string, change: Decision["change"]): string {
  const dec = r.occ[date] || {};
  if (dec.status) return N("Этот платёж уже обработан");
  if (change?.date && !/^\d{4}-\d\d-\d\d$/.test(change.date)) return N("Неверная дата");
  r.occ[date] = { ...dec, change: { ...dec.change, ...change } };
  r.updated = today;
  return "";
}

/** The rule's values with this date's own changes: what the confirm form starts from. */
export const expected = (o: Occurrence): Payment & { date: string } => ({ ...o.pay, date: o.when });

/** Paid, with the record still there or removed together with all the others. */
const stillPaid = (d?: Decision) =>
  d?.status === "completed" && (d.tx === "" || db.tx.some(x => x.id === d.tx));

/**
 * Pays an occurrence: makes the record with the record form's code and marks the date paid. Both
 * are saved together by `persist`; if that fails, both are taken back. A date already paid with
 * its record still there is refused, so confirming twice never makes two records.
 */
export function confirm(
  o: Occurrence,
  input: Payment & { date: string },
  persist: () => boolean
): { error: string; tx?: Tx } {
  const r = o.rule,
    before = r.occ[o.date];
  if (stillPaid(before)) return { error: N("Этот платёж уже оплачен") };
  if (before?.status === "skipped" || before?.status === "cancelled")
    return { error: N("Этот платёж уже обработан") };
  const rec: RecordInput = {
    type: r.type,
    date: input.date,
    acc: input.acc,
    amt: input.amount,
    to: input.to,
    toAmt: input.toAmount,
    cat: input.cat,
    note: input.note ?? r.note,
    tags: r.tags,
  };
  const problems = checkRecord(rec);
  if (!/^\d{4}-\d\d-\d\d$/.test(input.date)) problems.push(N("Неверная дата"));
  if (problems.length) return { error: problems[0] };
  /* the same id on every device: paying one date on the phone and on a computer gives one record */
  const own = "p" + r.id + "-" + o.date,
    x = makeRecord(rec, db.tx.some(t => t.id === own) ? undefined : own);
  db.tx.push(x);
  r.occ[o.date] = {
    status: "completed",
    tx: x.id,
    at: today,
    expected: { ...o.pay, cur: o.cur },
    ...(before?.change ? { change: before.change } : {}),
  };
  index();
  if (!persist()) {
    /* the app's own save has taken it back already */
    if (db.tx.includes(x)) db.tx.splice(db.tx.indexOf(x), 1);
    if (before) r.occ[o.date] = before;
    else delete r.occ[o.date];
    index();
    return { error: N("Не удалось сохранить данные") };
  }
  return { error: "", tx: x };
}

/* ===== Checking expected payments against the real records ===== */

/** Records that already stand for a payment of some rule. */
export function linkedRecords(): Set<string> {
  const out = new Set<string>();
  for (const r of rules()) for (const d of Object.values(r.occ)) if (d.tx) out.add(d.tx);
  return out;
}
const days = (a: string, b: string) =>
  Math.round(
    (Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)) -
      Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10))) /
      864e5
  );
/** How many days around its date a payment may really have been made. */
export function slack(r: Rule): number {
  const u = r.repeat.unit,
    n = r.repeat.every || 1;
  if (u === "day") return n > 6 ? 3 : 0;
  if (u === "week") return n > 1 ? 4 : 2;
  return 7;
}

/**
 * Records that look like this expected payment: same type, the same account (or, for income and
 * expenses, the same category from another account), the amount within 15 %, the date within the
 * rule's slack. Records linked to some payment, or rejected for this one, are left out. Best first.
 */
export function lookAlikes(
  o: Occurrence,
  used: Set<string> = linkedRecords(),
  pool: Tx[] = db.tx
): Tx[] {
  if (!["upcoming", "due", "overdue"].includes(o.status)) return [];
  const p = o.pay,
    no = new Set(o.rule.occ[o.date]?.notTx || []),
    span = slack(o.rule),
    /* dates compare as text: counting the days of every record for every payment took seconds */
    lo = shiftDays(o.when, -span),
    hi = shiftDays(o.when, span),
    sameCat = (x: Tx) =>
      !!p.cat &&
      !!x.cat &&
      (x.cat === p.cat || root(x.cat) === p.cat || root(x.cat) === root(p.cat));
  const scored: [Tx, number][] = [];
  for (const x of pool) {
    if (x.date < lo || x.date > hi || x.type !== o.type || used.has(x.id) || no.has(x.id)) continue;
    const d = Math.abs(days(x.date, o.when));
    if (Math.abs(x.amt - p.amount) > Math.max(100, Math.round(p.amount * 0.15))) continue;
    let score = d + (Math.abs(x.amt - p.amount) / Math.max(p.amount, 1)) * 10;
    if (o.type === TRF) {
      if (x.acc !== p.acc || x.to !== p.to) continue;
    } else if (x.acc !== p.acc) {
      if (!sameCat(x) || !p.cat) continue;
      score += 3;
    } else if (p.cat && x.cat && !sameCat(x)) continue;
    scored.push([x, score]);
  }
  return scored.sort((a, b) => a[1] - b[1]).map(([x]) => x);
}

/**
 * Pairs of an open expected payment (from four months back to a week ahead) and the record that most
 * looks like it; a record is offered for one payment only, the closest pairs first.
 */
export function matchSuggestions(): { o: Occurrence; x: Tx }[] {
  const used = linkedRecords(),
    pairs: { o: Occurrence; x: Tx; k: number }[] = [],
    from = shiftDays(today, -120),
    to = shiftDays(today, 7),
    /* the records that can be near enough to any of these payments, picked once (slack ≤ 7) */
    lo = shiftDays(from, -7),
    hi = shiftDays(to, 7),
    pool = db.tx.filter(x => x.date >= lo && x.date <= hi);
  for (const o of occurrences(from, to)) {
    lookAlikes(o, used, pool).forEach((x, k) => pairs.push({ o, x, k }));
  }
  pairs.sort(
    (a, b) => a.k - b.k || Math.abs(days(a.x.date, a.o.when)) - Math.abs(days(b.x.date, b.o.when))
  );
  const takenTx = new Set<string>(),
    takenO = new Set<string>(),
    out: { o: Occurrence; x: Tx }[] = [];
  for (const p of pairs) {
    if (takenTx.has(p.x.id) || takenO.has(p.o.key)) continue;
    takenTx.add(p.x.id);
    takenO.add(p.o.key);
    out.push({ o: p.o, x: p.x });
  }
  return out.sort((a, b) => a.o.when.localeCompare(b.o.when));
}

/** Marks an expected payment paid by a record that already exists: nothing new is recorded. */
export function link(o: Occurrence, x: Tx): string {
  const before = o.rule.occ[o.date];
  if (stillPaid(before)) return N("Этот платёж уже оплачен");
  if (linkedRecords().has(x.id)) return N("Эта запись уже отмечена как другой платёж");
  o.rule.occ[o.date] = {
    status: "completed",
    tx: x.id,
    at: today,
    expected: { ...o.pay, cur: o.cur },
    ...(before?.change ? { change: before.change } : {}),
  };
  return "";
}

/** The record is not this payment: it is not offered for it again. */
export function notThis(o: Occurrence, x: Tx) {
  const d = (o.rule.occ[o.date] ||= {});
  d.notTx = [...new Set([...(d.notTx || []), x.id])];
}

/** Skips or cancels a date: no record is made. */
export function decide(o: Occurrence, status: "skipped" | "cancelled"): string {
  const dec = o.rule.occ[o.date] || {};
  if (dec.status === "completed" && o.tx) return N("Этот платёж уже оплачен");
  o.rule.occ[o.date] = {
    ...dec,
    status,
    tx: undefined,
    at: today,
    expected: { ...o.pay, cur: o.cur },
  };
  return "";
}

/**
 * Takes a decision back: the date is expected again. Refused while the record of a paid date
 * exists: delete or keep the record first, the history must not lose it silently.
 */
export function reopen(o: Occurrence): string {
  const dec = o.rule.occ[o.date];
  if (!dec?.status) return "";
  if (dec.status === "completed" && o.tx) return N("Сначала удалите запись этого платежа");
  const { change } = dec;
  if (change) o.rule.occ[o.date] = { change };
  else delete o.rule.occ[o.date];
  return "";
}

export function pause(r: Rule) {
  if (r.status !== "active") return;
  r.status = "paused";
  r.pauses.push({ from: today });
  r.updated = today;
}
export function resume(r: Rule) {
  if (r.status !== "paused") return;
  r.status = "active";
  closePause(r);
  r.updated = today;
}
/** No payments after today. */
export function stop(r: Rule) {
  r.repeat = { ...r.repeat, end: today < r.repeat.start ? r.repeat.start : today };
  r.updated = today;
}
export function archive(r: Rule, on: boolean) {
  r.status = on ? "archived" : "active";
  if (!on) closePause(r);
  r.updated = today;
}
/** Deletes the rule only: records made from it stay. */
export function deleteRule(r: Rule) {
  db.recurring = rules().filter(x => x !== r);
}

/** "Every month on the 5th, from 5 January 2027 …" in the app's language. */
export function describe(rp: Repeat): string {
  const wd = [
      T("понедельник"),
      T("вторник"),
      T("среду"),
      T("четверг"),
      T("пятницу"),
      T("субботу"),
      T("воскресенье"),
    ],
    nth = {
      1: T("первый"),
      2: T("второй"),
      3: T("третий"),
      4: T("четвёртый"),
      "-1": T("последний"),
    },
    ru = (d: string) => d.split("-").reverse().join(".");
  let s: string;
  if (rp.unit === "day")
    s = rp.every === 1 ? T("Каждый день") : T("Каждые {n} дн.", { n: rp.every });
  else if (rp.unit === "week") {
    const day = wd[rp.weekday ?? (new Date(rp.start + "T00:00:00Z").getUTCDay() + 6) % 7];
    s =
      rp.every === 1
        ? T("Каждую неделю, в {day}", { day })
        : T("Каждые {n} нед., в {day}", { n: rp.every, day });
  } else {
    const d = rp.day || { kind: "date" as const },
      on =
        d.kind === "last"
          ? T("в последний день")
          : d.kind === "weekday"
            ? T("в {nth} день недели «{day}»", { nth: nth[d.nth], day: wd[d.weekday] })
            : T("{n}-го числа", { n: d.kind === "day" ? d.day : +rp.start.slice(8, 10) });
    if (rp.unit === "year")
      s =
        (rp.every === 1 ? T("Каждый год") : T("Каждые {n} г.", { n: rp.every })) +
        ", " +
        (d.kind === "date"
          ? rp.start.slice(8, 10) + "." + rp.start.slice(5, 7)
          : T("месяц {m}", { m: rp.start.slice(5, 7) }) + ", " + on);
    else
      s = (rp.every === 1 ? T("Каждый месяц") : T("Каждые {n} мес.", { n: rp.every })) + " " + on;
  }
  s += ", " + T("с {date}", { date: ru(later(rp.since, rp.start)) });
  if (rp.end) s += ", " + T("до {date}", { date: ru(rp.end) });
  if (rp.count) s += ", " + T("всего {n} раз", { n: rp.count });
  return s;
}

/* ---------- forecast ---------- */

/** Balance changes of an expected payment, by account. */
export function flows(o: Occurrence): [string, number][] {
  const p = o.pay;
  if (o.type === INC) return [[p.acc, p.amount]];
  if (o.type === EXP) return [[p.acc, -p.amount]];
  return [
    [p.acc, -p.amount],
    [p.to, p.toAmount ?? p.amount],
  ];
}

export interface Forecast {
  days: string[];
  /** account → what is on it today, before anything expected or overdue */
  now: Record<string, number>;
  /** account → expected balance at the end of each day */
  balance: Record<string, number[]>;
  /** account → first day it would go below zero, or over its limit */
  negative: Record<string, string>;
}

/* ===== Loan payments, and the recurring payments that stand for them ===== */

export interface LoanDue extends LoanRow {
  /** the recurring payment that is this same payment: it is counted there */
  by?: Occurrence;
}
const OPEN_OR_PAID: OccStatus[] = ["upcoming", "due", "overdue", "completed"];

/**
 * Whether a rule stands for this loan payment: linked to the loan, or a transfer to its account (of
 * about the same sum, when several loans are paid into it).
 */
function standsFor(r: Rule, row: LoanRow, shared: boolean): boolean {
  if (r.loan === row.loan.id) return true;
  if (r.loan || r.type !== TRF || !row.loan.acc || r.to !== row.loan.acc) return false;
  return !shared || Math.abs((r.toAmount ?? r.amount) - row.sum) <= row.sum * 0.15;
}

/** Loan payments in [from, to], each with the occurrence of a rule that already counts it. */
export function loanDues(from: string, to: string): LoanDue[] {
  const rows = loanRows(from, to);
  if (!rows.length) return [];
  const near = occurrences(shiftDays(from, -15), shiftDays(to, 15)).filter(o =>
      OPEN_OR_PAID.includes(o.status)
    ),
    used = new Set<string>(),
    open = openLoans();
  return rows.map(row => {
    const shared = open.filter(l => l.acc === row.loan.acc).length > 1,
      by = near
        .filter(
          o =>
            !used.has(o.key) &&
            Math.abs(days(o.when, row.date)) <= 15 &&
            standsFor(o.rule, row, shared)
        )
        .sort((a, b) => Math.abs(days(a.when, row.date)) - Math.abs(days(b.when, row.date)))[0];
    if (by) used.add(by.key);
    return { ...row, by };
  });
}
/** Occurrences that are not to be expected: the loan payment they stand for is in the records. */
export const settledByLoan = (dues: LoanDue[]): Set<string> =>
  new Set(dues.filter(d => d.state === "paid" && d.by).map(d => d.by!.key));
/** Not paid and counted nowhere else; a past one only when the records say it is owed. */
const unpaidLoans = (dues: LoanDue[]) =>
  dues.filter(
    d => !d.by && d.state !== "paid" && (d.date >= today || d.state !== "due") && d.sum > 0
  );

/** The account a loan is paid from: that of the last payment, else the usual one in its currency. */
function paysFrom(l: Loan, book: LoanBook): string {
  const usable = (id?: string) => !!id && !!A[id] && !A[id].gone && id !== l.acc,
    last = [...(book.by.get(l.id) || [])].sort((a, b) => b.tx.date.localeCompare(a.tx.date))[0];
  if (usable(last?.tx.acc)) return last.tx.acc;
  return (
    [db.lastAcc, ...db.accounts.filter(a => !a.excluded).map(a => a.id)].find(
      id => usable(id) && A[id].cur === l.cur
    ) || ""
  );
}
/** What a loan payment does to the accounts: the money leaves, the principal lowers the debt. */
function loanFlow(d: LoanDue, book: LoanBook): [string, number][] {
  const l = d.loan,
    from = paysFrom(l, book),
    out: [string, number][] = [];
  if (from) out.push([from, -exchange(d.sum, l.cur, A[from].cur)]);
  if (l.acc && A[l.acc] && A[l.acc].cur === l.cur) out.push([l.acc, d.principal]);
  return out;
}

/**
 * Expected balances from today to `to`: today's actual balances (records up to today), then, day
 * by day, records already entered for later dates and the expected payments. Overdue payments not
 * paid yet are counted today. Nothing is changed or saved.
 */
export function forecast(to: string): Forecast {
  const start: Record<string, number> = {},
    by: Record<string, [string, number][]> = {};
  const add = (d: string, l: [string, number][]) => (by[d] = (by[d] || []).concat(l));
  for (const x of db.tx) {
    if (x.date <= today) for (const [a, v] of moves(x)) start[a] = (start[a] || 0) + v;
    else if (x.date <= to) add(x.date, moves(x) as [string, number][]);
  }
  const loans = loanDues("1900-01-01", to),
    settled = settledByLoan(loans),
    book = loanBook();
  for (const d of unpaidLoans(loans)) add(d.date < today ? today : d.date, loanFlow(d, book));
  for (const o of [...overdue(), ...occurrences(today, to)])
    if (!settled.has(o.key) && ["overdue", "due", "upcoming"].includes(o.status))
      add(o.when < today ? today : o.when, flows(o));
  /* instalments, grace periods, deposits and debts, where the accounts are known */
  for (const x of dues(to)) if (x.flow.length) add(x.date < today ? today : x.date, x.flow);
  const days: string[] = [],
    balance: Record<string, number[]> = {},
    negative: Record<string, string> = {},
    now = { ...start },
    accs = db.accounts.filter(a => !a.gone).map(a => a.id);
  /* an account with a limit runs out when the limit does */
  const room = (a: string, v?: number) => credit(A[a], v)?.left ?? (v || 0);
  for (let d = today; d <= to; d = shiftDays(d, 1)) {
    for (const [a, v] of by[d] || []) now[a] = (now[a] || 0) + v;
    days.push(d);
    for (const a of accs) {
      (balance[a] ||= []).push(now[a] || 0);
      if (room(a, now[a]) < 0 && room(a, start[a]) >= 0 && !negative[a]) negative[a] = d;
    }
  }
  return { days, now: start, balance, negative };
}

/**
 * What today's balances of these accounts do not include yet, in BYN: records dated later, and
 * payments that are overdue.
 */
export function pending(accounts: Account[]): { later: number; overdue: number } {
  const ids = new Set(accounts.map(a => a.id)),
    loans = loanDues("1900-01-01", shiftDays(today, -1)),
    settled = settledByLoan(loans),
    book = loanBook(),
    sum = (flow: [string, number][]) =>
      flow.reduce((s, [a, v]) => s + (ids.has(a) ? toByn(v, a) : 0), 0);
  return {
    later: db.tx.reduce(
      (s, x) => s + (x.date > today ? sum(moves(x) as [string, number][]) : 0),
      0
    ),
    overdue: [
      ...overdue()
        .filter(o => !settled.has(o.key))
        .map(flows),
      ...unpaidLoans(loans).map(d => loanFlow(d, book)),
      ...dues(shiftDays(today, -1))
        .filter(x => x.date < today)
        .map(x => x.flow),
    ].reduce((s, f) => s + sum(f), 0),
  };
}
/** The same as a line to show under a balance; "" when there is nothing to tell. */
export function pendingNote(accounts: Account[], laterCounted = false): string {
  const p = pending(accounts),
    signed = (v: number) => (v > 0 ? "+" : "") + money(Math.round(v));
  return [
    !Math.round(p.later)
      ? ""
      : laterCounted
        ? T("С учётом записей на будущие даты: {sum}", { sum: signed(p.later) })
        : T("Записи на будущие даты: {sum}", { sum: signed(p.later) }),
    Math.round(p.overdue) ? T("Просроченные платежи: {sum}", { sum: signed(p.overdue) }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Totals of expected payments by kind and currency. */
export function expectedTotals(list: Occurrence[]) {
  const sum: Record<"income" | "expense" | "transfer", Record<string, number>> = {
    income: {},
    expense: {},
    transfer: {},
  };
  for (const o of list) {
    const k = o.type === INC ? "income" : o.type === EXP ? "expense" : "transfer";
    sum[k][o.cur] = (sum[k][o.cur] || 0) + o.pay.amount;
  }
  return sum;
}

/* ---------- reminders ---------- */

export interface Reminder {
  id: string;
  /** the day and hour to show it */
  at: string;
  time: string;
  title: string;
  /** with the sum, unless amounts are hidden */
  text: string;
  /** what a locked screen may show: never the sum */
  public: string;
  /** the name of Android's notification channel */
  channel: string;
}
export const REMIND_AT = "09:00";

/**
 * Reminders of the next 60 days for the Android shell: one per expected payment and number of
 * days before, and one more the day after a payment that was not made, with an id that never
 * repeats for the same payment.
 */
export function reminders(): Reminder[] {
  const out: Reminder[] = [],
    time = db.remindAt || REMIND_AT,
    yesterday = shiftDays(today, -1);
  const add = (id: string, at: string, title: string, when: string, sum: string) => {
    if (at < today) return;
    out.push({
      id,
      at,
      time,
      title,
      text: db.hide ? when : when + " · " + sum,
      public: when,
      channel: T("Платежи"),
    });
  };
  const before = (d: number) => (d === 0 ? T("Сегодня") : T("Через {n} дн.", { n: d })),
    missed = (id: string, date: string, title: string, sum: string) =>
      add(id + "|late", shiftDays(date, 1), title, T("Платёж просрочен"), sum);
  const loans = loanDues(yesterday, shiftDays(today, 60)),
    settled = settledByLoan(loans);
  for (const o of occurrences(yesterday, shiftDays(today, 60)))
    if (
      o.rule.status === "active" &&
      o.rule.remind.length &&
      !settled.has(o.key) &&
      ["upcoming", "due", "overdue"].includes(o.status)
    ) {
      const sum = moneyText(o.pay.amount, o.cur);
      for (const d of o.rule.remind)
        add(o.key + "|" + d, shiftDays(o.when, -d), o.rule.name, before(d), sum);
      if (o.type !== INC) missed(o.key, o.when, o.rule.name, sum);
    }
  for (const d of loans) {
    const days = d.loan.remind ?? 1;
    if (d.by || d.state === "paid" || d.sum <= 0 || days < 0) continue;
    const id = "loan|" + d.loan.id + "|" + d.date,
      sum = moneyText(d.sum, d.loan.cur);
    add(id + "|" + days, shiftDays(d.date, -days), d.loan.name, before(days), sum);
    missed(id, d.date, d.loan.name, sum);
  }
  for (const x of dues(shiftDays(today, 60))) {
    if (x.remind === undefined) continue;
    const sum = (x.income ? "+" : "") + moneyText(x.sum, x.cur);
    add(x.id + "|" + x.remind, shiftDays(x.date, -x.remind), x.name, before(x.remind), sum);
    if (!x.income) missed(x.id, x.date, x.name, sum);
  }
  return out;
}
