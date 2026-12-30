import { late, provide } from "../late";
import { T } from "../i18n";
import {
  ADJ,
  EXP,
  TRF,
  cents,
  errorText,
  isLocked,
  iso,
  native,
  pad,
  ru,
  uid,
  whenUnlocked,
} from "../core/util";
import { A, C, S, db, index, setDb, today } from "../core/model";
import { pkey } from "../core/period";
import { closePop, confirmBox, dialog, el, notify, popup } from "../ui/dom";
import { mergeTags } from "../ui/details";
import { applyTheme } from "../ui/theme";
import { ensureCurrencies } from "../core/currency";
import { checkData, tidyLooks } from "./check";
import { needsBase, save, useAsBase, setStorageBroken, storageBroken } from "./storage";

provide({
  get adoptDetails() {
    return adoptDetails;
  },
});

export const SQL = {
  tx: "select uid,DO_TYPE,WDATE,ZDATE,ZMONEY,AMOUNT_ACCOUNT,assetUid,toAssetUid,ctgUid,ZCONTENT,ZDATA,txUidTrans from INOUTCOME where ifnull(IS_DEL,0)=0",
  accounts: "select uid,NIC_NAME,groupUid,ZDATA,currencyUid,ORDERSEQ from ASSETS",
  groups: "select uid,ACC_GROUP_NAME from ASSETGROUP",
  cats: "select uid,NAME,TYPE,pUid,STATUS,C_IS_DEL from ZCATEGORY",
  cur: "select uid,ISO,RATE,SYMBOL,NAME,DECIMAL_POINT from CURRENCY",
  tags: "select uid,name,isDel from TAG",
  txtags: "select txUid,tagUid from TX_TAG where ifnull(isDel,0)=0 order by tagUid",
  budgetRows: "select uid,targetUid,IS_TOTAL,IS_DEL from BUDGET where DO_TYPE=1",
  deleted: "select uid from INOUTCOME where IS_DEL=1",
  budgets:
    "select b.targetUid,b.IS_TOTAL,a.BUDGET_PERIOD,a.AMOUNT from BUDGET b join BUDGET_AMOUNT a on a.budgetUid=b.uid where ifnull(b.IS_DEL,0)=0 and ifnull(a.IS_DEL,0)=0 and b.DO_TYPE=1",
};
if (native && native.setSql) native.setSql(JSON.stringify(SQL));
/** What the app knows of an account and Money Manager files do not. */
const ACC_OWN = [
  "limit",
  "limitAs",
  "limitCount",
  "limitShow",
  "payFrom",
  "parts",
  "grace",
  "deposit",
  "hold",
  "gains",
  "people",
];
/* what a replacement from Money Manager takes from the file, or drops with the old records */
const NOT_KEPT = "v accounts cats tx rates tags conflicts recalcUndo transferUndo".split(" ");
/* Money Manager rows -> app model. A transfer is stored there as two rows (3 = out, 4 = in). */
export function convert(r) {
  const cur = {},
    rates = {};
  r.cur.forEach(([u, i, k]) => {
    cur[u] = i;
    /* the file has to say some number: 1 for a foreign currency stands for "no rate" */
    if (+k > 0 && (i === "BYN" || +k !== 1)) rates[i] = +k;
  });
  const groups = Object.fromEntries(r.groups);
  const accounts = r.accounts
    .sort((a, b) => a[5] - b[5])
    .map(([u, n, g, z, c]) => ({
      id: u,
      name: n,
      group: groups[g] || "Others",
      cur: cur[c] || "BYN",
      gone: z === "1",
      hidden: z === "3",
    }));
  const cats = r.cats.map(([u, n, t, p, s, del]) => ({
    id: u,
    name: n,
    type: +t,
    parent: s === "2" ? p : "",
    gone: del === "1",
  }));
  const into = {};
  r.tx.forEach(x => {
    if (x[1] === "4") into[[x[11], x[6], x[3]].join("|")] = x;
  });
  const tags = (r.tags || [])
      .filter(t => !String(t[0]).startsWith("system_") && t[2] !== "1")
      .map(([id, name]) => ({ id, name })),
    known = new Set(tags.map(t => t.id)),
    tagged = {};
  for (const [t, g] of r.txtags || []) if (known.has(g)) (tagged[t] ??= []).push(g);
  const tx = [];
  for (const x of r.tx) {
    const [id, t, date, time, byn, amt, acc, to, cat, note, memo, link] = x;
    const o: any = { id, date, t: +time, byn: cents(byn), acc, amt: cents(amt), note: note || "" };
    if (memo) o.desc = memo;
    if (tagged[id]) o.tags = [...tagged[id]].sort();
    if (t === "0" || t === "1") {
      o.type = +t;
      o.cat = cat;
    } else if (t === "3") {
      o.type = TRF;
      o.to = to;
      const p = into[[link, to, time].join("|")];
      o.toAmt = p ? cents(p[5]) : o.amt;
    } else if (t === "7" || t === "8") {
      o.type = ADJ;
      if (t === "8") {
        o.amt = -o.amt;
        o.byn = -o.byn;
      }
    } else continue;
    tx.push(o);
  }
  return { v: 2, accounts, cats, rates, tx, tags, budgets: convertBudgets(r.budgets || []) };
}
/* the amount of each monthly budget that is in force now (or the latest one set) */
export function convertBudgets(rows) {
  const last = {},
    out = {},
    now = +iso(new Date()).slice(0, 7).replace("-", "");
  const better = (p, q) => (p <= now !== q <= now ? p <= now : p <= now ? p > q : p < q);
  for (const [target, total, period, amount] of rows) {
    const k = total === "1" ? "total" : target;
    if (!last[k] || better(+period, last[k][0])) last[k] = [+period, cents(amount)];
  }
  for (const k in last) if (last[k][1] > 0) out[k] = last[k][1];
  return out;
}
/* More: backup, rates, new accounts and categories */
export function exportFile(name, text) {
  if (native) native.exportFile(name, text);
  else {
    const a = el("a", { download: name, href: URL.createObjectURL(new Blob([text])) });
    a.click();
    window.onSaved?.();
  }
}
/** A full copy: everything the app holds; photos are only named. `savedAt` says from when it is. */
export const exportCopy = () =>
  exportFile("talers-" + today + ".json", JSON.stringify({ ...db, savedAt: today }));
