import { DICT, T } from "../i18n";
import { $ } from "../core/util";
import { S, db } from "../core/model";
import { confirmBox, el, icon, setSheet, sheet } from "../ui/dom";
import { STYLES, applyTheme, setApplyTheme, styleId } from "../ui/theme";
import { save } from "../data/storage";
import { openEntry } from "../screens/records";
import { chartInfo } from "../screens/stats-catalog";
import { NAV, goNav, navCurrent, setNavBar } from "../ui/nav";
import { draw, goBack, setDraw } from "../main";
import { pcField, pcSet, pcs, setPcOpen } from "./filters";
import { pcOpenDrop, pcSel, setPcOpenDrop } from "./drop";
import { pcDestroy } from "./board";
import { setPcPeriod } from "./table";

/* A wide screen: the menu at the side, wide pages and the computer's own settings. */
document.body.classList.add("pc");
export const SIDE = [
  ["board", "Обзор", "chart"],
  ["home"],
  ["records"],
  ["cal"],
  ["stats"],
  ["budget"],
  ["accounts"],
  ["search"],
  ["marks"],
  ["settings"],
];

setNavBar(function () {
  const current =
    S.tab === "board"
      ? "board"
      : S.tab === "settings"
        ? "settings"
        : S.tab === "marks"
          ? "marks"
          : navCurrent();
  const items = SIDE.map(([k, name, glyph]) => {
    const title = name ? T(name) : k === "settings" ? T("Настройки") : NAV[k][0],
      pic = glyph || (k === "settings" ? "gear" : NAV[k][1]);
    return el(
      "button",
      { class: current === k ? "sel" : "", title, onclick: () => pcGo(k) },
      icon(pic),
      el("span", {}, title)
    );
  });
  $("tabs").replaceChildren(
    el("b", { class: "brand" }, "Talers"),
    el(
      "button",
      { class: "plus", title: T("Новая запись") + " (N)", onclick: () => openEntry(null) },
      icon("plus"),
      el("span", {}, T("Новая запись"))
    ),
    ...items
  );
});
export function pcGo(k) {
  if (k === "board") {
    S.tab = "board";
    S.open = "";
    S.edited = "";
    draw();
  } else if (k === "settings") {
    S.tab = "settings";
    S.edited = "";
    draw();
  } else if (k === "search" && pcs().table) {
    S.tab = "records";
    S.sub = "days";
    setPcPeriod("all");
    draw();
    document.querySelector(".pc-q")?.focus();
  } else goNav(k);
}

