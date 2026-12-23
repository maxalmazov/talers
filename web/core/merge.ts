/*
 * Three-way merging of the app's data, plain functions without imports. `base` is what both sides
 * started from, `mine` this page's version, `theirs` what the database has now. Changes in different
 * places are combined; where both changed the same thing differently the result keeps `theirs` and
 * the difference is reported as a clash, so that a person can choose.
 */

/** A value with object keys in a fixed order and undefined dropped, as JSON text. */
export function canonical(v: unknown): string {
  return JSON.stringify(v, (k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map(key => [key, x[key]])
        )
      : x
  );
}
export const alike = (a: unknown, b: unknown) => a === b || canonical(a) === canonical(b);

/** Where two versions differ: the keys to it; items of a list go by their id. Missing = undefined. */
export interface Clash {
  path: string[];
  base: any;
  mine: any;
  theirs: any;
}
export interface Merged<X = any> {
  value: X;
  clashes: Clash[];
}

const plain = (v: any) => !!v && typeof v === "object" && !Array.isArray(v);
const byId = (v: any): v is { id: string }[] =>
  Array.isArray(v) &&
  v.every(x => plain(x) && typeof x.id === "string") &&
  new Set(v.map(x => x.id)).size === v.length;
const names = (v: any) =>
  Array.isArray(v) && v.every(x => typeof x === "string") && new Set(v).size === v.length;

export function merge3(base: any, mine: any, theirs: any, path: string[] = []): Merged {
  if (alike(mine, theirs) || alike(mine, base)) return { value: theirs, clashes: [] };
  if (alike(theirs, base)) return { value: mine, clashes: [] };
  const clashes: Clash[] = [];
  if (plain(mine) && plain(theirs)) {
    const b = plain(base) ? base : {},
      value: any = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const r = merge3(b[k], mine[k], theirs[k], [...path, k]);
      if (r.value !== undefined) value[k] = r.value;
      clashes.push(...r.clashes);
    }
    return { value, clashes };
  }
  if (byId(mine) && byId(theirs) && (mine.length || theirs.length)) {
    const b = byId(base) ? base : [],
      at = (l: any[]) => new Map(l.map(x => [x.id, x])),
      [mb, mm, mt] = [at(b), at(mine), at(theirs)],
      out = new Map<string, any>();
    for (const id of new Set([...mt.keys(), ...mm.keys()])) {
      const r = merge3(mb.get(id), mm.get(id), mt.get(id), [...path, id]);
      if (r.value !== undefined) out.set(id, r.value);
      clashes.push(...r.clashes);
    }
    /* an order changed here is kept; otherwise the other side's one */
    const ids = (l: any[]) => l.map(x => x.id),
      common = new Set(ids(mine).filter(id => mb.has(id))),
      moved =
        ids(mine)
          .filter(id => common.has(id))
          .join() !==
        ids(b)
          .filter(id => common.has(id))
          .join(),
      first = moved ? ids(mine) : ids(theirs);
    const order = [...new Set([...first, ...out.keys()])].filter(id => out.has(id));
    return { value: order.map(id => out.get(id)), clashes };
  }
  /* tags, chosen charts: what was added or taken away on both sides */
  if (names(mine) && names(theirs) && (names(base) || base === undefined)) {
    const b: string[] = base || [],
      kept = theirs.filter((x: string) => mine.includes(x) || !b.includes(x));
    return {
      value: [...kept, ...mine.filter((x: string) => !b.includes(x) && !theirs.includes(x))],
      clashes: [],
    };
  }
  return { value: theirs, clashes: [{ path, base, mine, theirs }] };
}

/* these fields of a record mean something only together: never half from one side, half from the other */
const MONEY = ["type", "acc", "to", "amt", "toAmt", "byn"];

/**
 * A record; undefined stands for a deleted one. The money part is taken whole from the side that
 * changed it. Any clash concerns the whole record: the caller keeps `mine` for the user to choose.
 */
export function mergeRecord(
  base: Tx | undefined,
  mine: Tx | undefined,
  theirs: Tx | undefined
): { value: Tx | undefined; clash: boolean } {
  if (alike(mine, theirs) || alike(mine, base)) return { value: theirs, clash: false };
  if (alike(theirs, base)) return { value: mine, clash: false };
  /* the same record made on both sides (a paid recurring payment) differs only in the moment */
  if (!base && mine && theirs && alike({ ...mine, t: 0 }, { ...theirs, t: 0 }))
    return { value: theirs, clash: false };
  if (!base || !mine || !theirs) return { value: theirs, clash: true };
  const typed = mine.type !== base.type || theirs.type !== base.type,
    together = typed ? [...MONEY, "cat"] : MONEY,
    part = (x: Tx) => Object.fromEntries(together.filter(k => k in x).map(k => [k, x[k]])),
    rest = (x: Tx) => Object.fromEntries(Object.entries(x).filter(([k]) => !together.includes(k)));
  const [b, m, t] = [part(base), part(mine), part(theirs)];
  if (!alike(m, b) && !alike(t, b) && !alike(m, t)) return { value: theirs, clash: true };
  const r = merge3(rest(base), rest(mine), rest(theirs));
  if (r.clashes.length) return { value: theirs, clash: true };
  return { value: { ...r.value, ...(alike(m, b) ? t : m) } as Tx, clash: false };
}

/**
 * Puts a new version into the objects of the old one, so that whoever holds them (an open list,
 * the lookup tables) sees it. Returns what to keep: the old object when it could be reused.
 */
export function graft(old: any, next: any): any {
  if (byId(old) && byId(next)) {
    const had = new Map(old.map(x => [x.id, x]));
    const list = next.map(x => (had.has(x.id) ? graft(had.get(x.id), x) : x));
    old.splice(0, old.length, ...list);
    return old;
  }
  if (!plain(old) || !plain(next)) return next;
  for (const k of Object.keys(old)) if (!(k in next)) delete old[k];
  for (const k of Object.keys(next)) old[k] = graft(old[k], next[k]);
  return old;
}

/** The value at a clash's path set in place; lists are walked by id. */
export function putAt(root: any, path: string[], value: any) {
  let o = root;
  path.forEach((k, i) => {
    const last = i === path.length - 1,
      list = Array.isArray(o);
    if (last) {
      if (!list) {
        if (value === undefined) delete o[k];
        else o[k] = value;
        return;
      }
      const at = o.findIndex((x: any) => x.id === k);
      if (value === undefined) {
        if (at >= 0) o.splice(at, 1);
      } else if (at >= 0) o[at] = value;
      else o.push(value);
      return;
    }
    if (list) {
      let x = o.find((y: any) => y.id === k);
      if (!x) o.push((x = { id: k }));
      o = x;
    } else o = o[k] ??= {};
  });
}
