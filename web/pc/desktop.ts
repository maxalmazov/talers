import { N, T } from "../i18n";
import { $ } from "../core/util";
import { S, db } from "../core/model";
import { confirmBox, dismissSheet, el, icon, setSheet, sheet } from "../ui/dom";
import { STYLES, applyTheme, setApplyTheme, styleId } from "../ui/theme";
import { save } from "../data/storage";
import { openEntry } from "../screens/records";
import { chartInfo } from "../screens/stats-catalog";
import { goNav, navCurrent, setNavBar } from "../ui/nav";
import { goalForm } from "../screens/goals";
import { loanForm } from "../screens/loans";
import { ruleForm } from "../screens/payments";
import { draw, goBack, setDraw } from "../main";
import { pcField, pcSet, pcs, setPcOpen } from "./filters";
import { pcOpenDrop, pcSel, setPcOpenDrop } from "./drop";
import { pcDestroy, pcEditor } from "./board";
import { setPcPeriod, tableKey } from "./table";
import { logout, saveMark } from "./connection";
import { closePanel, panelKey, redrawPanel } from "./panel";
import { entryPanel } from "./entry-panel";
import { shownRecord } from "./details-panel";
import { CTRL, closePalette, openPalette, paletteOpen, setGo, showKeys } from "./palette";
import { SIDE, sectionIcon, sectionName } from "./sections";

/* A wide screen: the menu at the side, the bar at the top, wide pages and the computer's own settings. */
document.body.classList.add("pc");
const scale = () => pcs().scale / 100;
/* names in the menu while there is room for them */
const narrow = () => innerWidth / scale() < 1100;
const current = () =>
  S.tab === "settings"
    ? S.edited === "cats"
      ? "cats"
      : "settings"
    : S.tab === "board" || S.tab === "marks"
      ? S.tab
      : S.tab === "stats" && S.open === "budget_screen"
        ? "budget"
        : S.tab === "records" && pcs().table
          ? S.sub === "days"
            ? "records"
            : "cal"
          : navCurrent();

setNavBar(function () {
  const now = current(),
    icons = document.body.dataset.side === "icons";
  const item = (k: string) => {
    const b = el(
      "button",
      { class: now === k ? "sel" : "", title: sectionName(k), onclick: () => pcGo(k) },
      icon(sectionIcon(k)),
      el("span", {}, sectionName(k))
    );
    b.dataset.nav = k;
    if (now === k) b.setAttribute("aria-current", "page");
    return b;
  };
  const nav = $("tabs"),
    y = nav.scrollTop;
  nav.setAttribute("aria-label", T("Разделы"));
  nav.replaceChildren(
    el("b", { class: "brand" }, el("i", {}, "T"), el("span", {}, "Talers")),
    el(
      "button",
      { class: "plus", title: T("Новая запись") + " (N)", onclick: () => openEntry(null) },
      icon("plus"),
      el("span", {}, T("Новая запись")),
      el("kbd", {}, "N")
    ),
    ...SIDE.flatMap(([title, l]) => [
      title ? el("small", { class: "nav-group" }, T(title)) : null,
      ...l.map(item),
    ]).filter(Boolean),
    el(
      "button",
      { class: "leave", title: T("Выйти"), onclick: logout },
      icon("exit"),
      el("span", {}, T("Выйти"))
    ),
    ...(narrow()
      ? []
      : [
          el(
            "button",
            {
              class: "fold",
              title: icons ? T("Развернуть меню") : T("Свернуть меню"),
              onclick: () => {
                pcSet("side", icons ? "full" : "icons");
                applyTheme();
                draw();
              },
            },
            icon("fold"),
            el("span", {}, T("Свернуть меню"))
          ),
        ])
  );
  nav.scrollTop = y;
  topBar();
});

/* the bar at the top: where we are, search, what is saved, the page's main action */
const search = el(
    "button",
    {
      id: "pc-search",
      type: "button",
      title: CTRL + " + K",
      onclick: () => openPalette(),
    },
    icon("search"),
    el("span", {}, T("Найти или выполнить…")),
    el("kbd", {}, CTRL + " K")
  ),
  act = el("button", { id: "pc-do", type: "button", class: "main" }),
  help = el(
    "button",
    {
      id: "pc-help",
      type: "button",
      class: "icon",
      title: T("Горячие клавиши") + " (?)",
      ariaLabel: T("Горячие клавиши"),
      onclick: () => showKeys(),
    },
    "?"
  );