/* what a file would bring back and what it would not, said before anything is replaced */
function contents(d, savedAt: string, fromMm: boolean, keeps: boolean): string {
  const last = d.tx.reduce((day, x) => (x.date > day ? x.date : day), ""),
    photos = d.tx.flatMap(x => x.photos || []),
    missing = photos.length ? +(native?.missingPhotos?.(JSON.stringify(photos)) || 0) : 0;
  return [
    savedAt
      ? T("Копия от {date}.", { date: ru(savedAt) })
      : last
        ? T("Последняя запись в файле: {date}.", { date: ru(last) })
        : "",
    missing
      ? T("Фото, которых нет на этом телефоне: {n}. Их можно вернуть из файла фото.", {
          n: missing,
        })
      : "",
    !fromMm
      ? ""
      : keeps
        ? T("В файле нет кредитов, целей, лимитов и долгов: ваши останутся.")
        : T("В файле нет кредитов, целей, лимитов и долгов."),
  ]
    .filter(Boolean)
    .join("\n");
}
/* ----- Money Manager: merge an imported backup, and write one ----- */
export const readBase = () => {
  const raw = JSON.parse(native.baseRows());
  return { raw, data: convert(raw) };
};
export const FIELDS = {
  tx: ["date", "t", "byn", "amt", "acc", "type", "cat", "to", "toAmt", "note", "desc", "tags"],
  accounts: ["name", "group", "cur", "gone", "hidden"],
  cats: ["name", "type", "parent", "gone"],
};
/* How each field compared between Talers and Money Manager is normalised. Text: absent, null and
   "" are the same (Money Manager has no "absent" text). Numbers: absent and null are the same, 0 is
   a number like any other. Flags: absent, null and false are the same. Lists: absent is empty.
   A value of another type than its field's is kept as it is, so it never equals a proper one. */
