"use strict";
/* Accounts */
function accountsScreen(v) {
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
            draw();
          },
        },
        el("div", { class: "grow" }, a.name),
        el("div", { class: "sum " + ((b[a.id] || 0) < 0 ? "out" : "") }, money(b[a.id] || 0, a.cur))
      );
  const worth = l => l.filter(counted).reduce((s, a) => s + toByn(b[a.id] || 0, a.id), 0);
  blocks(v, "accounts", {
    capital: () => capitalCard(live, b),
    groups: () =>
      [...new Set(live.map(a => a.group))]
        .map(g => {
          const l = live.filter(a => a.group === g && !a.hidden);
          return l.length
            ? card(
                el(
                  "div",
                  { class: "row" },
                  el("h2", {}, typeName(g)),
                  el("small", {}, money(worth(live.filter(a => a.group === g))))
                ),
                el("small", { class: "type-note" }, typeInfo(g)),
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
                draw();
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
