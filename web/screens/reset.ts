import { provide } from "../late";
import { N, T } from "../i18n";
import { native } from "../core/util";
import { db, index, setDb, today } from "../core/model";
import { card, confirmBox, el, switchRow } from "../ui/dom";
import { emptyDb, save, setLegacyJson, setSaved, setStorageBroken } from "../data/storage";
import { exportFile } from "../data/moneymanager";
import { clearChat } from "../data/assistant";
import { paidSums } from "../core/accountplans";
import { rules } from "../core/recurring";

provide({
  get resetScreen() {
    return resetScreen;
  },
});

/* Three kinds of reset. All of them start the app again, so nothing stale stays on screen. */
export const SETTING_KEYS = [
  "lang",
  "dark",
  "black",
  "hue",
  "ui",
  "startDay",
  "homeFirst",
  "widgets",
  "layout",
  "favs",
  "swipe",
  "rtab",
  "lastAcc",
  "loan",
  "nav",
  "calAccs",
  "capView",
  "capAccs",
  "capMonth",
  "accTap",
  "pc",
  "hide",
  "model",
];
export const restart = () => setTimeout(() => location.reload(), 50);
export function dropCharts() {
  db.custom = [];
  db.favs = (db.favs || []).filter(id => !String(id).startsWith("c:"));
}

/* settings go back to default; records, accounts, categories, budgets and rates stay */
export function resetSettings(charts) {
  for (const k of SETTING_KEYS) delete db[k];
  db.cats.forEach(c => delete c.ord);
  if (charts) dropCharts();
  save();
  restart();
}
/* What was paid stays paid when the records go: the marks stop pointing at records, and are not
   taken for payments whose record was deleted by mistake. */
export function keepPaidMarks() {
  const byId = new Map(db.tx.map(x => [x.id, x]));
  for (const r of rules())
    for (const d of Object.values(r.occ))
      if (d.status === "completed" && d.tx && byId.has(d.tx)) d.tx = "";
  for (const a of db.accounts) {
    for (const p of a.parts || []) {
      const got = paidSums(p, byId);
      for (const [k, mark] of Object.entries(p.paid || {}))
        if (mark && got[k] !== undefined) {
          p.paid![k] = "";
          (p.sums ||= {})[k] = got[k];
        }
    }
    const marks = a.deposit?.got || {};
    for (const [day, mark] of Object.entries(marks)) if (byId.has(String(mark))) marks[day] = "";
  }
}

/* every record goes, the rest stays; so do the copies the app kept of the old records */
export function resetRecords(charts) {
  keepPaidMarks();
  db.tx = [];
  db.fromMm = false;
  delete db.cdc;
  clearChat();
  /* no delta must tell another phone to delete everything */
  if (charts) dropCharts();
  if (native) native.forget(false);
  index();
  save();
  if (native) native.compact();
  restart();
}
/* like a fresh installation */
export function resetAll() {
  if (native) native.forget(true);
  else localStorage.removeItem("talers");
  setSaved({ tx: new Map(), accounts: "", cats: "", meta: {} });
  setLegacyJson(false);
  setStorageBroken(false);
  setDb(emptyDb(N("Наличные")));
  save();
  restart();
}

export function resetScreen(v) {
  const block = (title, about, charts, label, question, run) => {
    let drop = false;
    return card(
      el("h2", {}, title),
      el("small", { style: "display:block;margin-bottom:8px" }, about),
      charts
        ? switchRow(
            T("Удалить свои графики"),
            T("Графики, созданные в конструкторе"),
            false,
            on => (drop = on)
          )
        : null,
      el(
        "button",
        { class: "sec out", onclick: () => confirmBox(question, () => run(drop)) },
        label
      )
    );
  };
  v.append(
    card(
      el("small", {}, T("Отменить сброс нельзя. Файлы, которые вы сохраняли сами, не удаляются.")),
      el(
        "button",
        {
          class: "main",
          style: "margin-top:10px",
          onclick: () => exportFile("talers-" + today + ".json", JSON.stringify(db)),
        },
        T("Сначала сохранить копию")
      )
    ),
    block(
      T("Удалить только записи"),
      T("Удалятся все операции. Счета, категории, бюджеты и настройки останутся."),
      true,
      T("Удалить записи"),
      T("Удалить все записи без возможности восстановления?") + " (" + db.tx.length + ")",
      resetRecords
    ),
    block(
      T("Сбросить настройки"),
      T(
        "Язык, оформление, экраны, виджеты, свайпы и порядок категорий станут как вначале. Данные останутся."
      ),
      true,
      T("Сбросить настройки"),
      T("Вернуть все настройки к начальным?"),
      resetSettings
    ),
    block(
      T("Полный сброс"),
      T("Удалятся все данные и настройки. Приложение станет как после установки."),
      false,
      T("Удалить всё"),
      T("Удалить все данные и настройки?"),
      () => setTimeout(() => confirmBox(T("Точно удалить всё? Это нельзя отменить."), resetAll))
    )
  );
}
