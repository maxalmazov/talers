import { late } from "../late";
import { T } from "../i18n";
import { S, balances, db, money, toByn } from "../core/model";
import { card, el } from "../ui/dom";

/* Accounts */
export function accountsScreen(v) {
  const b = balances(),
    live = db.accounts.filter(a => !a.gone),
    line = a =>
      el(
        "div",
        {
          class: "row item tap",
          onclick: () => {
            S.acc = a.id;
            S.mode = "month";
            S.tab = "records";
            S.sub = "days";
            late.draw();
          },
        },
        el("div", { class: "grow" }, a.name),
        el("div", { class: "sum " + ((b[a.id] || 0) < 0 ? "out" : "") }, money(b[a.id] || 0, a.cur))
      );
  const worth = l => l.filter(late.counted).reduce((s, a) => s + toByn(b[a.id] || 0, a.id), 0);
  late.blocks(v, "accounts", {
    capital: () => late.capitalCard(live, b),
    plans: () =>
      el(
        "div",
        { class: "plan-links" },
        ...[
          ["goals", "🎯", T("Цели")],
          ["loans", "🏦", T("Кредиты")],
          ["payments", "📅", T("Платежи")],
        ].map(([tab, pic, name]) =>
          el(
            "button",
            {
              class: "sec",
              onclick: () => {
                S.tab = tab;
                S.goal = S.loan = "";
                late.draw();
              },
            },
            pic + " " + name
          )
        )
      ),
    groups: () =>
      [...new Set(live.map(a => a.group))]
        .map(g => {
          const l = live.filter(a => a.group === g && !a.hidden);
          return l.length
            ? card(
                el(
                  "div",
                  { class: "row" },
                  el("h2", {}, late.typeName(g)),
                  el("small", {}, money(worth(live.filter(a => a.group === g))))
                ),
                el("small", { class: "type-note" }, late.typeInfo(g)),
                ...l.map(line)
              )
            : null;
        })
        .concat(
          el(
            "button",
            {
              class: "sec",
              onclick: () => {
                S.tab = "settings";
                S.edited = "accs";
                late.draw();
              },
            },
            T("Настроить счета")
          )
        ),
    hidden: () => {
      const rest = db.accounts.filter(a => a.hidden && !a.gone);
      return rest.length
        ? card(el("details", {}, el("summary", {}, T("Скрытые счета")), ...rest.map(line)))
        : null;
    },
  });
}
/* The capital card looks the same whatever it counts; what it counts is chosen in the settings. */
