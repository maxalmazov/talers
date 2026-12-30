import { late, provide } from "../late";
import { T } from "../i18n";
import { S, db } from "../core/model";
import { card, el } from "../ui/dom";
import { moved, sortRows } from "../ui/sortable";
import { designSettings } from "../ui/theme";
import { currencySettings } from "../core/currency";
import { oddTransferCard, oneToOneCard } from "./old-rates";
import { save } from "../data/storage";
import { rateSettings } from "../data/rates";
import { driveSection } from "../data/cloud";
import { widgetSheet } from "./home";
import { swipeSettings } from "./records";
import { capitalSettings } from "./capital";
import { accountSettings } from "./accounts-edit";
import { favSettings } from "./stats";
import { manageCategories } from "./categories";

provide({
  get LAYOUTS() {
    return LAYOUTS;
  },
  get blocks() {
    return blocks;
  },
  get layout() {
    return layout;
  },
  get setLayout() {
    return setLayout;
  },
});

/* Screen layouts: which blocks are shown and in what order */
export const LAYOUTS: Record<string, [string, any[]]> = {
  home: [
    T("Главный экран"),
    [
      ["balance", T("Баланс и итоги месяца")],
      ["rates", T("Курсы валют")],
      ["chat", T("Помощник")],
      ["quick", T("Быстрые расходы")],
      ["budget", T("Бюджет месяца")],
      ["week", T("Расходы за 7 дней")],
      ["favs", T("Избранные графики")],
      ["topcats", T("Главные категории месяца")],
      ["recent", T("Последние записи")],
      ["accounts", T("Мои счета"), false],
      ["upcoming", T("Ближайшие платежи")],
      ["goals", T("Цели"), false],
      ["loans", T("Кредиты"), false],
    ],
  ],
  entry: [
    T("Новая запись"),
    [
      ["amount", T("Сумма"), true, true],
      ["category", T("Категория"), true, true],
      ["account", T("Счёт"), true, true],
      ["date", T("Дата")],
      ["note", T("Комментарий")],
      ["desc", T("Описание, теги и фото")],
    ],
  ],
  days: [
    T("Записи по дням"),
    [
      ["account", T("Выбор счёта")],
      ["totals", T("Итоги периода")],
      ["list", T("Список записей"), true, true],
    ],
  ],
  sum: [
    T("Итоги"),
    [
      ["totals", T("Доход и расход")],
      ["compare", T("Сравнение с прошлым периодом")],
      ["budget", T("Бюджет")],
      ["byacc", T("Расходы по счетам")],
    ],
  ],
  stats: [
    T("Графики"),
    [
      ["favs", T("Избранное")],
      ["my", T("Мои графики")],
      ["cat", T("Куда уходят деньги?")],
      ["time", T("Как меняется со временем?")],
      ["days", T("В какие дни я трачу?")],
      ["acc", T("Что на счетах?")],
      ["note", T("На что конкретно?")],
    ],
  ],
  accounts: [
    T("Счета"),
    [
      ["capital", T("Капитал")],
      ["plans", T("Цели и кредиты")],
      ["groups", T("Группы счетов"), true, true],
      ["hidden", T("Скрытые счета")],
    ],
  ],
};
export function layout(s) {
  const def = LAYOUTS[s][1],
    by = Object.fromEntries(def.map(d => [d[0], d])),
    saved = ((db.layout || {})[s] || []).filter(x => by[x[0]]);
  const have = new Set(saved.map(x => x[0]));
  const list = [...saved];
  for (const d of def)
    if (!have.has(d[0])) {
      if (d[0] === "rates")
        list.splice(list.findIndex(x => x[0] === "balance") + 1, 0, [d[0], true]);
      else list.push([d[0], d[2] !== false]);
    }
  return list.map(([id, on]) => ({
    id,
    name: by[id][1],
    locked: !!by[id][3],
    on: on || !!by[id][3],
  }));
}
export function setLayout(s, l) {
  (db.layout ??= {})[s] = l.map(b => [b.id, b.on]);
  save();
}
export function blocks(v, s, render) {
  for (const b of layout(s))
    if (b.on && render[b.id]) {
      const n = render[b.id]();
      if (n) v.append(...[].concat(n).filter(Boolean));
    }
}
export function settings(v) {
  if (S.edited === "navbar") return late.navSettings(v);
  if (S.edited === "general") return late.generalSettings(v);
  if (S.edited === "calendar") return late.calendarSettings(v);
  if (S.edited === "backup") return late.backupSettings(v);
  if (S.edited === "lock") return late.lockSection(v);
  if (S.edited === "drive") return driveSection(v);
  if (S.edited === "pc") return late.pcSection(v);
  if (S.edited === "cats") return manageCategories(v);
  if (S.edited === "favs") return favSettings(v);
  if (S.edited === "swipe") return swipeSettings(v);
  if (S.edited === "accs") {
    const odd = oddTransferCard(true);
    if (odd) v.append(odd);
    return accountSettings(v);
  }
  if (S.edited === "capital") return capitalSettings(v);
  if (S.edited === "rates") return rateSettings(v);
  if (S.edited === "curs") {
    const old = oneToOneCard(true);
    if (old) v.append(old);
    return currencySettings(v);
  }
  if (S.edited === "design") return designSettings(v);
  if (S.edited === "about") return late.aboutScreen(v);
  if (S.edited === "reset") return late.resetScreen(v);
  if (S.edited === "assistant") return late.assistantSettings(v);
  if (!S.edited) return late.settingsHome(v);
  const l = layout(S.edited),
    move = (i, d) => {
      [l[i], l[i + d]] = [l[i + d], l[i]];
      setLayout(S.edited, l);
      late.draw();
    };
  v.append(
    ...[
      S.edited === "accounts" ? late.accountTapCard() : null,
      card(
        el(
          "small",
          { class: "plan-note" },
          T("Удерживайте строку и перетащите её или нажимайте стрелки.")
        ),
        ...sortRows(
          l.map((b, i) =>
            el(
              "div",
              { class: "row item" },
              el("button", {
                class: "switch" + (b.on ? " on" : ""),
                disabled: b.locked,
                style: b.locked ? "opacity:.35" : "",
                onclick: () => {
                  b.on = !b.on;
                  setLayout(S.edited, l);
                  late.draw();
                },
              }),
              el("div", { class: "grow" }, b.name),
              S.edited === "home"
                ? el(
                    "button",
                    {
                      class: "gear",
                      ariaLabel: T("Настройки виджета") + ": " + b.name,
                      onclick: () => widgetSheet(b.id),
                    },
                    "⚙"
                  )
                : null,
              el("button", { class: "move", disabled: i === 0, onclick: () => move(i, -1) }, "↑"),
              el(
                "button",
                { class: "move", disabled: i === l.length - 1, onclick: () => move(i, 1) },
                "↓"
              )
            )
          ),
          (from, to) => {
            setLayout(S.edited, moved(l, from, to));
            late.draw();
          }
        )
      ),
      S.edited === "home"
        ? el(
            "small",
            { style: "display:block;margin:10px 0" },
            T("Долгое нажатие на виджет на главной тоже открывает его настройки.")
          )
        : null,
      el(
        "button",
        {
          class: "sec",
          onclick: () => {
            delete db.layout?.[S.edited];
            if (S.edited === "home") delete db.widgets;
            save();
            late.draw();
          },
        },
        T("Вернуть как было")
      ),
    ].filter(Boolean)
  );
}
