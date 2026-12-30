import { N } from "../i18n";
import { ADJ, EXP, TRF, uid } from "./util";
import { A, bynRate, db, today } from "./model";

export const NO_RATE = N("Нет курса валюты: задайте его в «Настройки → Валюты»");

/** What a new record is made of; amounts in minor units of the account's currency. */
export interface RecordInput {
  type: number;
  date: string;
  acc: string;
  amt: number;
  /** transfers: the receiving account and what it receives */
  to?: string;
  toAmt?: number;
  cat?: string;
  note?: string;
  desc?: string;
  tags?: string[];
  photos?: string[];
  /** the loan payment it is a part of */
  pay?: string;
}

/**
 * What a record is worth in rubles today: by its account's rate, a transfer else by what arrived.
 * Undefined when neither has a rate.
 */
export function bynOf(f: RecordInput): number | undefined {
  const from = bynRate(A[f.acc]?.cur);
  if (from) return Math.round(f.amt * from);
  const to = f.type === TRF ? bynRate(A[f.to]?.cur) : 0;
  return to ? Math.round((f.toAmt ?? f.amt) * to) : undefined;
}

/**
 * A record as the app stores it: the ruble equivalent at today's rates, the time it was made for
 * ordering within a day, fields only where they apply. The record form and confirmed recurring
 * payments both make records here.
 */
export function makeRecord(f: RecordInput, id = uid(), t = Date.now()): Tx {
  const x: Tx = {
    id,
    type: f.type,
    date: f.date || today,
    t,
    acc: f.acc,
    amt: f.amt,
    byn: bynOf(f) ?? 0,
    note: (f.note || "").trim(),
  };
  if (f.desc?.trim()) x.desc = f.desc.trim();
  if (f.tags?.length) x.tags = [...f.tags].sort();
  if (f.photos?.length) x.photos = [...f.photos];
  if (f.pay && (f.type === TRF || f.type === EXP)) x.pay = f.pay;
  if (f.type === TRF) {
    x.to = f.to;
    /* one currency: what arrives is what was sent */
    x.toAmt = A[f.acc]?.cur === A[f.to!]?.cur ? f.amt : (f.toAmt ?? f.amt);
  } else if (f.type !== ADJ) x.cat = f.cat;
  return x;
}

/** What is wrong with a record to be made, as texts to translate; empty when it can be saved. */
export function checkRecord(f: RecordInput): string[] {
  const out: string[] = [];
  if (!(Number.isSafeInteger(f.amt) && f.amt > 0)) out.push(N("Введите сумму, например 12,50"));
  if (!A[f.acc] || A[f.acc].gone) out.push(N("Счёт не найден"));
  if (f.type === TRF) {
    if (!A[f.to] || A[f.to].gone) out.push(N("Счёт не найден"));
    else if (f.to === f.acc) out.push(N("Выберите два разных счёта"));
    if (!(Number.isSafeInteger(f.toAmt ?? f.amt) && (f.toAmt ?? f.amt) > 0))
      out.push(N("Введите сумму, например 12,50"));
  } else if (!f.cat) out.push(N("Выберите категорию"));
  if (!out.length && bynOf(f) === undefined) out.push(NO_RATE);
  return [...new Set(out)];
}

/**
 * Records in a foreign currency whose value in rubles equals the amount itself: they were counted one
 * to one while the currency had no rate. A currency whose rate really is 1 has none.
 */
export function oneToOne(): Tx[] {
  return db.tx.filter(x => {
    const cur = A[x.acc]?.cur;
    return !!cur && cur !== "BYN" && db.rates[cur] !== 1 && x.amt !== 0 && x.byn === x.amt;
  });
}
/** The value such a record gets at a rate; an exchange into rubles takes what arrived. */
export const recalculated = (x: Tx, rate: number): number =>
  x.type === TRF && A[x.to!]?.cur === "BYN" ? x.toAmt! : Math.round(x.amt * rate);

/** Transfers within one currency whose two sums differ: a changed payment used to save them so. */
export function oddTransfers(): Tx[] {
  return db.tx.filter(
    x =>
      x.type === TRF &&
      !!A[x.acc] &&
      !!A[x.to!] &&
      A[x.acc].cur === A[x.to!].cur &&
      x.toAmt !== undefined &&
      x.toAmt !== x.amt
  );
}
