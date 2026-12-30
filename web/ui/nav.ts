import { late, provide } from "../late";
import { T } from "../i18n";
import { $, EXP } from "../core/util";
import { S, db } from "../core/model";
import { card, el, icon, switchRow, toast, unlessChanged } from "./dom";
import { formChanged } from "../screens/entry";
import { save } from "../data/storage";
import { moved, sortable } from "./sortable";
import { openEntry } from "../screens/records";

provide({
  get navSettings() {
    return navSettings;
  },
});

/* The bottom menu: the user chooses what is on it. The round "+" is always in the middle. */
export const NAV_MAX = 4;
export const NAV = {
  home: [
    T("Главная"),
    "home",
    () => {
      S.tab = "home";
    },
  ],
  records: [
    T("Записи"),
    "list",
    () => {
      S.tab = "records";
      if ((S.sub === "cal" && navHas("cal")) || (S.sub === "find" && navHas("search")))
        S.sub = "days";
    },
  ],
  cal: [
    T("Календарь"),
    "cal",
    () => {
      S.tab = "records";
      S.sub = "cal";
    },
  ],
  stats: [
    T("Графики"),
    "chart",
    () => {
      S.tab = "stats";
    },
  ],
  budget: [
    T("Бюджет"),
    "pie",
    () => {
      S.tab = "stats";
      S.open = "budget_screen";
    },
  ],
  accounts: [
    T("Счета"),
    "wallet",
    () => {
      S.tab = "accounts";
    },
  ],
  payments: [
    T("Платежи"),
    "cal",
    () => {
      S.tab = "payments";
    },
  ],
  goals: [
    T("Цели"),
    "target",
    () => {
      S.tab = "goals";
      S.goal = "";
    },
  ],
  loans: [
    T("Кредиты"),
    "loan",
    () => {
      S.tab = "loans";
      S.loan = "";
    },
  ],
  search: [
    T("Поиск"),
    "search",
    () => {
      S.tab = "records";
      S.sub = "find";
    },
  ],
  marks: [
    T("Закладки"),
    "mark",
    () => {
      S.tab = "marks";
    },
  ],
  settings: [
    T("Настройки"),
    "gear",
    () => {
      S.tab = "settings";
      S.edited = "";
    },
  ],
};
/* home stays: the way to the settings is there */
export const navItems = () => {
  const l = (db.nav || ["home", "records", "stats", "accounts"]).filter(k => NAV[k]);
  return l.includes("home") ? l : ["home", ...l];
};
export const navHas = k => navItems().includes(k);
export function navCurrent() {
  if (S.tab === "records")
    return S.sub === "cal" && navHas("cal")
      ? "cal"
      : S.sub === "find" && navHas("search")
        ? "search"
        : "records";
  if (S.tab === "stats") return S.open === "budget_screen" && navHas("budget") ? "budget" : "stats";
  return S.tab;
}
export function goNav(k) {
  if (formChanged())
    return unlessChanged(true, () => {
      S.form = { type: EXP };
      goNav(k);
    });
  S.arrange = false;
  S.open = "";
  S.edit = null;
  S.more = "";
  NAV[k][2]();
  if (S.tab === "records") S.acc = "";
  late.draw();
}
export function navBar() {
  const current = navCurrent(),
    list = navItems();
  const buttons = list.map(k => {
    const b = el(
      "button",
      { class: current === k ? "sel" : "", onclick: () => goNav(k) },
      icon(NAV[k][1]),
      el("span", {}, NAV[k][0])
    );
    b.dataset.nav = k;
    return b;
  });
  buttons.splice(
    Math.ceil(list.length / 2),
    0,
    el(
      "button",
      {
        class: "plus",
        ariaLabel: T("Новая запись"),
        /* from the calendar the new record gets the chosen day */
        onclick: () => {
          S.arrange = false;
          openEntry(
            null,
            S.tab === "records" && S.sub === "cal" && S.day ? { date: S.day } : undefined
          );
        },
      },
      icon("plus")
    )
  );
  $("tabs").replaceChildren(...buttons);
  late.syncDrawerTab();
}
export function navSettings(v) {
  const on = navItems(),
    set = l => {
      db.nav = l;
      save();
      late.draw();
    };
  const move = (i, d) => {
    const l = [...on];
    [l[i], l[i + d]] = [l[i + d], l[i]];
    set(l);
  };
  const rows = on.map((k, i) =>
    el(
      "div",
      { class: "row item" },
      el("div", { class: "grow" }, NAV[k][0]),
      el(
        "button",
        {
          type: "button",
          class: "plus-btn up",
          ariaLabel: T("Выше"),
          disabled: !i,
          onclick: () => move(i, -1),
        },
        "↑"
      ),
      el(
        "button",
        {
          type: "button",
          class: "plus-btn down",
          ariaLabel: T("Ниже"),
          disabled: i === on.length - 1,
          onclick: () => move(i, 1),
        },
        "↓"
      )
    )
  );
  sortable(rows, (from, to) => set(moved(on, from, to)));
  v.append(
    card(
      el(
        "small",
        {},
        T(
          "До четырёх пунктов, кнопка ＋ всегда посередине. «Главная» остаётся: с неё открываются настройки."
        )
      ),
      el(
        "small",
        { class: "plan-note" },
        T("Удерживайте строку и перетащите её или нажимайте стрелки.")
      ),
      ...rows,
      el(
        "small",
        { class: "plan-note" },
        T("Все разделы есть в боковом меню: проведите пальцем от левого края экрана.")
      )
    ),
    card(
      switchRow(
        T("Ярлычок бокового меню"),
        T("Полоска у левого края: нажмите или проведите вправо, чтобы открыть все разделы"),
        db.drawerTab !== false,
        on => {
          db.drawerTab = on;
          save();
          late.draw();
        }
      )
    ),
    card(
      ...Object.keys(NAV)
        .filter(k => k !== "home")
        .map(k =>
          switchRow(NAV[k][0], "", on.includes(k), now => {
            if (now && on.length >= NAV_MAX) {
              toast(T("Не больше четырёх пунктов"));
              return late.draw();
            }
            set(now ? [...on, k] : on.filter(x => x !== k));
          })
        )
    )
  );
}

export function setNavBar(value: typeof navBar) {
  // @ts-expect-error -- the computer page replaces this function
  navBar = value;
}
