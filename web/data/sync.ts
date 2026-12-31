import { late, provide } from "../late";
import { $, iso, native, uid, isLocked } from "../core/util";
import { S, db, index } from "../core/model";
import { type Clash, alike, canonical, graft, merge3, mergeRecord } from "../core/merge";
import { ensureCurrencies } from "../core/currency";
import {
  type Changes,
  LISTS,
  type Snapshot,
  answer,
  changesSince,
  nothing,
  packed,
  revision,
  saved,
  setCloudDirty,
  setRevision,
  setSaved,
  storageBroken,
} from "./storage";

provide({
  get takeChanges() {
    return takeChanges;
  },
  get sendChanges() {
    return sendChanges;
  },
  get restoreUnsent() {
    return restoreUnsent;
  },
});

/*
 * The phone and the pages open on a computer work with the same database, each with its own copy.
 * A page asks for the database's revision every couple of seconds; when it has moved on, only what
 * changed is fetched and merged into the page's copy: `saved` is the common base, `db` holds this
 * page's version. What both changed differently stays as the database has it, and this page's
 * version goes to db.conflicts until the user chooses (ui/conflicts.ts). Nothing is dropped.
 */

/** FinanceDb.since's answer. */
interface Delta extends Partial<Changes> {
  rev: number;
  full?: boolean;
  empty?: boolean;
}

/** Settings of looks and habits: when both sides change one at once, this page's choice wins. */
export const LOOKS = new Set(
  (
    "lastAcc pc hide dark black hue ui style styles nav layout widgets favs drawerSeen drawerTab lang " +
    "clock catSort homeFirst calDay calAccs calTotals dayWin capView capAccs capMonth swipe rc rtab model cdc " +
    "pieFull joinSmall scales accTap rateBy remindAt"
  ).split(" ")
);

const parsed = (s: string | undefined) => (s === undefined ? undefined : JSON.parse(s));

function keep(c: Omit<Conflict, "id" | "at">) {
  const same = (db.conflicts || []).some(
    x =>
      x.kind === c.kind && x.tx === c.tx && alike(x.path, c.path) && alike(x.mine, c.mine ?? null)
  );
  if (same) return;
  db.conflicts = [
    ...(db.conflicts || []),
    {
      ...c,
      mine: c.mine ?? null,
      theirs: c.theirs ?? null,
      base: c.base ?? null,
      id: uid(),
      at: iso(new Date()),
    },
  ];
}
export const keepRecord = (id: string, base?: Tx, mine?: Tx, theirs?: Tx) =>
  keep({ kind: "tx", tx: id, base, mine, theirs });
const keepClash = (kind: string, c: Clash) =>
  LOOKS.has(kind) || keep({ kind, path: c.path, base: c.base, mine: c.mine, theirs: c.theirs });

/* a setting or a list with its clashes noted; looks simply keep this page's version */
function mergeValue(kind: string, base: any, mine: any, theirs: any) {
  if (LOOKS.has(kind)) return alike(mine, base) ? theirs : mine;
  const r = merge3(base, mine, theirs);
  r.clashes.forEach(c => keepClash(kind, c));
  return r.value;
}

/*
 * Snapshots sent without hearing back. When the database turns out to hold exactly what was sent,
 * the write had arrived: that is then the base for what was changed here since.
 */
let flying: Snapshot[] = [];
function baseOf(
  now: string | undefined,
  theirs: any,
  pick: (s: Snapshot) => string | undefined
): any {
  for (const s of flying) {
    const t = parsed(pick(s));
    if (t !== undefined && theirs !== undefined && alike(t, theirs)) return t;
  }
  return parsed(now);
}

