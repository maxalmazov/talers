import { provide } from "../late";
import { DICT, T } from "../i18n";
import { native } from "../core/util";
import { db, index, setDb, today } from "../core/model";
import { card, confirmBox, el, switchRow } from "../ui/dom";
import { emptyDb, save, setLegacyJson, setSaved, setStorageBroken } from "../data/storage";
import { exportFile } from "../data/moneymanager";
import { clearChat } from "../data/assistant";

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
/* every record goes, the rest stays; so do the copies the app kept of the old records */
export function resetRecords(charts) {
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
  setDb(emptyDb("Наличные"));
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
Object.assign(DICT, {
  Сброс: ["Reset", "Скід"],
  "Удалить записи, настройки или всё": [
    "Delete records, settings or everything",
    "Выдаліць запісы, налады або ўсё",
  ],
  "Отменить сброс нельзя. Файлы, которые вы сохраняли сами, не удаляются.": [
    "A reset cannot be undone. Files you saved yourself are not deleted.",
    "Скід нельга адмяніць. Файлы, якія вы захоўвалі самі, не выдаляюцца.",
  ],
  "Сначала сохранить копию": ["Save a copy first", "Спачатку захаваць копію"],
  "Удалить свои графики": ["Delete my charts", "Выдаліць свае графікі"],
  "Графики, созданные в конструкторе": [
    "Charts made in the builder",
    "Графікі, створаныя ў канструктары",
  ],
  "Удалить только записи": ["Delete records only", "Выдаліць толькі запісы"],
  "Удалятся все операции. Счета, категории, бюджеты и настройки останутся.": [
    "All records are deleted. Accounts, categories, budgets and settings stay.",
    "Выдаляцца ўсе аперацыі. Рахункі, катэгорыі, бюджэты і налады застануцца.",
  ],
  "Удалить записи": ["Delete records", "Выдаліць запісы"],
  "Удалить все записи без возможности восстановления?": [
    "Delete all records for good?",
    "Выдаліць усе запісы без магчымасці аднаўлення?",
  ],
  "Сбросить настройки": ["Reset settings", "Скінуць налады"],
  "Язык, оформление, экраны, виджеты, свайпы и порядок категорий станут как вначале. Данные останутся.":
    [
      "Language, design, screens, widgets, swipes and category order go back to default. Data stays.",
      "Мова, афармленне, экраны, віджэты, свайпы і парадак катэгорый стануць як напачатку. Даныя застануцца.",
    ],
  "Вернуть все настройки к начальным?": [
    "Restore all settings to default?",
    "Вярнуць усе налады да пачатковых?",
  ],
  "Полный сброс": ["Full reset", "Поўны скід"],
  "Удалятся все данные и настройки. Приложение станет как после установки.": [
    "All data and settings are deleted. The app becomes as just installed.",
    "Выдаляцца ўсе даныя і налады. Праграма стане як пасля ўсталявання.",
  ],
  "Удалить всё": ["Delete everything", "Выдаліць усё"],
  "Удалить все данные и настройки?": [
    "Delete all data and settings?",
    "Выдаліць усе даныя і налады?",
  ],
  "Точно удалить всё? Это нельзя отменить.": [
    "Delete everything for sure? This cannot be undone.",
    "Дакладна выдаліць усё? Гэта нельга адмяніць.",
  ],
});
