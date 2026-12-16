import { late, provide } from "../late";
import { DICT, T } from "../i18n";
import { EXP, INC, native, uid } from "../core/util";
import { db, setDb } from "../core/model";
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
export let saved = { tx: new Map(), accounts: "", cats: "", meta: {} };

export function changesSince(d) {
  const next = {
    tx: new Map(),
    accounts: JSON.stringify(d.accounts),
    cats: JSON.stringify(d.cats),
    meta: {},
  };
  const out = { tx: [], del: [], meta: {}, delMeta: [] };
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
export function writeDb(d) {
  const { out, next } = changesSince(d);
  if (!native.dbWrite(JSON.stringify(out))) return false;
  saved = next;
  return true;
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
  return d;
}
export const totals_ = d =>
  [
    d.tx.length,
    d.accounts.length,
    d.cats.length,
    d.tx.reduce((s, x) => s + x.amt, 0),
    d.tx.reduce((s, x) => s + x.byn, 0),
  ].join();
/* Move data.json of earlier versions into SQLite. The file is only set aside after the
   database has been read back and matches; otherwise the app keeps using the file. */
export function migrate(old) {
  const d = JSON.parse(old);
  d.fromMm = true;
  try {
    if (writeDb(d)) {
      const back = readDb();
      if (back && totals_(back) === totals_(d)) {
        native.oldDataDone();
        return back;
      }
    }
  } catch {
    // ignore: best effort
  }
  native.dbReset();
  saved = { tx: new Map(), accounts: "", cats: "", meta: {} };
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
export function save() {
  if (storageBroken) return;
  cloudDirty = true;
  let ok = true;
  try {
    if (!native) localStorage.setItem("talers", JSON.stringify(db));
    else ok = legacyJson ? native.oldSave(JSON.stringify(db)) : writeDb(db);
  } catch (e) {
    ok = false;
  }
  if (!ok) notify(T("Не удалось сохранить данные"));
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
    setTimeout(() => notify(T("Данные не читаются. Ничего не изменено: напишите разработчику.")));
    return;
  }
  if (!db) {
    setDb(emptyDb());
    save();
  }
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
Object.assign(DICT, {
  Наличные: ["Cash", "Гатоўка"],
  "Данные не читаются. Ничего не изменено: напишите разработчику.": [
    "The data cannot be read. Nothing was changed: contact the developer.",
    "Даныя не чытаюцца. Нічога не зменена: напішыце распрацоўшчыку.",
  ],
  "Сначала укажите файл Money Manager, из которого взяты данные: «Загрузить копию» → этот файл. Без него бэкап получится неполным.":
    [
      "First choose the Money Manager file the data came from: “Load a copy” → that file. Without it the backup would be incomplete.",
      "Спачатку пакажыце файл Money Manager, з якога ўзяты даныя: «Загрузіць копію» → гэты файл. Без яго бэкап будзе няпоўны.",
    ],
  "Это исходный файл: только для синхронизации": [
    "This is the original file: use for sync only",
    "Гэта зыходны файл: толькі для сінхранізацыі",
  ],
  "Файл запомнен. Данные не изменены.": [
    "File remembered. Data unchanged.",
    "Файл запомнены. Даныя не зменены.",
  ],
  "Операций в файле, которых нет в приложении: ": [
    "Records in the file that the app does not have: ",
    "Аперацый у файле, якіх няма ў праграме: ",
  ],
  ". Если это не вы их удалили, выберите другой файл или «Объединить». Всё равно запомнить?": [
    ". If you did not delete them, pick another file or “Merge”. Remember it anyway?",
    ". Калі гэта не вы іх выдалілі, выберыце іншы файл або «Аб'яднаць». Усё роўна запомніць?",
  ],
});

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