/** Merges the database's changes into this page. True when something here became different. */
export function mergeDelta(d: Delta): boolean {
  if (d.empty) return false;
  const known = saved.tx,
    tx = d.tx || [];
  let del = d.del || [],
    delMeta = d.delMeta || [];
  if (d.full) {
    const ids = new Set(tx.map(x => x.id));
    del = [...known.keys()].filter(id => !ids.has(id));
    delMeta = Object.keys(saved.meta).filter(k => !(k in d.meta));
  }
  const mine = new Map<string, Tx>(db.tx.map(x => [x.id, x])),
    gone = new Set<Tx>(),
    added: Tx[] = [];
  let changed = false;
  const record = (id: string, theirs?: Tx) => {
    const old = known.get(id),
      now = mine.get(id);
    if (d.full && theirs && old !== undefined && canonical(JSON.parse(old)) === canonical(theirs))
      return;
    const base = baseOf(old, theirs, s => s.tx.get(id)),
      r = mergeRecord(base, now, theirs);
    if (r.clash) keepRecord(id, base, now && { ...now }, theirs);
    let here = r.value && now;
    if (!alike(now, r.value)) {
      changed = true;
      if (!r.value) gone.add(now);
      else if (now) graft(now, structuredClone(r.value));
      else added.push((here = structuredClone(r.value)));
    }
    if (!theirs) known.delete(id);
    else {
      /* equal content keeps this page's key order, so it is not seen as a change */
      known.set(id, JSON.stringify(here && alike(here, theirs) ? here : theirs));
    }
  };
  tx.forEach(x => record(x.id, x));
  del.forEach(id => record(id));
  if (gone.size) db.tx = db.tx.filter(x => !gone.has(x));
  if (added.length) db.tx.push(...added);

  for (const k of ["accounts", "cats"] as const) {
    if (!d[k]) continue;
    const base = baseOf(saved[k] || "[]", d[k], s => s[k]),
      value = mergeValue(k, base, db[k], d[k]);
    if (!alike(value, db[k])) {
      changed = true;
      (db as any)[k] = graft(db[k], structuredClone(value));
    }
    saved[k] = JSON.stringify(alike(db[k], d[k]) ? db[k] : d[k]);
  }
  /* the conflicts list last: merging the rest may add to it */
  const keys = [...Object.keys(d.meta || {}), ...delMeta].sort(
    (a, b) => +(a === "conflicts") - +(b === "conflicts")
  );
  let looks = false;
  for (const k of keys) {
    const theirs = parsed(d.meta?.[k]),
      base = baseOf(saved.meta[k], theirs, s => s.meta[k]),
      value = mergeValue(k, base, db[k], theirs);
    if (!alike(value, db[k])) {
      changed = true;
      looks ||= ["dark", "black", "hue", "ui", "style", "styles"].includes(k);
      if (value === undefined) delete db[k];
      else db[k] = graft(db[k], structuredClone(value));
    }
    if (theirs === undefined) delete saved.meta[k];
    else saved.meta[k] = JSON.stringify(alike(db[k], theirs) ? db[k] : theirs);
  }
  flying = [];
  setRevision(d.rev);
  if (changed) {
    setCloudDirty(true);
    index();
    ensureCurrencies();
    if (looks) late.applyTheme();
    due = true;
  }
  return changed;
}

/* ---- showing what came ---- */

/** Something new is in the data but not on the screen yet. */
let due = false;
const typing = () => {
  const a = document.activeElement as HTMLElement;
  return (
    !!a &&
    /^(INPUT|TEXTAREA)$/.test(a.tagName) &&
    (a as HTMLInputElement).type !== "checkbox" &&
    !!a.closest("#view")
  );
};
/** A window or a dialog is open: what it was opened on must not change under it. */
export const occupied = () => (!$("shade").hidden && !choosing()) || !$("pop").hidden;
/* the choice between two versions is itself kept up to date: the other device may have made it */
const choosing = () => !$("shade").hidden && !!$("sheet").querySelector(":scope > .clash");
/**
 * Draws the screen again with the new data. Never while something is being typed on it; a record
 * form and the chat keep what is in them and are simply left alone.
 */
export function showChanges() {
  late.syncShown();
  if (due && choosing()) late.showConflicts();
  if (!due || typing() || occupied() || S.tab === "chat") return;
  if (S.tab === "add") return;
  due = false;
  late.draw();
}