$("eye").before(search, saveMark);
$("gear").after(help, act);
const ACTIONS: Record<string, [string, () => void]> = {
  board: [N("Добавить график"), () => pcEditor()],
  goals: [N("Новая цель"), () => goalForm()],
  loans: [N("Новый кредит"), () => loanForm()],
  payments: [N("Регулярный платёж"), () => ruleForm()],
};
function topBar() {
  /* a new record has its button in the menu, on every page */
  const [name, run] = ACTIONS[current()] || ["", null];
  act.hidden = !run;
  act.textContent = name && "＋ " + T(name);
  act.onclick = run;
}
export function pcGo(k) {
  /* details belong to the page they were opened from; a form that is being filled in stays */
  if (/^(tx|acc):/.test(panelKey())) closePanel();
  if (k === "board") {
    S.tab = "board";
    S.open = "";
    S.edited = "";
    draw();
  } else if (k === "settings" || k === "cats") {
    S.tab = "settings";
    S.edited = k === "cats" ? "cats" : "";
    draw();
  } else if (k === "search" && pcs().table) {
    S.tab = "records";
    S.sub = "days";
    setPcPeriod("all");
    draw();
    document.querySelector<HTMLInputElement>(".pc-q")?.focus();
  } else {
    /* the table and the calendar each have their own place in the menu */
    if (k === "records" && pcs().table) S.sub = "days";
    if (k === "goals") S.goal = "";
    if (k === "loans") S.loan = "";
    goNav(k);
  }
}
setGo(pcGo);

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
  document.documentElement.style.setProperty("--pcz", String(s.scale / 100));
  document.body.dataset.side = narrow() ? "icons" : s.side;
  document.body.dataset.width = s.width;
  document.body.dataset.sums = s.dense;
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
        ...Object.entries(STYLES).map(([k, x]) => [k, T(x[0] as string)]),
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
  const phoneOnly = [N("Оформление"), N("Нижнее меню"), N("Свайпы по записям")].map(n => T(n));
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
  /* the menu is always there: "back" only leads out of something opened inside a section */
  $("back").hidden = !(
    (S.tab === "goals" && S.goal) ||
    (S.tab === "loans" && S.loan) ||
    S.tab === "chat" ||
    (S.tab === "settings" && S.edited && S.edited !== "cats") ||
    (S.tab === "stats" && S.open === "builder")
  );
  if (S.tab === "board" || (S.tab === "records" && S.sub === "days" && pcs().table))
    $("period").hidden = true;
  if (S.tab === "settings" && !S.edited) {
    pcTrimSettings(v);
    v.prepend(pcSettingsCard());
  }
  if (S.tab === "records" && (S.sub === "cal" || S.sub === "months"))
    pcSplit(v, n => n.matches(".pc-views,.cal,:has(.cal)"));
  if (S.tab === "payments") paymentColumns(v);
  if (S.tab === "loans" && S.loan) sectionColumns(v);
  if (S.tab === "goals" && S.goal) sectionColumns(v);
  redrawPanel();
});
/* payments: the calendar or the list at the left, what it adds up to at the right */
function paymentColumns(v: HTMLElement) {
  if (S.payView === "forecast" || S.payView === "rules") return;
  const seg = v.querySelector(":scope > .seg");
  pcSplit(v, n => n === seg || n.matches(":has(.pay-cal,.pay-week,.pay-row)"));
}
/* a page of titled parts: the first at the left, the tables at the right */
function sectionColumns(v: HTMLElement) {
  const parts: HTMLElement[][] = [[]];
  for (const n of [...v.children] as HTMLElement[]) {
    if (n.classList.contains("section") && parts.at(-1).length) parts.push([]);
    parts.at(-1).push(n);
  }
  if (parts.length < 2) return;
  const left = el("div", { class: "pc-col" }, ...parts[0]),
    right = el("div", { class: "pc-col" });
  parts.slice(1).forEach(p => {
    const wide = p.some(n => n.querySelector(".plan-table:not(.paid-table)"));
    (wide ? right : left).append(...p);
  });
  if (!right.children.length) right.append(...parts.slice(1).flat());
  v.append(el("div", { class: "pc-split even" }, left, right));
}
/* windows open at the right edge like the panel; only what needs the room is in the middle */
export const phoneSheet = sheet;
setSheet(function (title, ...nodes) {
  const s = $("sheet"),
    before = $("shade").hidden ? (document.activeElement as HTMLElement) : null;
  s.classList.remove("wide");
  closePalette();
  phoneSheet(title, ...nodes);
  s.setAttribute("role", "dialog");
  s.setAttribute("aria-modal", "true");
  s.setAttribute("aria-label", title);
  s.querySelector("h2")?.after(
    el(
      "button",
      {
        type: "button",
        class: "tool sheet-x",
        title: T("Закрыть") + " (Esc)",
        ariaLabel: T("Закрыть"),
        onclick: () => dismissSheet(),
      },
      "✕"
    )
  );
  if (before) sheetFrom = before;
  s.tabIndex = -1;
  if (!s.contains(document.activeElement)) s.focus({ preventScroll: true });
});
let sheetFrom: HTMLElement | null = null;
new MutationObserver(() => {
  if (!$("shade").hidden) return;
  if (sheetFrom?.isConnected) sheetFrom.focus({ preventScroll: true });
  sheetFrom = null;
}).observe($("shade"), { attributes: true, attributeFilter: ["hidden"] });