type Kind = "text" | "number" | "flag" | "list";
const KIND: Record<string, Kind> = {
  date: "text",
  acc: "text",
  cat: "text",
  to: "text",
  note: "text",
  desc: "text",
  name: "text",
  group: "text",
  cur: "text",
  parent: "text",
  t: "number",
  byn: "number",
  amt: "number",
  toAmt: "number",
  type: "number",
  gone: "flag",
  hidden: "flag",
  tags: "list",
};
export function norm(k: string, v: unknown): unknown {
  const kind = KIND[k];
  if (v === undefined || v === null)
    return kind === "text" ? "" : kind === "flag" ? false : kind === "list" ? [] : null;
  if (kind === "text" && typeof v === "string") return v;
  if (kind === "number" && typeof v === "number") return v;
  if (kind === "flag" && typeof v === "boolean") return v;
  if (kind === "list" && Array.isArray(v)) return v;
  return { odd: typeof v, v }; // never equal to a value of the right type
}
export const same = (
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  f: string[]
): boolean => f.every(k => JSON.stringify(norm(k, a[k])) === JSON.stringify(norm(k, b[k])));

/**
 * Three-way merge of a Money Manager file into the app. base: the file imported last time;
 * theirs: the file being imported; ours: the app's data (db). Policy, per record:
 * - changed only in Money Manager: their version, keeping the app's own fields (mark, photos,
 *   unread, excluded, icon, ord, tr and anything else Money Manager does not have);
 * - changed only in the app, or the same change in both: ours stays;
 * - changed differently in both: their version, with the app's own fields kept; counted as a
 *   conflict and reported;
 * - new in either: kept;
 * - deleted in the app and unchanged in Money Manager: stays deleted; changed there: comes back;
 * - deleted in Money Manager (missing or marked deleted) and unchanged in the app: removed;
 *   changed in the app: kept, and counted as a conflict.
 * Nothing changes in db until the whole merge has been worked out.
 */
export function mergeData(base, theirs, deleted) {
  const stat = { added: 0, changed: 0, removed: 0, conflicts: 0 },
    gone = new Set(deleted),
    result: Record<string, unknown[]> = {};
  for (const k of ["accounts", "cats", "tx"]) {
    const f = FIELDS[k],
      byId = (l: Record<string, unknown>[]) => new Map(l.map(x => [x.id as string, x])),
      B = byId(base[k]),
      Th = byId(theirs[k]),
      ours = byId(db[k]);
    for (const t of theirs[k] as Record<string, unknown>[]) {
      const o = ours.get(t.id as string),
        b = B.get(t.id as string);
      if (!o) {
        if (b && same(b, t, f)) continue;
        ours.set(t.id as string, t);
        if (k === "tx") stat.added++;
      } else if (!(b && same(b, t, f)) && !same(o, t, f)) {
        /* fields only the app has */
        const own = Object.fromEntries(
          Object.entries(o).filter(([key]) => key !== "id" && !f.includes(key))
        );
        if (b && !same(b, o, f)) stat.conflicts++;
        ours.set(t.id as string, { ...t, ...own });
        if (k === "tx") stat.changed++;
      }
    }
    if (k === "tx")
      for (const [id, o] of ours) {
        if (Th.has(id)) continue;
        const b = B.get(id),
          untouched = b && same(b, o, f);
        if (untouched || (gone.has(id) && !b)) {
          ours.delete(id);
          stat.removed++;
        } else if (gone.has(id)) stat.conflicts++;
      }
    result[k] = [...ours.values()];
  }
  Object.assign(db, result);
  mergeTags(theirs.tags);
  for (const c in theirs.rates)
    if (db.rates[c] == null || theirs.rates[c] !== base.rates[c]) db.rates[c] = theirs.rates[c];
  return stat;
}

/**
 * Checks rows read from a Money Manager file before anything is taken from it. Returns the
 * problems; an empty list means the file can be used.
 */
export function checkRows(raw): string[] {
  const out: string[] = [];
  if (!raw || typeof raw !== "object") return ["no data"];
  const width = { tx: 12, accounts: 6, groups: 2, cats: 6, cur: 6 };
  for (const [table, n] of Object.entries(width)) {
    if (!Array.isArray(raw[table])) out.push(table + ": missing");
    else if (raw[table].some(r => !Array.isArray(r) || r.length < n))
      out.push(table + ": wrong columns");
  }
  if (out.length) return out;
  const ids = new Set<string>();
  for (const x of raw.tx) {
    const [id, type, date, , byn, amt] = x;
    if (!id) out.push("a record without id");
    else if (ids.has(id)) out.push("record repeated: " + id);
    ids.add(id);
    if (!["0", "1", "3", "4", "7", "8"].includes(type)) continue; // other kinds are not imported
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) out.push("bad date: " + id);
    if (!isFinite(parseFloat(byn)) || !isFinite(parseFloat(amt))) out.push("bad amount: " + id);
    if (out.length > 5) break;
  }
  for (const table of ["accounts", "cats"]) {
    const seen = new Set<string>();
    for (const r of raw[table]) {
      if (!r[0] || seen.has(r[0])) out.push(table + ": id missing or repeated: " + r[0]);
      seen.add(r[0]);
    }
  }
  return out.slice(0, 6);
}