/* ---- the phone: calls answered at once ---- */

/** Fetches and merges what is new; `now` also with a window open (its save needs it). */
export function takeChanges(now = false): boolean {
  if (!native?.dbSince || native.dbSend || (!now && occupied())) return false;
  if (native.dbRev() === String(revision)) return true;
  const t = native.dbSince(String(revision));
  if (!t) return false;
  const had = (db.conflicts || []).length;
  mergeDelta(JSON.parse(t));
  if ((db.conflicts || []).length > had) setTimeout(() => late.showConflicts());
  return true;
}
/** The Android shell calls this when the app is opened or left, a timer while a computer is on. */
export function syncNow() {
  if (!db || isLocked() || storageBroken) return;
  if (native?.dbSend) return void pull();
  if (!native?.dbSince || !revision) return;
  takeChanges();
  /* what the merge combined is not in the database yet */
  if (!nothing(changesSince(db).out)) late.save();
  showChanges();
}
window.syncNow = syncNow;

/* ---- the computer: a queue of one, over the network ---- */

export type SaveState = "saved" | "saving" | "offline" | "login" | "error";
export let saveState: SaveState = "saved";
export let onState: (s: SaveState) => void = () => {};
export function setOnState(value: typeof onState) {
  onState = value;
}
function state(s: SaveState) {
  if (s === saveState) return;
  saveState = s;
  onState(s);
}
let busy: Promise<void> | null = null,
  wanted = false,
  again = 0,
  wait = 0;
/** A request that did not get through: no connection, or the code is needed again. */
const failed = (e: any) => {
  state(e?.status === 401 ? "login" : e?.status ? "error" : "offline");
  wait = Math.min(15000, wait ? wait * 2 : 1000);
  clearTimeout(again);
  /* the wrong code is asked for in the page; everything else is tried again by itself */
  if (e?.status !== 401) again = window.setTimeout(() => retry(), wait);
};
/** Tries at once: after the code was typed, or on the user's click. */
export function retry() {
  clearTimeout(again);
  return changesWaiting() ? sendChanges() : pull();
}
export const changesWaiting = () => !!db && !nothing(changesSince(db).out);

/** Sends what changed, one request at a time and in order; changes made meanwhile go next. */
export function sendChanges(): Promise<void> {
  if (busy) {
    wanted = true;
    return busy;
  }
  busy = send()
    .catch(failed)
    .finally(() => {
      busy = null;
      keepUnsent();
      showChanges();
      next();
    });
  return busy;
}
/* saved while a request was on its way */
function next() {
  if (!wanted) return;
  wanted = false;
  if (changesWaiting()) void sendChanges();
}
async function send() {
  for (let i = 0; i < 20; i++) {
    const { out, next } = changesSince(db);
    if (nothing(out)) break;
    state("saving");
    keepUnsent();
    flying.push(next);
    const a = answer(await native.dbSend(packed(out)));
    if (!a) throw { status: 500 };
    if (a.ok) {
      flying = [];
      setSaved(next);
      setRevision(a.rev);
    } else {
      const had = (db.conflicts || []).length;
      mergeDelta(JSON.parse(await native.dbSinceLater(String(revision))));
      if ((db.conflicts || []).length > had) setTimeout(() => late.showConflicts());
    }
  }
  wait = 0;
  state("saved");
}
/** Asks for the revision and takes over what is new. */
export async function pull() {
  if (busy || !native?.dbRevLater || !db) return;
  let sendToo = false;
  busy = (async () => {
    const rev = await native.dbRevLater();
    if (rev !== String(revision) && !occupied()) {
      const t = await native.dbSinceLater(String(revision));
      if (t && !occupied()) mergeDelta(JSON.parse(t));
    }
    wait = 0;
    sendToo = changesWaiting();
    if (!sendToo) state("saved");
  })()
    .catch(failed)
    .finally(() => {
      busy = null;
      showChanges();
      if (!sendToo) next();
    });
  await busy;
  if (sendToo) await sendChanges();
}