/*
 * The keyboard. Single letters only when nothing is being typed and no window is open; the
 * browser's own combinations are left alone except Ctrl+K and, in the records table, Ctrl+A.
 */
document.addEventListener("keydown", e => {
  const strong = e.ctrlKey || e.metaKey,
    t = e.target as HTMLElement;
  if (strong && !e.altKey && !e.shiftKey && e.code === "KeyK") {
    e.preventDefault();
    if (!$("lock").hidden) return;
    return void (closePalette() || openPalette());
  }
  if (e.key === "Escape") {
    if (closePalette()) return e.preventDefault();
    if (pcOpenDrop) {
      setPcOpen("");
      return pcOpenDrop.close();
    }
    if (!$("pop").hidden || !$("shade").hidden) return void goBack();
    if (closePanel()) return;
    if (t.closest?.("input,textarea")) return t.blur();
    tableKey(e);
    return;
  }
  const typing = !!t.closest?.("input:not([type=checkbox]),textarea,.dd,[contenteditable]"),
    modal = !$("shade").hidden || !$("pop").hidden || !$("lock").hidden || paletteOpen();
  if (!typing && !modal) {
    if (t.closest?.("button,a,summary") && (e.key === "Enter" || e.key === " ")) return;
    if (tableKey(e)) return e.preventDefault();
    if (!strong && !e.altKey) {
      if (e.code === "KeyN" && !e.shiftKey) {
        e.preventDefault();
        return openEntry(null);
      }
      if (e.key === "?" || (e.shiftKey && e.code === "Slash")) {
        e.preventDefault();
        return showKeys();
      }
      if (e.key === "/" || e.code === "Slash") {
        e.preventDefault();
        const q = document.querySelector<HTMLInputElement>(".pc-q");
        if (S.tab === "records" && q) return q.focus();
        return pcGo("search");
      }
      if (e.code === "KeyE" && shownRecord()) {
        e.preventDefault();
        return entryPanel(shownRecord());
      }
    }
  }
  keypad(e);
});
/* the amount keypad still opens in a few windows: it takes the keyboard's digits */
function keypad(e: KeyboardEvent) {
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
}
export let pcResize;
window.addEventListener("resize", () => {
  clearTimeout(pcResize);
  pcResize = setTimeout(() => {
    const side = document.body.dataset.side;
    applyTheme();
    if ((S.tab === "board" || side !== document.body.dataset.side) && $("shade").hidden) draw();
  }, 250);
});
applyTheme();
S.tab = pcs().start;
if (S.tab === "records") S.sub = "days";
draw();