/* The records on the phone cannot be read: the copy takes their place, and the app starts anew. */
function restoreDamaged(d, currencies, fromMm) {
  if (!native.dbSetAside()) return notify(T("Не получилось отложить повреждённый файл."));
  setStorageBroken(false);
  if (fromMm) native.keepBase?.();
  setDb(d);
  ensureCurrencies(currencies);
  index();
  if (save()) setTimeout(() => location.reload(), 50);
  else setStorageBroken(true);
}
/*
 * Draws the data that was just put in and saves it; throws when the app could not start on it, false
 * when it could not be saved (persist has said so and taken it back).
 */
function show(currencies) {
  ensureCurrencies(currencies);
  index();
  applyTheme();
  S.acc = S.cat = S.open = S.edited = "";
  S.edit = null;
  S.form = { type: EXP };
  for (const tab of ["records", "accounts", "stats", "payments", "goals", "loans", "home"]) {
    S.tab = tab;
    late.draw();
  }
  if (save()) return true;
  late.draw();
  return false;
}
/*
 * A mass replacement: the records as they were are kept in a file first, and come back when the new
 * ones cannot be shown. False when nothing was replaced.
 */
function replacing(change: () => void): boolean {
  const before = JSON.stringify(db);
  if (native?.keepSafety && !native.keepSafety(before)) {
    notify(T("Не получилось сохранить страховочную копию. Ничего не изменено."));
    return false;
  }
  try {
    change();
    return true;
  } catch (e) {
    setDb(JSON.parse(before));
    index();
    applyTheme();
    S.tab = "home";
    late.draw();
    notify(T("Не получилось загрузить: ") + errorText(e));
    return false;
  }
}
/* "as it was before the last file": the same replacement, so it can be taken back the same way */
export function restoreSafety() {
  let d;
  try {
    d = JSON.parse(native.readSafety());
  } catch (e) {
    return notify(T("Не получилось загрузить: ") + errorText(e));
  }
  confirmBox(
    T("Вернуть записи, какими они были до загрузки файла? Операций в них: ") + d.tx.length,
    () =>
      replacing(() => {
        setDb(d);
        show(null);
      })
  );
}
window.onImportTooBig = () => notify(T("Файл слишком большой: можно загрузить не больше 40 МБ."));
window.onImport = function (sqlite) {
  /* a file picked before the app locked waits for the PIN */
  if (isLocked()) return whenUnlocked(() => window.onImport(sqlite));
  try {
    const raw = JSON.parse(native.pending()),
      rawProblems = sqlite ? checkRows(raw) : [];
    if (rawProblems.length)
      throw new Error(T("это не резервная копия") + " (" + rawProblems.join("; ") + ")");
    const d = sqlite ? convert(raw) : raw;
    if (!sqlite) tidyLooks(d);
    const savedAt = /^\d{4}-\d\d-\d\d$/.test(d.savedAt) ? d.savedAt : "";
    delete d.savedAt;
    const problems = checkData(d, !sqlite);
    if (problems.length)
      throw new Error(T("это не резервная копия") + " (" + problems.join("; ") + ")");
    if (storageBroken)
      return confirmBox(
        T("Восстановить эту копию? Операций в ней: ") +
          d.tx.length +
          "\n" +
          contents(d, savedAt, sqlite, false),
        () => restoreDamaged(d, sqlite ? raw.cur : null, sqlite)
      );
    const finish = () => show(sqlite ? raw.cur : null);
    const replace = () =>
      replacing(() => {
        const photos = new Map(db.tx.filter(x => x.photos).map(x => [x.id, x.photos]));
        d.tx.forEach(x => {
          if (!x.photos && photos.has(x.id)) x.photos = photos.get(x.id);
        });
        if (sqlite) {
          /* everything the file says nothing about stays: settings, one's own rates, goals, loans,
             debts. What pointed into the replaced records does not. */
          const own: any = Object.fromEntries(
            Object.entries(db).filter(([k, v]) => v !== undefined && !NOT_KEPT.includes(k))
          );
          if (!Object.keys(own.budgets || {}).length) delete own.budgets;
          const mine = new Map(db.cats.map(c => [c.id, c]));
          /* the file knows nothing of limits, deposits and the like: accounts that are still there keep theirs */
          const accs = new Map(db.accounts.map(a => [a.id, a]));
          d.accounts.forEach(a => {
            const m = accs.get(a.id);
            if (m)
              for (const k of ACC_OWN) if (m[k] !== undefined && a[k] === undefined) a[k] = m[k];
          });
          d.cats.forEach(c => {
            const m = mine.get(c.id);
            if (m) Object.assign(c, { icon: m.icon, ord: m.ord, tr: m.tr });
          });
          setDb({
            ...d,
            ...own,
            rates: { ...d.rates, ...db.rates },
            tags: [...d.tags, ...(db.tags || []).filter(t => !d.tags.some(x => x.id === t.id))],
          });
          db.mmDetails = true;
          if (finish()) native.keepBase?.();
        } else {
          setDb(d);
          finish();
        }
      });
    if (!sqlite)
      return confirmBox(
        T("Заменить все текущие данные на данные из файла (") +
          d.tx.length +
          T(" операций)?") +
          "\n" +
          contents(d, savedAt, false, false),
        replace
      );
    popup(
      el(
        "div",
        {},
        el("p", { style: "margin-bottom:14px" }, T("Файл Money Manager, операций: ") + d.tx.length),
        el("p", { class: "plan-note" }, contents(d, "", true, true)),
        needsBase()
          ? el(
              "button",
              {
                class: "main",
                onclick: () => {
                  closePop();
                  useAsBase(d);
                },
              },
              T("Это исходный файл: только для синхронизации")
            )
          : null,
        el(
          "button",
          {
            class: "main",
            onclick: () => {
              closePop();
              /* the merge either completes or leaves the data as it was */
              let st: ReturnType<typeof mergeData>;
              const done = replacing(() => {
                st = mergeData(
                  readBase().data,
                  d,
                  (raw.deleted || []).map(x => x[0])
                );
                /* the file becomes the base only when what came from it is saved */
                if (finish()) native.keepBase();
              });
              if (done)
                dialog(
                  T("Объединено. Добавлено: ") +
                    st.added +
                    T(", изменено: ") +
                    st.changed +
                    T(", удалено: ") +
                    st.removed +
                    (st.conflicts
                      ? ". " +
                        T(
                          "Изменено и там, и здесь: {n}. Взята версия Money Manager, удалённое там, но изменённое здесь, оставлено.",
                          { n: st.conflicts }
                        )
                      : "")
                );
            },
          },
          T("Объединить с моими данными")
        ),
        el(
          "button",
          {
            class: "sec",
            onclick: () => {
              closePop();
              confirmBox(
                T("Заменить все текущие данные на данные из файла (") +
                  d.tx.length +
                  T(" операций)?") +
                  "\n" +
                  contents(d, "", true, true),
                replace
              );
            },
          },
          T("Заменить всё")
        ),
        el("button", { class: "sec", onclick: closePop }, T("Отмена"))
      )
    );
  } catch (e) {
    notify(T("Не получилось загрузить: ") + errorText(e));
  }
};
/* Versions before 22 joined the note and the description into one field and had no tags:
   take them apart again using the Money Manager file the data came from. */
