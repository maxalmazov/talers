import { late, provide } from "../late";
import { T } from "../i18n";
import { EXP, INC, isLocked, native, uid, refuse } from "../core/util";
import { db, index, setDb } from "../core/model";
import { canonical } from "../core/merge";
import { confirmBox, notify } from "../ui/dom";

provide({
  get save() {
    return save;
  },
});

/* Persistence. On the phone the data lives in SQLite (FinanceDb.java); only the rows that
   changed since the last save are sent over the bridge. In a plain browser it is localStorage. */
export const LISTS = ["accounts", "cats", "tx"];
export let storageBroken = false,
  legacyJson = false,
  cloudDirty = true;
/** The data as the database had it at `revision`: records and settings as JSON text. */
export interface Snapshot {
  tx: Map<string, string>;
  accounts: string;
  cats: string;
  meta: Record<string, string>;
}
const blank = (): Snapshot => ({ tx: new Map(), accounts: "", cats: "", meta: {} });
export let saved = blank();
/** What the database counts its changes with; 0 before anything was read. See FinanceDb.java. */
export let revision = 0;
export function setRevision(value: number) {
  revision = value;
}

export interface Changes {
  tx: Tx[];
  del: string[];
  accounts?: Account[];
  cats?: Category[];
  meta: Record<string, string>;
  delMeta: string[];
}
export const nothing = (c: Changes) =>
  !c.tx.length &&
  !c.del.length &&
  !c.accounts &&
  !c.cats &&
  !c.delMeta.length &&
  !Object.keys(c.meta).length;
export function changesSince(d: Db): { out: Changes; next: Snapshot } {
  const next: Snapshot = {
    tx: new Map(),
    accounts: JSON.stringify(d.accounts),
    cats: JSON.stringify(d.cats),
    meta: {},
  };
  const out: Changes = { tx: [], del: [], meta: {}, delMeta: [] };
  for (const x of d.tx) {
    const s = JSON.stringify(x);
    next.tx.set(x.id, s);
    if (saved.tx.get(x.id) !== s) out.tx.push(x);
  }
  for (const id of saved.tx.keys()) if (!next.tx.has(id)) out.del.push(id);
  for (const k of ["accounts", "cats"]) if (next[k] !== saved[k]) out[k] = d[k];
  for (const k in d) {
    if (LISTS.includes(k) || d[k] === undefined) continue;
    next.meta[k] = JSON.stringify(d[k]);
    if (next.meta[k] !== saved.meta[k]) out.meta[k] = next.meta[k];
  }
  for (const k in saved.meta) if (!(k in next.meta)) out.delMeta.push(k);
  return { out, next };
}
/** The changes as the database wants them: with the revision they were made on. */
export const packed = (c: Changes) => JSON.stringify(revision ? { ...c, base: revision } : c);
/** The database's answer, null when saving failed. */
export function answer(text: string): { ok: boolean; rev: number } | null {
  return text ? JSON.parse(text) : null;
}
/**
 * Writes what changed. When another page (the phone or a computer) has written since this one read,
 * its changes are taken over first (sync.ts) and the write is tried again.
 */
export function writeDb(d: Db): boolean {
  for (let i = 0; i < 5; i++) {
    const { out, next } = changesSince(d);
    if (nothing(out)) return true;
    const a = answer(native.dbWrite(packed(out)));
    if (!a) return false;
    if (a.ok) {
      saved = next;
      revision = a.rev;
      return true;
    }
    if (d !== db || !late.takeChanges(true)) return false;
  }
  return false;
}
export function readDb() {
  const text = native.dbLoad();
  if (!text) return null;
  if (text === "ERROR") throw new Error("database");
  const r = JSON.parse(text),
    d = { accounts: r.accounts, cats: r.cats, tx: r.tx };
  for (const k in r.meta) d[k] = JSON.parse(r.meta[k]);
  saved = {
    tx: new Map(d.tx.map(x => [x.id, JSON.stringify(x)])),
    accounts: JSON.stringify(d.accounts),
    cats: JSON.stringify(d.cats),
    meta: r.meta,
  };
  revision = r.rev || 0;
  return d;
}
const LIST_KEYS = new Set(LISTS);
/**
 * How `back` (read from the database) differs from `d` (what was written): every field of every
 * record, accounts and categories in order, and every setting. Records are matched by id, so the
 * order they come back in does not matter but a missing, extra, repeated or changed one does.
 * Sums are never used as proof. Returns the first differences found, empty when equal.
 */
