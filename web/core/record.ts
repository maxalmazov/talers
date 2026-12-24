import { N } from "../i18n";
import { ADJ, EXP, TRF, uid } from "./util";
import { A, today, toByn } from "./model";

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
    byn: Math.round(toByn(f.amt, f.acc)),
    note: (f.note || "").trim(),
  };
  if (f.desc?.trim()) x.desc = f.desc.trim();
  if (f.tags?.length) x.tags = [...f.tags].sort();
  if (f.photos?.length) x.photos = [...f.photos];
  if (f.pay && (f.type === TRF || f.type === EXP)) x.pay = f.pay;
  if (f.type === TRF) {
    x.to = f.to;
    x.toAmt = f.toAmt ?? f.amt;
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
  return [...new Set(out)];
}