export function adoptDetails() {
  if (db.mmDetails || !native || !native.hasBase || !native.hasBase()) return;
  let data;
  try {
    data = readBase().data;
  } catch (e) {
    return;
  }
  const base = new Map(data.tx.map(x => [x.id, x]));
  for (const x of db.tx) {
    const o: any = base.get(x.id);
    if (!o) continue;
    if (o.desc && !x.desc && x.note === [o.note, o.desc].filter(Boolean).join(" · ")) {
      x.note = o.note;
      x.desc = o.desc;
    }
    if (o.tags && !x.tags) x.tags = [...o.tags];
  }
  mergeTags(data.tags);
  db.mmDetails = true;
  save();
}
/* SQL statements that turn the last Money Manager file into the current data */
export function backupOps() {
  const { raw, data } = readBase(),
    ops = [],
    now = Date.now(),
    op = (sql, ...a) => ops.push([sql, a]);
  const str = v => {
    const s = String(Math.round(v) / 100);
    return s.includes(".") ? s : s + ".0";
  };
  const insert = (table, o) =>
    op(
      `insert into ${table} (${Object.keys(o).join(",")}) values (${Object.keys(o)
        .map(() => "?")
        .join(",")})`,
      ...Object.values(o)
    );
  const update = (table, o, id) =>
    op(
      `update ${table} set ${Object.keys(o)
        .map(k => k + "=?")
        .join(",")} where uid=?`,
      ...Object.values(o),
      id
    );
  /* currencies */
  const curUid = Object.fromEntries(raw.cur.map(r => [r[1], r[0]]));
  for (const [c, x] of Object.entries(db.cur)) {
    const used = db.accounts.some(a => a.cur === c);
    if (!curUid[c]) {
      if (!used) continue;
      curUid[c] = "BYN_" + c;
      insert("CURRENCY", {
        CUR_UID: "",
        NAME: x.name,
        ISO: c,
        MAIN_ISO: "BYN",
        IS_DEL: 0,
        ORDER_SEQ: 9,
        RATE: db.rates[c] || 1,
        SYMBOL: x.sym,
        INSERT_TYPE: "I",
        SYMBOL_POSITION: "S",
        IS_MAIN_CURRENCY: 0,
        IS_SHOW: 1,
        MODIFY_DATE: now,
        DECIMAL_POINT: x.dec,
        uid: curUid[c],
        isSynced: 0,
      });
    } else {
      if (db.rates[c] && db.rates[c] !== data.rates[c])
        update("CURRENCY", { RATE: db.rates[c], MODIFY_DATE: now }, curUid[c]);
      if (x.edited)
        update(
          "CURRENCY",
          { SYMBOL: x.sym, NAME: x.name, DECIMAL_POINT: x.dec, MODIFY_DATE: now },
          curUid[c]
        );
    }
  }
  /* account groups */
  const group_ = Object.fromEntries(raw.groups.map(([u, n]) => [n, u]));
  const groupUid = n => {
    if (!group_[n]) {
      group_[n] = uid();
      insert("ASSETGROUP", {
        ACC_GROUP_NAME: n,
        CONTENT: "",
        TYPE: 7,
        ORDERSEQ: 20,
        IS_DEL: 0,
        SYNC_CHECK: 0,
        USETIME: now,
        uid: group_[n],
        isSynced: 0,
      });
    }
    return group_[n];
  };
  /* accounts */
  const oldAcc = new Map(data.accounts.map(a => [a.id, a])),
    rawZ = Object.fromEntries(raw.accounts.map(r => [r[0], r[3]])),
    state = a => (a.gone ? "1" : a.hidden ? "3" : null);
  for (const a of db.accounts) {
    const o: any = oldAcc.get(a.id);
    if (!o) {
      insert("ASSETS", {
        NIC_NAME: a.name,
        groupUid: groupUid(a.group),
        currencyUid: curUid[a.cur] || "BYN_BYN",
        ORDERSEQ: 100 + db.accounts.indexOf(a),
        ZDATA: state(a) || "0",
        ZDATA2: "0",
        CARD_DAY_FIN: "1",
        CARD_DAY_PAY: "1",
        CARD_USAGE_HURDLE_TYPE: 1,
        CARD_USAGE_HURDLE_AMOUNT: 0,
        IS_TRANS_EXPENSE: 0,
        IS_CARD_AUTO_PAY: 0,
        A_UTIME: now,
        uid: a.id,
        isSynced: 0,
      });
      continue;
    }
    if (same(a, o, FIELDS.accounts)) continue;
    const set: any = {
      NIC_NAME: a.name,
      groupUid: groupUid(a.group),
      currencyUid: curUid[a.cur] || "BYN_BYN",
      A_UTIME: now,
    };
    if (!!a.gone !== !!o.gone || !!a.hidden !== !!o.hidden)
      set.ZDATA = state(a) || (rawZ[a.id] === "2" ? "2" : "0");
    update("ASSETS", set, a.id);
  }
  const accIds = new Set(db.accounts.map(a => a.id));
  for (const o of data.accounts)
    if (!accIds.has(o.id) && !o.gone) update("ASSETS", { ZDATA: "1", A_UTIME: now }, o.id);
  /* categories */
  const oldCat = new Map<string, Record<string, unknown>>(data.cats.map(c => [c.id, c]));
  for (const c of db.cats) {
    const o = oldCat.get(c.id),
      set = {
        NAME: c.name,
        TYPE: c.type,
        STATUS: c.parent ? 2 : 0,
        pUid: c.parent || "",
        C_IS_DEL: c.gone ? 1 : 0,
        C_UTIME: now,
      };
    if (!o)
      insert("ZCATEGORY", {
        ...set,
        ORDERSEQ: 1100 + db.cats.indexOf(c),
        uid: c.id,
        syncVersion: 0,
        isSynced: 0,
      });
    else if (!same(c, o, FIELDS.cats)) update("ZCATEGORY", set, c.id);
    if (c.ord != null) update("ZCATEGORY", { ORDERSEQ: c.ord }, c.id);
  }
  const catIds = new Set(db.cats.map(c => c.id));
  for (const o of data.cats)
    if (!catIds.has(o.id) && !o.gone) update("ZCATEGORY", { C_IS_DEL: 1, C_UTIME: now }, o.id);
  /* tags */
  const oldTags = new Map((data.tags || []).map(t => [t.id, t]));
  for (const t of db.tags || []) {
    const o: any = oldTags.get(t.id);
    if (!o) {
      if (!t.gone)
        insert("TAG", {
          uid: t.id,
          name: t.name,
          orderSeq: db.tags.indexOf(t) + 10,
          isDel: 0,
          utime: now,
          isSynced: 0,
          syncVersion: 0,
        });
    } else if (t.gone || t.name !== o.name)
      update("TAG", { name: t.name, isDel: t.gone ? 1 : 0, utime: now }, t.id);
  }
  const retag = (txId, tags, had) => {
    if (had)
      op(
        "update TX_TAG set isDel=1,utime=? where txUid=? and tagUid not like 'system!_%' escape '!'",
        now,
        txId
      );
    (tags || []).forEach((g, i) =>
      insert("TX_TAG", {
        uid: uid() + i,
        txUid: txId,
        tagUid: g,
        orderSeq: i,
        isDel: 0,
        utime: now,
        isSynced: 0,
        syncVersion: 0,
      })
    );
  };
  budgetOps(raw, data, op, insert, now);
  /* records; a transfer is a pair of rows */
  const pair = {},
    rows = {};
  for (const x of raw.tx) {
    rows[x[0]] = x;
    if (x[1] === "4") pair[[x[11], x[6], x[3]].join("|")] = x;
  }
  const partner = id => {
    const x = rows[id];
    return x && x[1] === "3" ? pair[[x[11], x[7], x[3]].join("|")] : null;
  };
  const oldTx = new Map(data.tx.map(x => [x.id, x]));
  const accCur = id => (A[id] ? A[id].cur : "BYN");
  for (const x of db.tx) {
    const o = oldTx.get(x.id);
    if (o && same(x, o, FIELDS.tx)) continue;
    const trf = x.type === TRF,
      cur = trf && accCur(x.acc) === "BYN" ? accCur(x.to) : accCur(x.acc),
      foreign = cur === accCur(x.acc) ? Math.abs(x.amt) : x.toAmt;
    const row: any = {
      DO_TYPE: trf ? "3" : x.type === ADJ ? (x.amt < 0 ? "8" : "7") : String(x.type),
      WDATE: x.date,
      ZDATE: String(x.t),
      ZMONEY: str(Math.abs(x.byn)),
      IN_ZMONEY: str(foreign),
      AMOUNT_ACCOUNT: Math.abs(x.amt) / 100,
      currencyUid: curUid[cur] || "BYN_BYN",
      assetUid: x.acc,
      toAssetUid: trf ? x.to : "",
      ctgUid: trf ? "" : x.type === ADJ ? "-4" : x.cat || "",
      UTIME: now,
      IS_DEL: 0,
    };
    if (!o || o.note !== x.note) row.ZCONTENT = x.note;
    if (!o || (o.desc || "") !== (x.desc || "")) row.ZDATA = x.desc || "";
    if (String((o && o.tags) || "") !== String(x.tags || "")) retag(x.id, x.tags, !!o);
    const blank = {
      CARDDIVIDMONTH: "0",
      CARD_DIVIDE_MONTH_STR: "",
      cardDivideUid: "",
      SMS_RDATE: "",
      MARK: 0,
      syncVersion: 0,
      isSynced: 0,
    };
    const old_ = rows[x.id],
      mate = partner(x.id),
      link = trf ? (old_ && old_[11]) || uid() : "";
    row.txUidTrans = link;
    if (o) update("INOUTCOME", row, x.id);
    else insert("INOUTCOME", { ...blank, ...row, uid: x.id });
    if (trf) {
      const back = {
        ...row,
        DO_TYPE: "4",
        assetUid: x.to,
        toAssetUid: x.acc,
        AMOUNT_ACCOUNT: x.toAmt / 100,
      };
      if (mate) update("INOUTCOME", back, mate[0]);
      else
        insert("INOUTCOME", {
          ZCONTENT: x.note,
          ZDATA: x.desc || "",
          ...blank,
          ...back,
          uid: uid(),
        });
    } else if (mate) update("INOUTCOME", { IS_DEL: 1, UTIME: now }, mate[0]);
  }
  const txIds = new Set(db.tx.map(x => x.id));
  for (const o of data.tx)
    if (!txIds.has(o.id)) {
      update("INOUTCOME", { IS_DEL: 1, UTIME: now }, o.id);
      const m = partner(o.id);
      if (m) update("INOUTCOME", { IS_DEL: 1, UTIME: now }, m[0]);
    }
  return ops;
}
/* Money Manager keeps a budget as one amount per category and month: write this month and the
   eleven after it, with planned purchases included in their month. */