/* ---- what has not reached the phone survives a reload of the page in the same tab ---- */

const UNSENT = "talers-unsent";
export function forgetUnsent() {
  try {
    sessionStorage.removeItem(UNSENT);
  } catch {
    // nothing was kept then
  }
}
/** base, this page's version, and what was sent of it without an answer */
type Pair = [string | undefined, string | undefined, (string | undefined)[]?];
interface Unsent {
  tx: Record<string, Pair>;
  rest: Record<string, Pair>;
}
export function keepUnsent() {
  if (!native?.dbSend) return;
  try {
    const { out } = changesSince(db);
    if (nothing(out)) return sessionStorage.removeItem(UNSENT);
    const u: Unsent = { tx: {}, rest: {} };
    for (const x of out.tx)
      u.tx[x.id] = [saved.tx.get(x.id), JSON.stringify(x), flying.map(s => s.tx.get(x.id))];
    for (const id of out.del) u.tx[id] = [saved.tx.get(id), undefined];
    for (const k of ["accounts", "cats"] as const)
      if (out[k])
        u.rest[k] = [saved[k] || undefined, JSON.stringify(out[k]), flying.map(s => s[k])];
    for (const k of Object.keys(out.meta))
      u.rest[k] = [saved.meta[k], out.meta[k], flying.map(s => s.meta[k])];
    for (const k of out.delMeta) u.rest[k] = [saved.meta[k], undefined];
    sessionStorage.setItem(UNSENT, JSON.stringify(u));
  } catch {
    // no session storage: the warning on leaving the page remains
  }
}
/** At start: changes of this tab that never arrived are merged into what was just read. */
export function restoreUnsent() {
  if (!native?.dbSend) return;
  let u: Unsent;
  try {
    u = JSON.parse(sessionStorage.getItem(UNSENT) || "null");
  } catch {
    u = null;
  }
  if (!u) return;
  const from = ([b, , sent]: Pair, theirs: any) =>
    (sent || []).some(t => t && theirs !== undefined && alike(JSON.parse(t), theirs))
      ? theirs
      : parsed(b ?? undefined);
  for (const [id, p] of Object.entries(u.tx)) {
    const at = db.tx.findIndex(x => x.id === id),
      theirs = db.tx[at],
      [base, mine] = [from(p, theirs), parsed(p[1] ?? undefined)],
      r = mergeRecord(base, mine, theirs);
    if (r.clash) keepRecord(id, base, mine, theirs);
    if (!r.value) at >= 0 && db.tx.splice(at, 1);
    else if (at >= 0) db.tx[at] = r.value;
    else db.tx.push(r.value);
  }
  for (const [k, p] of Object.entries(u.rest)) {
    const value = mergeValue(k, from(p, db[k]), parsed(p[1] ?? undefined), db[k]);
    if (value === undefined) {
      if (!LISTS.includes(k)) delete db[k];
    } else db[k] = value;
  }
  index();
  if ((db.conflicts || []).length) setTimeout(() => late.showConflicts());
}

/* ---- the clock ---- */

const EVERY = 2000,
  HIDDEN = 10000;
let last = 0,
  stopped = false;
/** The computer logged out: nothing more is asked for or sent. */
export function stopSync() {
  stopped = true;
  clearTimeout(again);
}
export function startSync() {
  if (!native?.dbRev) return;
  const tick = () => {
    if (stopped || !db || isLocked()) return;
    const now = Date.now(),
      hidden = document.visibilityState === "hidden";
    if (now - last < (hidden ? HIDDEN : EVERY) - 100) return;
    last = now;
    if (native.dbSend) {
      if (saveState === "saved" || saveState === "saving") void pull();
    } else if (native.pcStatus?.()) syncNow();
    else showChanges();
  };
  setInterval(tick, 1000);
  document.addEventListener("visibilitychange", () => {
    /* sums and dates could have changed: the phone's reminders are set again */
    if (document.visibilityState === "hidden") return void late.syncReminders();
    last = 0;
    tick();
  });
}
