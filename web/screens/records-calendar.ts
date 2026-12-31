import { late } from "../late";
import { T } from "../i18n";
import { $, EXP, INC, WD, iso, parseD, ru } from "../core/util";
import { S, amountsHidden, balances, db, money, num, today, shownBalance } from "../core/model";
import { between, pbounds, pkey, shiftAnchor, sum, touches } from "../core/period";
import {
  card,
  closePop,
  closeSheet,
  el,
  icon,
  peek,
  popup,
  sheet,
  slideIn,
  switchRow,
} from "../ui/dom";
import { totals } from "../ui/widgets";
import { save } from "../data/storage";

export function recordList(list, limit) {
  const rows = list.slice().reverse();
  return rows.length ? rows.slice(0, limit).map(late.record) : [el("small", {}, T("Записей нет"))];
}
/* Screens */
export function calendar(v) {
  const popup_ = !window.PC && db.calDay === "popup",
    key = pkey(S.anchor),
    b = pbounds(key),
    list = db.tx.filter(x => between(x, b) && touches(x, S.acc));
  if (!between({ date: S.day }, b)) S.day = between({ date: today }, b) ? today : b[0];
  const short_ = k => {
    if (amountsHidden()) return "•";
    const n = Math.round(k / 100);
    /* a cell of the week grid holds six characters or so */
    for (const [from, unit, letter] of [
      [1e10, 1e9, "B"],
      [1e7, 1e6, "M"],
      [1e5, 1e3, "k"],
    ] as const)
      if (n >= from) return Math.round(n / unit) + letter;
    return String(n);
  };
  const buildGrid = (bb, lst, live) => {
    const g = el("div", { class: "cal" }, ...WD.map(w => el("div", { class: "h" }, w)));
    for (let i = 0; i < (parseD(bb[0]).getDay() + 6) % 7; i++)
      g.append(el("div", { class: "empty" }));
    for (const d = parseD(bb[0]); iso(d) <= bb[1]; d.setDate(d.getDate() + 1)) {
      const k = iso(d),
        l = lst.filter(x => x.date === k),
        i = sum(l, INC),
        e = sum(l, EXP);
      g.append(
        el(
          "div",
          {
            class: (live && S.day === k ? "sel " : "") + (k === today ? "now" : ""),
            onclick: live
              ? () => {
                  S.day = k;
                  late.draw();
                  if (popup_) dayWindow();
                }
              : null,
          },
          el("span", {}, String(d.getDate())),
          i ? el("small", { class: "in" }, "+" + short_(i)) : null,
          e ? el("small", { class: "out" }, "−" + short_(e)) : null
        )
      );
    }
    return g;
  };
  const grid = buildGrid(b, list, true),
    gridWrap = el("div", { class: "peek-wrap cw" }, grid);
  peek(grid, {
    make: d => {
      const bb = pbounds(pkey(shiftAnchor(d)));
      return buildGrid(
        bb,
        db.tx.filter(x => between(x, bb) && touches(x, S.acc)),
        false
      );
    },
    commit: d => {
      S.anchor = shiftAnchor(d);
      late.draw();
    },
  });
  const dayCard = () => {
    const day = list.filter(x => x.date === S.day);
    return card(
      el(
        "div",
        { class: "row" },
        el("h2", {}, ru(S.day)),
        el(
          "div",
          { class: "day-sum" },
          el("b", { class: "in" }, "+" + num(sum(day, INC))),
          el("b", { class: "out" }, "−" + num(sum(day, EXP)))
        )
      ),
      ...recordList(day, 500),
      el(
        "button",
        { class: "sec", onclick: () => late.openEntry(null, { date: S.day }) },
        T("＋ Запись на этот день")
      )
    );
  };
  /* the day's records either under the calendar or in a window over it */
  const shift = (n, still?) => {
    const d = parseD(S.day);
    d.setDate(d.getDate() + n);
    S.day = iso(d);
    if (!between({ date: S.day }, b)) S.anchor = S.day;
    S.reopen = true;
    S.slide = still ? 0 : n;
    late.draw();
  };
  const fixedWin = () => !!db.dayWin && db.dayWin !== "auto";
  const dayPane = k => {
    const day = list.filter(x => x.date === k),
      rows = el("div", { class: "day-list" }, ...recordList(day, 500));
    return el(
      "div",
      { class: "day-pane" + (fixedWin() ? " fixed" : "") },
      el(
        "div",
        { class: "row day-title" },
        el(
          "button",
          { type: "button", class: "link", ariaLabel: T("Вчера"), onclick: () => shift(-1) },
          "‹"
        ),
        el("span", {}, ru(k)),
        el(
          "button",
          { type: "button", class: "link", ariaLabel: T("Завтра"), onclick: () => shift(1) },
          "›"
        )
      ),
      el(
        "div",
        { class: "day-body" },
        el(
          "div",
          { class: "row", style: "justify-content:flex-end;margin-bottom:6px" },
          el(
            "div",
            { class: "day-sum" },
            el("b", { class: "in" }, "+" + num(sum(day, INC))),
            el("b", { class: "out" }, "−" + num(sum(day, EXP)))
          )
        ),
        rows,
        el(
          "button",
          { class: "sec", onclick: () => late.openEntry(null, { date: k }) },
          T("＋ Запись на этот день")
        )
      )
    );
  };
  const dayWindow = () => {
    const pane = dayPane(S.day),
      wrap = el("div", { class: "peek-wrap" }, pane);
    sheet("", wrap);
    $("sheet").firstChild.remove();
    $("sheet").dataset.day = "1";
    ($("sheet") as any)._shift = shift;
    if (S.slide) {
      slideIn(pane, S.slide);
      S.slide = 0;
    }
    const nbDay = d => {
      const x = parseD(S.day);
      x.setDate(x.getDate() + d);
      return iso(x);
    };
    peek(pane, {
      skip: e => !!e.target.closest(".swipe,.item"),
      make: d => dayPane(nbDay(d)),
      commit: d => shift(d, true),
    });
    $("sheet").addEventListener(
      "click",
      e => {
        if (e.target.closest(".item.tap,button.sec")) closeSheet();
      },
      { capture: true, once: true }
    );
  };
  const showTot = db.calTotals !== false,
    pk = v.lastElementChild;
  if (!showTot && pk && pk.classList.contains("pick"))
    v.append(el("div", { class: "tot-row pick-row" }, pk, balanceTip()));
  v.append(
    ...(showTot ? [el("div", { class: "tot-row" }, totals(list), balanceTip())] : []),
    gridWrap,
    ...(popup_ ? [] : [dayCard()])
  );
  if (S.reopen) {
    S.reopen = false;
    if (popup_) dayWindow();
  }
}
export const calAccounts = () => {
  const live = db.accounts.filter(a => !a.gone && !a.hidden);
  return db.calAccs ? live.filter(a => db.calAccs.includes(a.id)) : live;
};
export function chooseCalAccounts() {
  const chosen = new Set(calAccounts().map(a => a.id)),
    bal = balances();
  popup(
    el("h2", {}, T("Какие счета показывать")),
    el(
      "div",
      { class: "choose" },
      ...db.accounts
        .filter(a => !a.gone && !a.hidden)
        .map(a =>
          switchRow(a.name, money(shownBalance(a, bal[a.id]), a.cur), chosen.has(a.id), on => {
            on ? chosen.add(a.id) : chosen.delete(a.id);
            db.calAccs = [...chosen];
            save();
          })
        )
    ),
    el(
      "button",
      {
        type: "button",
        class: "main",
        onclick: () => {
          closePop();
          late.draw();
        },
      },
      T("Готово")
    )
  );
}
export function balanceTip() {
  const bal = S.balTip ? balances() : null,
    shown = S.balTip ? calAccounts() : [];
  return el(
    "div",
    { class: "bal-wrap" },
    el(
      "button",
      {
        type: "button",
        class: "icon bal-btn" + (S.balTip ? " on" : ""),
        ariaLabel: T("Балансы счетов"),
        onclick: () => {
          S.balTip = !S.balTip;
          late.draw();
        },
      },
      icon("wallet")
    ),
    S.balTip
      ? el(
          "div",
          { class: "bal-tip" },
          el(
            "div",
            { class: "row" },
            el("b", {}, T("Балансы счетов")),
            el(
              "button",
              {
                type: "button",
                class: "bal-gear",
                ariaLabel: T("Какие счета показывать"),
                onclick: chooseCalAccounts,
              },
              icon("gear")
            )
          ),
          ...(shown.length
            ? shown.map(a =>
                el(
                  "div",
                  { class: "row line" },
                  el("span", {}, a.name),
                  el(
                    "b",
                    { class: shownBalance(a, bal[a.id]) < 0 ? "out" : "" },
                    money(shownBalance(a, bal[a.id]), a.cur)
                  )
                )
              )
            : [el("small", {}, T("Счета не выбраны"))])
        )
      : null
  );
}
/* a tap anywhere else closes the balances; the tap still does what it was meant to do */
export function closeBalanceTip() {
  S.balTip = false;
  document.querySelector(".bal-tip")?.remove();
  document.querySelector(".bal-btn")?.classList.remove("on");
}
document.addEventListener(
  "click",
  e => {
    if (S.balTip && !e.target.closest(".bal-wrap,#pop")) closeBalanceTip();
  },
  true
);
