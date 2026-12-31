/*
 * A backup is checked before it replaces anything. Settings of looks that are of the wrong kind are
 * dropped (the default applies); anything wrong with records or money refuses the whole file.
 */
import { T } from "../i18n";

const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = v => typeof v === "string";
const isNum = v => typeof v === "number" && Math.abs(v) <= 1e15;
const isDay = v => {
  if (!isStr(v) || !/^\d{4}-\d\d-\d\d$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();
};
const none = v => v === undefined || v === null;
const opt = (v, is: (v) => boolean) => none(v) || is(v);
const listOf = (v, is: (v) => boolean) => Array.isArray(v) && v.every(is);
const mapOf = (v, is: (v) => boolean) => isObj(v) && Object.values(v).every(is);

/* how every setting of looks and habits has to look */
const LOOKS: Record<string, (v) => boolean> = {
  favs: v => listOf(v, isStr),
  nav: v => listOf(v, isStr),
  calAccs: v => listOf(v, isStr),
  capAccs: v => listOf(v, isStr),
  custom: v => listOf(v, g => isObj(g) && isStr(g.id)),
  ui: isObj,
  styles: v => mapOf(v, isObj),
  layout: v => mapOf(v, l => listOf(l, isObj)),
  widgets: v => mapOf(v, isObj),
  swipe: isObj,
  scales: isObj,
  rateBy: isObj,
  pc: isObj,
  rc: isObj,
  hue: isNum,
  startDay: isNum,
  homeFirst: isStr,
  style: isStr,
  catSort: isStr,
  dayWin: isStr,
  rtab: isStr,
  capView: isStr,
  capMonth: isStr,
  accTap: isStr,
  clock: isStr,
  remindAt: v => isStr(v) && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  calDay: isStr,
  lang: isStr,
  lastAcc: isStr,
  model: isStr,
};

/** Makes the copy usable where nothing of value is at stake. Changes `d`. */
export function tidyLooks(d) {
  if (!isObj(d)) return;
  for (const k in LOOKS) if (k in d && !LOOKS[k](d[k])) delete d[k];
  if (d.cur !== undefined && !isObj(d.cur)) delete d.cur;
  /* a broken currency is set up anew by ensureCurrencies */
  for (const c in d.cur || {}) {
    const x = d.cur[c];
    if (!isObj(x) || !isStr(x.sym) || !isStr(x.name) || !(x.dec >= 0 && x.dec <= 8))
      delete d.cur[c];
  }
  /* what every start of the app expects to be there */
  d.favs ??= ["donut", "flow", "balance"];
  d.custom ??= [];
  d.budgets ??= {};
  d.rates ??= {};
}

/* fields of goals, loans, debts, recurring payments and account plans, at any depth */
const NUMBERS = [
  "amount",
  "toAmount",
  "sum",
  "balance",
  "principal",
  "target",
  "rateBp",
  "fee",
  "initialFee",
  "early",
  "qty",
  "cost",
  "price",
  "limit",
  "every",
  "term",
];
const STRINGS = ["id", "cur", "name", "note", "acc", "from", "to", "cat", "tx"];
const DAYS = ["date", "start", "first", "end", "since"];
const LISTS = ["moves", "recon", "scenarios", "rates", "regular", "once", "pauses", "back"];
const OBJECTS = ["occ", "marks", "repeat", "paid", "got", "change", "expected"];
/** The path to the first field of the wrong kind, "" when all are right. */
function wrong(v, path: string): string {
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const bad = isObj(v[i]) || isStr(v[i]) || isNum(v[i]) || Array.isArray(v[i]);
      const found = bad ? wrong(v[i], path + "." + i) : path + "." + i;
      if (found) return found;
    }
    return "";
  }
  if (!isObj(v)) return "";
  for (const [k, x] of Object.entries(v)) {
    const at = path + "." + k;
    if (none(x)) continue;
    if (NUMBERS.includes(k) && !isNum(x)) return at;
    if (STRINGS.includes(k) && !isStr(x)) return at;
    if (k === "sums" && !mapOf(x, isNum)) return at;
    if (DAYS.includes(k) && x !== "" && !isDay(x)) return at;
    if (LISTS.includes(k) && !Array.isArray(x)) return at;
    if (OBJECTS.includes(k) && !isObj(x)) return at;
    const found = wrong(x, at);
    if (found) return found;
  }
  return "";
}