/* the look on this computer: applied over the phone's choice, which stays untouched */
export const phoneTheme = applyTheme;
setApplyTheme(function () {
  const s = pcs(),
    keep = { dark: db.dark, black: db.black, ui: db.ui };
  if (s.theme !== "phone") {
    db.dark = s.theme !== "light";
    db.black = s.theme === "black";
  }
  db.ui = { ...db.ui, dense: s.dense, text: 100 };
  if (s.style !== "phone" && s.style !== styleId()) {
    const d = STYLES[s.style];
    db.ui = { ...(d[2] || {}), dense: s.dense, text: 100 };
    if (s.theme === "phone") db.dark = d[1];
  }
  phoneTheme();
  if (s.style !== "phone") document.body.dataset.style = s.style;
  for (const [k, v] of Object.entries(keep))
    if (v === undefined) delete db[k];
    else db[k] = v;
  document.documentElement.style.zoom = String(s.scale / 100);
  document.body.dataset.side = s.side;
  document.body.dataset.width = s.width;
});
export function pcSettingsCard() {
  const s = pcs(),
    set = k => v => {
      pcSet(k, ["scale", "chartH"].includes(k) ? +v : k === "table" ? v === "1" : v);
      applyTheme();
      draw();
    };
  const pick = (name, key, options) =>
    pcField(
      name,
      pcSel(key === "table" ? (s.table ? "1" : "0") : String(s[key]), options, set(key))
    );
  return el(
    "div",
    { class: "card pc-own" },
    el("h2", {}, "💻 " + T("Этот компьютер")),
    el("small", {}, T("Эти настройки действуют только в браузере, телефон они не меняют.")),
    el(
      "div",
      { class: "pc-grid" },
      pick(T("Тема"), "theme", [
        ["phone", T("Как на телефоне")],
        ["light", T("Светлая")],
        ["dark", T("Тёмная")],
        ["black", T("Чёрная")],
      ]),
      pick(T("Стиль"), "style", [
        ["phone", T("Как на телефоне")],
        ...Object.entries(STYLES).map(([k, x]) => [k, T(x[0])]),
      ]),
      pick(T("Плотность"), "dense", [
        ["yes", T("Компактно")],
        ["no", T("Просторно")],
      ]),
      pick(T("Масштаб"), "scale", [
        ["80", "80%"],
        ["90", "90%"],
        ["100", "100%"],
        ["110", "110%"],
        ["125", "125%"],
      ]),
      pick(T("Ширина страницы"), "width", [
        ["full", T("На весь экран")],
        ["wide", "1600 px"],
        ["mid", "1200 px"],
      ]),
      pick(T("Боковое меню"), "side", [
        ["full", T("С названиями")],
        ["icons", T("Только значки")],
      ]),
      pick(T("Открывать сначала"), "start", [
        ["board", T("Обзор")],
        ["home", T("Главная")],
        ["records", T("Записи")],
      ]),
      pick(T("Записи показывать"), "table", [
        ["1", T("Таблицей")],
        ["0", T("Как на телефоне")],
      ]),
      pick(T("Графиков в ряд на обзоре"), "cols", [
        ["auto", T("По ширине экрана")],
        ["1", "1"],
        ["2", "2"],
        ["3", "3"],
        ["4", "4"],
        ["5", "5"],
      ]),
      pick(T("Высота графиков на обзоре"), "chartH", [
        ["220", T("Низкие")],
        ["280", T("Средние")],
        ["380", T("Высокие")],
      ])
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () =>
          confirmBox(
            T("Вернуть настройки компьютера? Свои графики и фильтры будут удалены."),
            () => {
              delete db.pc;
              save();
              applyTheme();
              draw();
            }
          ),
      },
      T("Сбросить настройки компьютера")
    )
  );
}
/* phone-only rows make no sense here */
export function pcTrimSettings(v) {
  const phoneOnly = ["Оформление", "Нижнее меню", "Свайпы по записям"].map(n => T(n));
  for (const row of [...v.querySelectorAll(".row")])
    if (phoneOnly.some(n => row.textContent.includes(n))) {
      const card = row.closest(".card");
      row.remove();
      if (card && !card.textContent.trim()) {
        const head = card.previousElementSibling;
        if (head?.classList.contains("section")) head.remove();
        card.remove();
      }
    }
}
/* two columns where a page is a long single one on the phone */
export function pcSplit(v, left) {
  const kids = [...v.children],
    a = el("div", { class: "pc-col" }),
    b = el("div", { class: "pc-col" });
  for (const n of kids) (left(n) ? a : b).append(n);
  if (a.children.length && b.children.length) v.append(el("div", { class: "pc-split" }, a, b));
  else v.append(...kids);
}
export const phoneDraw = draw;
setDraw(function () {
  pcDestroy();
  setPcOpenDrop(null);
  /* the charts page always shows a chart beside its list */
  if (S.tab === "stats" && !S.open) S.open = S.chart = chartInfo(S.chart) ? S.chart : "donut";
  phoneDraw();
  const v = $("view"),
    b = document.body;
  b.dataset.screen = S.tab;
  b.dataset.sub = S.tab === "records" ? S.sub : "";
  b.dataset.edited = S.tab === "settings" ? S.edited || "" : "";
  $("tabs").hidden = false;
  if (S.tab === "board" || (S.tab === "records" && S.sub === "days" && pcs().table))
    $("period").hidden = true;
  if (S.tab === "settings" && !S.edited) {
    pcTrimSettings(v);
    v.prepend(pcSettingsCard());
  }
  if (S.tab === "add")
    pcSplit(
      v,
      n => n.querySelector(".cats") || n.classList.contains("cats") || n.classList.contains("seg")
    );
  if (S.tab === "records" && (S.sub === "cal" || S.sub === "months"))
    pcSplit(v, n => n.matches(".tot-row,.cal,.seg,.pc-views"));
});
export const phoneSheet = sheet;
setSheet(function (...a) {
  $("sheet").classList.remove("wide");
  phoneSheet(...a);
});

