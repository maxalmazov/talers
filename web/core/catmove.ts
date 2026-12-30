import { db } from "./model";
import { interestBook, loans } from "./loans";
import { rules } from "./recurring";

/*
 * Deleting a category: everything that names it moves to another one, not only the records.
 */

const depositCats = (ids: string[]) =>
  db.accounts.filter(a => a.deposit?.cat && ids.includes(a.deposit.cat));
const purchasesOf = (ids: string[]) =>
  Object.values((db.buy || {}) as Record<string, { cat: string }[]>)
    .flat()
    .filter(p => ids.includes(p.cat));
const hasBudget = (id: string) =>
  !!db.budgets?.[id] ||
  !!db.bfrom?.[id] ||
  Object.values(db.bm || {}).some(m => id in (m as object));

/** How many things name one of these categories; `budget` tells that a limit is set for one. */
export function categoryUses(ids: string[]) {
  const of = (cat?: string) => !!cat && ids.includes(cat);
  return {
    records: db.tx.filter(x => of(x.cat)).length,
    rules: rules().filter(
      r => of(r.cat) || Object.values(r.occ).some(d => of(d.change?.cat) || of(d.expected?.cat))
    ).length,
    loans: loans().filter(l => of(l.cat)).length,
    deposits: depositCats(ids).length,
    purchases: purchasesOf(ids).length,
    budget: ids.some(hasBudget),
  };
}

/* the limit of a category in a month, as budgets.ts reads it: a month's own, else the last change
   before it, else the base */
function limit(id: string, m: string): number {
  const own = db.bm?.[m]?.[id];
  if (own !== undefined) return own || 0;
  const from = (db.bfrom?.[id] || []).filter((x: [string, number]) => x[0] <= m).pop();
  return (from ? from[1] : db.budgets?.[id]) || 0;
}
/* the limits of `old` are added to those of `to`, month by month */
function addBudget(old: string, to: string) {
  if (!hasBudget(old)) return;
  const starts = [
      ...new Set(
        [old, to].flatMap(id => (db.bfrom?.[id] || []).map((x: [string, number]) => x[0]))
      ),
    ].sort() as string[],
    months = Object.keys(db.bm || {}).filter(m => old in db.bm[m] || to in db.bm[m]),
    from = starts.map(m => {
      const at = (id: string) =>
        (db.bfrom?.[id] || []).filter((x: [string, number]) => x[0] <= m).pop()?.[1] ??
        db.budgets?.[id] ??
        0;
      return [m, (at(old) || 0) + (at(to) || 0)];
    }),
    own = months.map(m => [m, limit(old, m) + limit(to, m)] as const),
    base = (db.budgets?.[old] || 0) + (db.budgets?.[to] || 0);
  if (base) (db.budgets ||= {})[to] = base;
  if (from.length) (db.bfrom ||= {})[to] = from;
  for (const [m, v] of own) db.bm[m][to] = v;
}

/** Moves every link from `ids` to `target`; without one there is nothing but limits to drop. */
export function moveCategory(ids: string[], target: string) {
  const of = (cat?: string) => !!cat && ids.includes(cat),
    before = interestBook();
  if (target) {
    db.tx.forEach(x => {
      if (of(x.cat)) x.cat = target;
    });
    for (const r of rules()) {
      if (of(r.cat)) r.cat = target;
      for (const d of Object.values(r.occ))
        for (const v of [d.change, d.expected]) if (v && of(v.cat)) v.cat = target;
    }
    for (const l of loans()) if (of(l.cat)) l.cat = target;
    for (const a of depositCats(ids)) a.deposit.cat = target;
    for (const p of purchasesOf(ids)) p.cat = target;
    for (const id of ids) addBudget(id, target);
    keepInterest(before);
  }
  for (const id of ids) {
    delete db.budgets?.[id];
    delete db.bfrom?.[id];
    for (const m of Object.values(db.bm || {})) delete (m as Record<string, number>)[id];
  }
  const moved = (list: string[]) => [
    ...new Set(list.map(i => (of(i) ? target : i)).filter(Boolean)),
  ];
  for (const g of db.custom || []) g.cats = g.cats.filter((i: string) => !ids.includes(i));
  const quick = db.widgets?.quick;
  if (quick?.cats) quick.cats = moved(quick.cats);
}

/* each loan keeps exactly the interest it had: what the new category would lose or gain is marked */
function keepInterest(before: ReturnType<typeof interestBook>) {
  const after = interestBook();
  for (const l of loans()) {
    const had = new Map((before.by.get(l.id) || []).map(p => [p.tx.id, p])),
      has = new Set((after.by.get(l.id) || []).map(p => p.tx.id));
    for (const [id, p] of had)
      if (!has.has(id)) l.marks[id] = p.fine ? { as: "fine" } : { as: "own", kept: true };
    for (const id of has) if (!had.has(id)) l.marks[id] = { as: "not" };
  }
}
