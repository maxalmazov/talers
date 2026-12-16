"use strict";
const startDay = () => (db && db.startDay) || 1;
const firstOf = (y, m) => new Date(y, m, Math.min(startDay(), new Date(y, m + 1, 0).getDate()));
/* "YYYY-MM" of the month a date belongs to: it is named after the month it starts in */
function pkey(date) {
  const d = parseD(date);
  let f = firstOf(d.getFullYear(), d.getMonth());
  if (d < f) f = firstOf(d.getFullYear(), d.getMonth() - 1);
  return f.getFullYear() + "-" + pad(f.getMonth() + 1);
}
function pbounds(key) {
  const [y, m] = key.split("-").map(Number),
    next = firstOf(y, m);
  next.setDate(next.getDate() - 1);
  return [iso(firstOf(y, m - 1)), iso(next)];
}
const ybounds = y => [pbounds(y + "-01")[0], pbounds(y + "-12")[1]];
const keyShift = (key, n) => {
  const [y, m] = key.split("-").map(Number),
    d = new Date(y, m - 1 + n, 1);
  return d.getFullYear() + "-" + pad(d.getMonth() + 1);
};
/** @param {Tx|{date: string}} x @param {string[]} r inclusive ISO day bounds */
const between = (x, r) => x.date >= r[0] && x.date <= r[1];
function range(anchor = S.anchor) {
  const d = parseD(anchor),
    y = d.getFullYear(),
    m = d.getMonth();
  if (S.mode === "week") {
    const a = new Date(y, m, d.getDate() - ((d.getDay() + 6) % 7)),
      b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
    return [iso(a), iso(b)];
  }
  if (S.mode === "month") return pbounds(pkey(anchor));
  if (S.mode === "year") return ybounds(pkey(anchor).slice(0, 4));
  if (S.mode === "custom") return S.from <= S.to ? [S.from, S.to] : [S.to, S.from];
  return db.tx.length ? [db.tx[0].date, db.tx[db.tx.length - 1].date] : [today, today];
}
function shiftAnchor(n) {
  if (S.mode === "week") {
    const d = parseD(S.anchor);
    d.setDate(d.getDate() + 7 * n);
    return iso(d);
  }
  if (S.mode === "month") return pbounds(keyShift(pkey(S.anchor), n))[0];
  if (S.mode === "year") return pbounds(+pkey(S.anchor).slice(0, 4) + n + "-01")[0];
  return S.anchor;
}
const accIds = a => (Array.isArray(a) ? a : a ? [a] : []);
const touches = (x, a) =>
  !a || (Array.isArray(a) ? a.some(i => x.acc === i || x.to === i) : x.acc === a || x.to === a);
const inPeriod = (r = range()) =>
  db.tx.filter(x => x.date >= r[0] && x.date <= r[1] && touches(x, S.acc));
const catMatch = x => !S.cat || x.cat === S.cat || root(x.cat) === S.cat;
const noteMatch = x => !S.nq || searchText(x).includes(S.nq.toLowerCase());
const sum = (a, t) => a.reduce((s, x) => (x.type === t ? s + x.byn : s), 0);
