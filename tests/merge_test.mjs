// Three-way merging of the phone's and the computer's changes (web/core/merge.ts): node tests/merge_test.mjs
import assert from "node:assert/strict";
import * as m from "../web/core/merge.ts";

let n = 0;
const eq = (a, b, what) => (assert.deepEqual(a, b, what), n++);

// settings: different keys combine, the same one differently is a clash and keeps theirs
let r = m.merge3({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 3 });
eq(r, { value: { a: 2, b: 3 }, clashes: [] });
r = m.merge3({ a: 1 }, { a: 2 }, { a: 3 });
eq(r.value, { a: 3 });
eq(r.clashes, [{ path: ["a"], base: 1, mine: 2, theirs: 3 }]);
eq(m.merge3({ a: 1 }, { a: 2 }, { a: 2 }).clashes, []);
eq(
  m.merge3({ a: 1, b: 1 }, { b: 1 }, { a: 1, b: 2 }).value,
  { b: 2 },
  "a key removed here stays removed"
);
eq(m.merge3({ a: 1 }, {}, { a: 2 }).clashes.length, 1, "removed here, changed there");
eq(m.merge3(undefined, { x: 1 }, undefined).value, { x: 1 }, "new here");
eq(m.merge3([1, 2], [1, 3], [1, 4]).clashes.length, 1, "other lists are one value");

// lists by id: accounts, categories, loans
const A = (id, name, cur = "BYN") => ({ id, name, cur });
const base = [A("1", "Cash"), A("2", "Card")];
r = m.merge3(
  base,
  [A("1", "Cash"), A("2", "Visa")],
  [A("1", "Wallet"), A("2", "Card"), A("3", "New")]
);
eq(r, { value: [A("1", "Wallet"), A("2", "Visa"), A("3", "New")], clashes: [] });
r = m.merge3(base, [A("1", "Cash"), A("2", "Visa")], [A("1", "Cash"), A("2", "Card", "USD")]);
eq(r.value[1], A("2", "Visa", "USD"), "different properties of one account");
r = m.merge3(base, [A("1", "Cash"), A("2", "Visa")], [A("1", "Cash"), A("2", "Bank")]);
eq(r.clashes, [{ path: ["2", "name"], base: "Card", mine: "Visa", theirs: "Bank" }]);
eq(
  m.merge3(base, [A("2", "Card"), A("1", "Cash")], [...base, A("3", "N")]).value.map(x => x.id),
  ["2", "1", "3"],
  "order changed here"
);
eq(
  m.merge3(base, [...base, A("4", "M")], [A("2", "Card"), A("1", "Cash")]).value.map(x => x.id),
  ["2", "1", "4"],
  "order changed there"
);
eq(
  m.merge3(base, [A("1", "Cash")], [A("1", "Cash"), A("2", "Card")]).value.map(x => x.id),
  ["1"],
  "deleted here"
);
r = m.merge3(base, [A("1", "Cash")], [A("1", "Cash"), A("2", "Visa")]);
eq(
  [r.clashes.length, r.clashes[0].mine, r.clashes[0].path],
  [1, undefined, ["2"]],
  "deleted here, changed there"
);
// names (tags of a record, chosen charts)
eq(m.merge3(["a", "b"], ["a", "c"], ["a", "b", "d"]), { value: ["a", "d", "c"], clashes: [] });

// records
const T = {
  id: "t",
  date: "2026-12-01",
  t: 1,
  type: 1,
  acc: "1",
  cat: "f",
  amt: 100,
  byn: 100,
  note: "",
};
const rec = (b, x, y) => m.mergeRecord(b, x, y);
eq(rec(T, { ...T, note: "x" }, { ...T, amt: 200, byn: 200 }), {
  value: { ...T, note: "x", amt: 200, byn: 200 },
  clash: false,
});
eq(
  rec(T, { ...T, acc: "2" }, { ...T, amt: 200, byn: 200 }).clash,
  true,
  "account and amount belong together"
);
eq(rec(T, { ...T, note: "x" }, { ...T, note: "y" }), { value: { ...T, note: "y" }, clash: true });
eq(
  rec(T, { ...T, cat: "g" }, { ...T, type: 0, cat: "s" }).clash,
  true,
  "a category fits its type only"
);
eq(
  rec(T, undefined, { ...T, note: "y" }),
  { value: { ...T, note: "y" }, clash: true },
  "deleted here, changed there"
);
eq(
  rec(T, { ...T, note: "x" }, undefined),
  { value: undefined, clash: true },
  "changed here, deleted there"
);
eq(rec(T, T, undefined), { value: undefined, clash: false }, "deleted there");
eq(rec(T, undefined, T), { value: undefined, clash: false }, "deleted here");
eq(
  rec(undefined, { ...T, t: 5 }, { ...T, t: 9 }).clash,
  false,
  "one payment confirmed on both devices"
);
eq(rec(undefined, { ...T, amt: 5 }, T).clash, true);
eq(rec(T, { ...T, tags: ["a"] }, { ...T, tags: ["b"] }).value.tags, ["b", "a"]);

// graft keeps the objects others hold; putAt walks lists by id
const list = [
    { id: "1", v: 1, in: { k: 1 } },
    { id: "2", v: 2 },
  ],
  one = list[0];
const g = m.graft(list, [
  { id: "3", v: 3 },
  { id: "1", in: { k: 2 } },
]);
eq(g === list && g[1] === one && one.v === undefined && one.in.k === 2 && g.length === 2, true);
const root = { accs: [{ id: "a", name: "x" }] };
m.putAt(root, ["accs", "a", "name"], "y");
m.putAt(root, ["accs", "b"], { id: "b" });
m.putAt(root, ["limits", "2026-01", "food"], 5);
eq(root, { accs: [{ id: "a", name: "y" }, { id: "b" }], limits: { "2026-01": { food: 5 } } });
m.putAt(root, ["accs", "a"], undefined);
eq(root.accs, [{ id: "b" }]);
/* a transfer's sums mean something only together, also the sum received and the worth in BYN */
const sent = { id: "t", date: "2026-12-01", t: 1, type: 2, acc: "a", to: "b", amt: 100, toAmt: 30, byn: 100 };
eq(m.mergeRecord(sent, { ...sent, amt: 200, byn: 200 }, { ...sent, toAmt: 35 }).clash, true, "toAmt");
eq(m.mergeRecord(sent, { ...sent, amt: 200, toAmt: 60 }, { ...sent, byn: 105 }).clash, true, "byn");

console.log("merging: ok (" + n + " checks)");