export function budgetOps(raw, data, op, insert, now) {
  const first = pkey(today),
    months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(+first.slice(0, 4), +first.slice(5) - 1 + i, 1);
      return d.getFullYear() + "-" + pad(d.getMonth() + 1);
    });
  const limits = months.map(late.budgetFor);
  const keys = new Set([...limits.flatMap(Object.keys), ...Object.keys(data.budgets)]);
  for (const k of keys) {
    const total = k === "total";
    if (!total && !C[k]) continue;
    const found = (raw.budgetRows || []).filter(r =>
        total ? r[2] === "1" : r[2] !== "1" && r[1] === k
      ),
      row = found.find(r => r[3] !== "1") || found[0];
    if (!row && !limits.some(l => l[k])) continue;
    const id = row ? row[0] : total ? "_1_1_0_6" : k + "_1_0_0_6";
    if (!row)
      insert("BUDGET", {
        DO_TYPE: 1,
        PERIOD_TYPE: 6,
        IS_TOTAL: total ? 1 : 0,
        IS_DEL: 0,
        TRANSFER_TYPE: 0,
        ORDER_SEQ: 100,
        MODIFY_DATE: now,
        uid: id,
        targetUid: total ? "" : k,
        isSynced: 0,
      });
    else if (row[3] === "1") op("update BUDGET set IS_DEL=0,MODIFY_DATE=? where uid=?", now, id);
    months.forEach((m, i) => {
      const period = +m.replace("-", ""),
        amount = (limits[i][k] || 0) / 100;
      op(
        "update BUDGET_AMOUNT set AMOUNT=?,IS_DEL=0,MODIFY_DATE=? where budgetUid=? and BUDGET_PERIOD=?",
        amount,
        now,
        id,
        period
      );
      op(
        "insert into BUDGET_AMOUNT (UID,IS_DEL,AMOUNT,BUDGET_PERIOD,MODIFY_DATE,budgetUid,isSynced) select ?,0,?,?,?,?,0 where not exists(select 1 from BUDGET_AMOUNT where budgetUid=? and BUDGET_PERIOD=?)",
        id + "_" + period,
        amount,
        period,
        now,
        id,
        id,
        period
      );
    });
  }
}
export function exportMm() {
  if (needsBase())
    return dialog(
      T(
        "Сначала укажите файл Money Manager, из которого взяты данные: «Загрузить копию» → этот файл. Без него бэкап получится неполным."
      )
    );
  if (!native || !native.exportBackup) return notify(T("Только на телефоне"));
  try {
    const d = new Date();
    native.exportBackup(
      "MM" +
        pad(d.getDate()) +
        "-" +
        pad(d.getMonth() + 1) +
        "-" +
        String(d.getFullYear()).slice(2) +
        "-" +
        pad(d.getHours()) +
        pad(d.getMinutes()) +
        pad(d.getSeconds()) +
        ".mmbak",
      JSON.stringify(backupOps())
    );
  } catch (e) {
    notify(T("Не получилось создать бэкап: ") + errorText(e));
  }
}