export function differences(d: Db, back: Db, limit = 5): string[] {
  const out: string[] = [],
    add = (s: string) => out.length < limit && out.push(s);
  if (!back) return ["nothing read back"];
  for (const k of LISTS)
    if (!Array.isArray(d[k]) || !Array.isArray(back[k])) add(k + ": not a list");
  if (out.length) return out;
  const ids = (l: Tx[]) => {
    const m = new Map<string, string>();
    for (const x of l) {
      if (typeof x?.id !== "string") add("tx without id");
      else if (m.has(x.id)) add("tx repeated: " + x.id);
      else m.set(x.id, canonical(x));
    }
    return m;
  };
  const a = ids(d.tx),
    b = ids(back.tx);
  for (const [id, x] of a) {
    if (!b.has(id)) add("tx missing: " + id);
    else if (b.get(id) !== x) add("tx changed: " + id);
  }
  for (const id of b.keys()) if (!a.has(id)) add("tx extra: " + id);
  for (const k of ["accounts", "cats"])
    if (canonical(d[k]) !== canonical(back[k])) {
      if (d[k].length !== back[k].length)
        add(k + ": " + d[k].length + " written, " + back[k].length + " read");
      else
        d[k].forEach(
          (x, i) => canonical(x) !== canonical(back[k][i]) && add(k + " changed: " + (x?.id ?? i))
        );
    }
  const meta = (o: Db) => Object.keys(o).filter(k => !LIST_KEYS.has(k) && o[k] !== undefined);
  for (const k of new Set([...meta(d), ...meta(back)]))
    if (canonical(d[k]) !== canonical(back[k]))
      add("setting " + (k in back ? "changed" : "missing") + ": " + k);
  return out;
}
/* Move data.json of earlier versions into SQLite. The file is only set aside after the
   database has been read back and every record, account, category and setting matches;
   otherwise the database is emptied again and the app keeps using the file. */
export function migrate(old) {
  const d = JSON.parse(old);
  d.fromMm = true;
  try {
    if (writeDb(d)) {
      const back = readDb(),
        diff = differences(d, back);
      if (!diff.length) {
        native.oldDataDone();
        return back;
      }
      console.warn("migration check failed", diff);
    }
  } catch (e) {
    console.warn("migration failed", e);
  }
  native.dbReset();
  revision = 0;
  saved = blank();
  legacyJson = true;
  return d;
}
export function readStored() {
  if (!native) {
    const s = localStorage.getItem("talers");
    return s ? JSON.parse(s) : null;
  }
  const d = readDb();
  if (d) return d;
  const old = native.oldData();
  if (old === "ERROR") throw new Error("data.json");
  return old ? migrate(old) : null;
}
/**
 * Saves everything that changed; false (and a notice) when it could not be saved. On a computer the
 * changes go into a queue (sync.ts) that keeps trying, so there the answer is always true.
 */
export function persist(): boolean {
  if (storageBroken) return false;
  cloudDirty = true;
  /* refused while locked; what differs from the database is written after the PIN */
  if (isLocked()) return false;
  if (native?.dbSend) {
    late.sendChanges();
    return true;
  }
  let ok = true;
  try {
    if (!native) localStorage.setItem("talers", JSON.stringify(db));
    else ok = legacyJson ? native.oldSave(JSON.stringify(db)) : writeDb(db);
  } catch {
    ok = false;
  }
  if (!ok) {
    /* what the user just did is taken back, or trying again would add it twice; a change made
       without them stays and is written at the next chance */
    if (window.event) rollBack();
    /* the phone has just found its database damaged: the next start asks what to do */
    if (native?.dbLoad() === "DAMAGED") setTimeout(() => location.reload(), 50);
    notify(T("Не удалось сохранить данные"));
    refuse();
  }
  return ok;
}
/** False when the changes were not saved, and so were taken back. */
export function save(): boolean {
  return persist();
}
/*
 * Makes `now` hold what `was` holds, keeping the objects themselves: a form that is still open goes
 * on working with the record or account it was opened on.
 */