/* settings that hold money: each a list of objects with these fields required */
const PLANS: Record<string, Record<string, (v) => boolean>> = {
  goals: { name: isStr },
  loans: { name: isStr, principal: isNum, rateBp: isNum },
  owes: { who: isStr, sum: isNum, date: isDay },
  recurring: { name: isStr, type: v => [0, 1, 2].includes(v), amount: isNum, acc: isStr },
};

/**
 * Checks a Talers backup: every id there once, every field of the right kind. `links` also demands
 * that records point at accounts of the file (a Money Manager file may name deleted ones).
 */
export function checkData(d, links = false): string[] {
  const out: string[] = [];
  if (!isObj(d) || d.v !== 2 || !["tx", "accounts", "cats"].every(k => Array.isArray(d[k])))
    return ["not a backup"];
  if (!d.accounts.length) out.push("no accounts");
  for (const k of ["tx", "accounts", "cats"]) {
    const seen = new Set<string>();
    for (const x of d[k]) {
      if (!x || !isStr(x.id) || !x.id || seen.has(x.id)) out.push(k + ": id missing or repeated");
      else seen.add(x.id);
    }
  }
  if (out.length) return [...new Set(out)];
  const accounts = new Set(d.accounts.map(a => a.id));
  for (const a of d.accounts)
    if (
      !isStr(a.name) ||
      !isStr(a.group) ||
      !isStr(a.cur) ||
      !a.cur ||
      !["parts", "hold", "gains"].every(k => opt(a[k], Array.isArray)) ||
      !["grace", "deposit"].every(k => opt(a[k], isObj)) ||
      wrong(a, "")
    )
      out.push(T("счёт") + " " + a.id);
  for (const c of d.cats)
    if (!isStr(c.name) || ![0, 1].includes(c.type) || !opt(c.parent, isStr) || !opt(c.icon, isStr))
      out.push(T("категория") + " " + c.id);
  for (const x of d.tx) {
    const ok =
      isDay(x.date) &&
      [0, 1, 2, 3].includes(x.type) &&
      isNum(x.amt) &&
      isNum(x.byn) &&
      opt(x.toAmt, isNum) &&
      opt(x.t, isNum) &&
      isStr(x.acc) &&
      opt(x.to, isStr) &&
      ["cat", "note", "desc", "pay"].every(k => opt(x[k], isStr)) &&
      ["tags", "photos"].every(k => opt(x[k], v => listOf(v, isStr))) &&
      (!links || (accounts.has(x.acc) && (x.type !== 2 || accounts.has(x.to))));
    if (!ok) out.push(T("запись") + " " + (isDay(x.date) ? x.date + " " : "") + x.id);
    if (out.length > 5) break;
  }
  if (!opt(d.rates, v => mapOf(v, r => none(r) || (isNum(r) && r >= 0)))) out.push("rates");
  if (!opt(d.budgets, v => mapOf(v, n => none(n) || isNum(n)))) out.push("budgets");
  if (!opt(d.tags, v => listOf(v, t => isObj(t) && isStr(t.id) && isStr(t.name)))) out.push("tags");
  if (!opt(d.bm, v => mapOf(v, m => mapOf(m, isNum)))) out.push("bm");
  if (!opt(d.bfrom, v => mapOf(v, l => listOf(l, Array.isArray)))) out.push("bfrom");
  if (!opt(d.buy, v => mapOf(v, l => listOf(l, isObj)))) out.push("buy");
  for (const [k, required] of Object.entries(PLANS)) {
    if (none(d[k])) continue;
    if (!listOf(d[k], isObj)) {
      out.push(k);
      continue;
    }
    d[k].forEach((x, i) => {
      const field = Object.keys(required).find(f => !required[f](x[f]));
      const at = field ? k + "." + i + "." + field : wrong(x, k + "." + i);
      if (at) out.push(at);
    });
  }
  return [...new Set(out)].slice(0, 6);
}
