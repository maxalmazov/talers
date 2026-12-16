"use strict";
/**
 * Data model. Everything the app knows lives in the global `db` object (persisted by data/storage.js):
 *
 * @typedef {object} Tx a record
 * @property {string} id
 * @property {string} date  ISO day, YYYY-MM-DD
 * @property {number} t     order within the day
 * @property {number} type  INC, EXP, TRF (transfer) or ADJ (balance correction)
 * @property {string} acc   account id
 * @property {string} [to]  receiving account id, transfers only
 * @property {string} cat   category id
 * @property {number} amt   amount in the account currency, minor units
 * @property {number} byn   the same amount in Belarusian rubles, minor units
 * @property {string} [note]
 *
 * @typedef {object} Account
 * @property {string} id
 * @property {string} name
 * @property {string} group  account type, see TYPE_INFO
 * @property {string} cur    ISO currency code
 * @property {boolean} [gone]      deleted
 * @property {boolean} [excluded]  not counted in totals
 *
 * @typedef {object} Category
 * @property {string} id
 * @property {string} name
 * @property {number} type    INC or EXP
 * @property {string} [parent] id of the parent category (one level only)
 * @property {boolean} [gone]
 *
 * @typedef {object} Db
 * @property {Tx[]} tx
 * @property {Account[]} accounts
 * @property {Category[]} cats
 * (any other key is a setting)
 */
/** @type {Db} */
let db;
/* Lookups */
let A, C;
function index() {
  if (typeof splitParents === "function" && db.tx) splitParents();
  A = Object.fromEntries(db.accounts.map(a => [a.id, a]));
  C = Object.fromEntries(db.cats.map(c => [c.id, c]));
  db.tx.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.t - b.t));
}
const root = id => {
  const c = C[id];
  return c && c.parent && C[c.parent] ? c.parent : id;
};
const cname = id => (C[id] ? catName(C[id]) : T("Без категории"));
const full = id => {
  const r = root(id);
  return r === id ? cname(id) : cname(r) + " / " + cname(id);
};
const aname = id => {
  const a = A[id];
  if (!a) return "?";
  return db.accounts.filter(x => x.name === a.name).length > 1
    ? a.name + " (" + a.group + ")"
    : a.name;
};
/* the eye: amounts are masked everywhere but where they are typed or set up */
const amountsHidden = () => !!(db && db.hide) && !["add", "settings", "chat"].includes(S.tab);
const num = (k, d) => {
  if (amountsHidden()) return "•••";
  if (typeof d !== "number") d = digits("BYN");
  const f = 10 ** d,
    v = Math.round((Math.abs(k) * f) / 100);
  return (
    (k < 0 && v ? "−" : "") +
    String(Math.floor(v / f)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") +
    (d ? "," + String(v % f).padStart(d, "0") : "")
  );
};
const money = (k, c = "BYN") => num(k, digits(c)) + " " + sym(c);
/* Effect of a record on each account, in that account's currency */
function moves(x) {
  if (x.type === INC || x.type === ADJ) return [[x.acc, x.amt]];
  if (x.type === EXP) return [[x.acc, -x.amt]];
  return [
    [x.acc, -x.amt],
    [x.to, x.toAmt],
  ];
}
function balances() {
  const b = {};
  for (const x of db.tx) for (const [a, v] of moves(x)) b[a] = (b[a] || 0) + v;
  return b;
}
const toByn = (v, a) => v * (db.rates[A[a].cur] || 1);
/* State */
const today = iso(new Date());
const S = {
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
function group(list, key) {
  const m = new Map();
  for (const x of list) {
    const k = key(x);
    m.set(k, (m.get(k) || 0) + x.byn);
  }
  return [...m].sort((a, b) => b[1] - a[1]);
}
/* ===== Categories: cleanup and manager ===== */
const usage = () => {
  const m = {};
  db.tx.forEach(x => {
    if (x.cat) m[x.cat] = (m[x.cat] || 0) + 1;
  });
  return m;
};
/* ===== Grouped settings, one rates card, loan chart ===== */
const hasKids = id => db.cats.some(c => c.parent === id && !c.gone);
/* a category with subcategories holds no records of its own: they move to a subcategory of the same name */
function splitParents() {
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