/* the keyboard: N for a new record, / for search, and the amount keypad */
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if (pcOpenDrop) {
      setPcOpen("");
      pcOpenDrop.close();
    } else if (!$("pop").hidden || !$("shade").hidden) goBack();
    return;
  }
  const typing = e.target.closest("input,textarea,.dd"),
    modal = !$("shade").hidden || !$("pop").hidden || !$("lock").hidden;
  if (!typing && !modal && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.code === "KeyN") {
      e.preventDefault();
      return openEntry(null);
    }
    if (e.key === "/") {
      e.preventDefault();
      return pcGo("search");
    }
  }
  if ($("shade").hidden || !$("sheet").querySelector(".calc")) return;
  const want =
    { "/": "÷", "*": "×", "-": "−", ".": ",", Backspace: "⌫", Delete: "AC" }[e.key] || e.key;
  const button =
    e.key === "Enter"
      ? $("sheet").querySelector(".calc .done")
      : [...$("sheet").querySelectorAll(".calc button")].find(b => b.textContent === want);
  if (button) {
    e.preventDefault();
    button.click();
  }
});
export let pcResize;
window.addEventListener("resize", () => {
  clearTimeout(pcResize);
  pcResize = setTimeout(() => {
    if (S.tab === "board" && $("shade").hidden) draw();
  }, 250);
});
Object.assign(DICT, {
  "Этот компьютер": ["This computer", "Гэты камп'ютар"],
  "Эти настройки действуют только в браузере, телефон они не меняют.": [
    "These apply in the browser only and do not change the phone.",
    "Гэтыя налады дзейнічаюць толькі ў браўзеры, тэлефон яны не мяняюць.",
  ],
  "Как на телефоне": ["As on the phone", "Як на тэлефоне"],
  Масштаб: ["Zoom", "Маштаб"],
  "Ширина страницы": ["Page width", "Шырыня старонкі"],
  "На весь экран": ["Full screen", "На ўвесь экран"],
  "Боковое меню": ["Side menu", "Бакавое меню"],
  "С названиями": ["With names", "З назвамі"],
  "Только значки": ["Icons only", "Толькі значкі"],
  "Открывать сначала": ["Open first", "Адкрываць спачатку"],
  "Записи показывать": ["Show records", "Паказваць запісы"],
  Таблицей: ["As a table", "Табліцай"],
  "Графиков в ряд на обзоре": ["Charts in a row", "Графікаў у радок"],
  "По ширине экрана": ["By screen width", "Па шырыні экрана"],
  "Высота графиков на обзоре": ["Chart height", "Вышыня графікаў"],
  Низкие: ["Low", "Нізкія"],
  Высокие: ["Tall", "Высокія"],
  "Вернуть настройки компьютера? Свои графики и фильтры будут удалены.": [
    "Reset this computer's settings? Own charts and filters will be deleted.",
    "Вярнуць налады камп'ютара? Свае графікі і фільтры будуць выдалены.",
  ],
  "Сбросить настройки компьютера": ["Reset computer settings", "Скінуць налады камп'ютара"],
});
applyTheme();
S.tab = pcs().start;
if (S.tab === "records") S.sub = "days";
draw();
