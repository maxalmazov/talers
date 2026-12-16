"use strict";
/* Records as a table: many at once, filtered and sorted. */
const pcR = pcBlank();
/** @type {[string, number]} */
let pcSort = ["date", -1];
let pcPeriod = "month",
  pcFrom = "",
  pcTo = "",
  pcShown = 200;
/** @type {[string, string, (x: Tx) => any][]} */
const PC_COLS = [
  ["date", "Дата", x => x.date],
  [
    "cat",
    "Категория",
    x =>
      x.type === TRF
        ? aname(x.acc) + " → " + aname(x.to)
        : x.type === ADJ
          ? T("Корректировка баланса")
          : x.cat
            ? full(x.cat)
            : "",
  ],
  ["acc", "Счёт", x => aname(x.acc)],
  ["note", "Комментарий", x => x.note || ""],
  [
    "tags",
    "Теги",
    x =>
      tagNames(x)
        .map(n => "#" + n)
        .join(" "),
  ],
  ["sum", "Сумма", x => x.byn * (x.type === EXP ? -1 : 1)],
];
function pcTable(v) {
  const bounds =
    pcPeriod === "month"
      ? pbounds(pkey(S.anchor))
      : pcPeriod === "year"
        ? ybounds(pkey(S.anchor).slice(0, 4))
        : pcPeriod === "custom"
          ? [pcFrom || "0000-01-01", pcTo || "9999-12-31"]
          : ["0000-01-01", "9999-12-31"];
  const step = n => {
      S.anchor =
        pcPeriod === "year"
          ? +S.anchor.slice(0, 4) + n + S.anchor.slice(4)
          : pbounds(pcShift(pkey(S.anchor), n))[0];
      draw();
    },
    paged = pcPeriod === "month" || pcPeriod === "year";
  const title =
    pcPeriod === "month"
      ? MONTHS[+pkey(S.anchor).slice(5) - 1] + " " + pkey(S.anchor).slice(0, 4)
      : pcPeriod === "year"
        ? pkey(S.anchor).slice(0, 4)
        : "";
  const head = el(
    "div",
    { class: "board-head" },
    pcSel(
      pcPeriod,
      [
        ["month", T("Месяц")],
        ["year", T("Год")],
        ["all", T("Всё время")],
        ["custom", T("Свои даты")],
      ],
      x => {
        pcPeriod = x;
        pcShown = 200;
        draw();
      }
    ),
    paged ? el("button", { class: "icon", onclick: () => step(-1) }, "‹") : null,
    paged ? el("h2", {}, title) : null,
    paged ? el("button", { class: "icon", onclick: () => step(1) }, "›") : null,
    pcPeriod === "custom"
      ? pcInput(pcFrom, { type: "date" }, x => {
          pcFrom = x;
          draw();
        })
      : null,
    pcPeriod === "custom"
      ? pcInput(pcTo, { type: "date" }, x => {
          pcTo = x;
          draw();
        })
      : null,
    el("span", { class: "grow" }),
    el(
      "button",
      { class: "main pc-add", onclick: () => openEntry(null) },
      "＋ " + T("Новая запись")
    )
  );
  const match = pcMatcher(pcR),
    col = PC_COLS.find(c => c[0] === pcSort[0]),
    list = db.tx
      .filter(x => x.date >= bounds[0] && x.date <= bounds[1] && match(x))
      .sort((a, b) => {
        const p = col[2](a),
          q = col[2](b);
        return (
          (typeof p === "number" ? p - q : p.localeCompare(q)) * pcSort[1] ||
          b.date.localeCompare(a.date)
        );
      });
  const inc = sum(list, INC),
    exp = sum(list, EXP);
  const cell = x => {
    const cur = A[x.acc] ? A[x.acc].cur : "BYN",
      sign = x.type === INC ? "+" : x.type === EXP ? "−" : "";
    return sign + num(x.amt, digits(cur)) + (cur === "BYN" ? "" : " " + sym(cur));
  };
  v.append(
    head,
    pcFilterBar(pcR, "r", () => {
      pcShown = 200;
      draw();
    }),
    el(
      "div",
      { class: "card pc-sum" },
      el("span", {}, T("Записей: ") + list.length),
      el("span", { class: "in" }, T("Доходы") + ": +" + num(inc)),
      el("span", { class: "out" }, T("Расходы") + ": −" + num(exp)),
      el("b", {}, T("Итого") + ": " + num(inc - exp))
    ),
    el(
      "div",
      { class: "card pc-records" },
      el(
        "table",
        { class: "pc-table" },
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            ...PC_COLS.map(([k, n]) =>
              el(
                "th",
                {
                  class: k === "sum" ? "r" : "",
                  onclick: () => {
                    pcSort = [
                      k,
                      pcSort[0] === k ? -pcSort[1] : k === "date" || k === "sum" ? -1 : 1,
                    ];
                    draw();
                  },
                },
                T(n) + (pcSort[0] === k ? (pcSort[1] > 0 ? " ↑" : " ↓") : "")
              )
            )
          )
        ),
        el(
          "tbody",
          {},
          ...list.slice(0, pcShown).map(x =>
            el(
              "tr",
              {
                tabIndex: 0,
                onclick: () => openEntry(x),
                onkeydown: e => {
                  if (e.key === "Enter") openEntry(x);
                },
              },
              el("td", {}, ru(x.date)),
              el(
                "td",
                {},
                (x.type === TRF ? "🔁" : x.type === ADJ ? "⚖️" : emoji(x.cat)) +
                  " " +
                  PC_COLS[1][2](x),
                x.mark ? " 🔖" : null
              ),
              el("td", {}, aname(x.acc)),
              el("td", {}, x.note || "", x.photos ? " 📎" : null),
              el("td", {}, PC_COLS[4][2](x)),
              el(
                "td",
                { class: "r " + (x.type === INC ? "in" : x.type === EXP ? "out" : "") },
                cell(x)
              )
            )
          )
        )
      ),
      list.length > pcShown
        ? el(
            "button",
            {
              class: "sec",
              onclick: () => {
                pcShown += 500;
                draw();
              },
            },
            T("Показать ещё")
          )
        : null,
      list.length ? null : el("small", {}, T("Записей нет"))
    )
  );
}
const phoneRecords = SCREENS.records;
SCREENS.records = v => {
  if (!pcs().table) return phoneRecords(v);
  if (S.sub !== "cal" && S.sub !== "months") S.sub = "days";
  v.append(
    el(
      "div",
      { class: "seg pc-views" },
      ...[
        ["days", T("Таблица")],
        ["cal", T("Календарь")],
        ["months", T("Месяцы")],
      ].map(([k, n]) =>
        el(
          "button",
          {
            class: S.sub === k ? "on" : "",
            onclick: () => {
              S.sub = k;
              draw();
            },
          },
          n
        )
      )
    )
  );
  if (S.sub === "days") return pcTable(v);
  v.append(accPick());
  (S.sub === "cal" ? calendar : months)(v);
};
Object.assign(DICT, {
  Дата: ["Date", "Дата"],
  "Записей: ": ["Records: ", "Запісаў: "],
  Таблица: ["Table", "Табліца"],
  Месяцы: ["Months", "Месяцы"],
});