function restore(now: any, was: any): any {
  if (Array.isArray(was) && Array.isArray(now)) {
    const byId = new Map(now.filter(x => x?.id !== undefined).map(x => [x.id, x])),
      out = was.map((w, i) => restore(w?.id !== undefined ? byId.get(w.id) : now[i], w));
    now.splice(0, now.length, ...out);
    return now;
  }
  const plain = v => !!v && typeof v === "object" && !Array.isArray(v);
  if (!plain(was) || !plain(now)) return was;
  for (const k in now) if (!(k in was)) delete now[k];
  for (const k in was) now[k] = restore(now[k], was[k]);
  return now;
}
/* back to what the database holds, so that trying again does not add a second copy */
function rollBack() {
  if (!saved.accounts) return;
  db.tx = restore(
    db.tx,
    [...saved.tx.values()].map(s => JSON.parse(s))
  );
  db.accounts = restore(db.accounts, JSON.parse(saved.accounts));
  db.cats = restore(db.cats, JSON.parse(saved.cats));
  for (const k in db) if (!LISTS.includes(k) && !(k in saved.meta)) delete db[k];
  for (const k in saved.meta) db[k] = restore(db[k], JSON.parse(saved.meta[k]));
  index();
}
/* what a new installation starts with */
export function emptyDb(cash = T("Наличные")) {
  const cat = (name, type) => ({ id: uid() + name, name, type, parent: "" });
  return {
    v: 2,
    tx: [],
    budgets: {},
    rates: { BYN: 1 },
    accounts: [{ id: uid(), name: cash, group: "Cash", cur: "BYN" }],
    cats: [
      ...[
        "food",
        "transport",
        "household",
        "medicine",
        "clothing",
        "entertainment",
        "gift",
        "other",
      ].map(n => cat(n, EXP)),
      cat("salary", INC),
      cat("other", INC),
    ],
  };
}
export function load() {
  try {
    setDb(readStored());
  } catch (e) {
    /* never write over data that could not be read */
    storageBroken = true;
    setDb(emptyDb());
    /* the phone asks what to do (screens/damaged.ts); in a plain browser there is no choice */
    if (!native)
      setTimeout(() => notify(T("Данные не читаются. Ничего не изменено: напишите разработчику.")));
    return;
  }
  if (!db) {
    setDb(emptyDb());
    save();
  }
  late.restoreUnsent();
}
/* phones that never imported a Money Manager file have nothing to build a backup on */
export const needsBase = () => !!(db.fromMm && native && native.hasBase && !native.hasBase());
export function useAsBase(d) {
  const mine = new Set(db.tx.map(x => x.id)),
    extra = d.tx.filter(x => !mine.has(x.id)).length;
  const keep = () => {
    native.keepBase();
    late.adoptDetails();
    late.draw();
    notify(T("Файл запомнен. Данные не изменены."));
  };
  if (!extra) return keep();
  confirmBox(
    T("Операций в файле, которых нет в приложении: ") +
      extra +
      T(". Если это не вы их удалили, выберите другой файл или «Объединить». Всё равно запомнить?"),
    keep
  );
}

export function setCloudDirty(value: typeof cloudDirty) {
  cloudDirty = value;
}

export function setSaved(value: typeof saved) {
  saved = value;
}

export function setLegacyJson(value: typeof legacyJson) {
  legacyJson = value;
}

export function setStorageBroken(value: typeof storageBroken) {
  storageBroken = value;
}
