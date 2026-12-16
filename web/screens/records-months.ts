import { late } from "../late";
import { DICT, T } from "../i18n";
import { EXP, INC, MONTHS, pad } from "../core/util";
import { S, amountsHidden, cname, db, group, num, root, today } from "../core/model";
import { between, pbounds, pkey, sum, touches, ybounds } from "../core/period";
import { emoji } from "../core/categories";
import { card, el } from "../ui/dom";
import { totals } from "../ui/widgets";
import { balanceTip } from "./records-calendar";

export function months(v) {
  const y = pkey(S.anchor).slice(0, 4),
    list = db.tx.filter(x => between(x, ybounds(y)) && touches(x, S.acc));
  const keys = [...Array(12)].map((x, i) => y + "-" + pad(i + 1)),
    of = new Map(keys.map(k => [k, []]));
  for (const x of list) of.get(pkey(x.date))?.push(x);
  const now = pkey(today);
  if (S.month?.slice(0, 4) !== y)
    S.month =
      now.slice(0, 4) === y ? now : [...keys].reverse().find(k => of.get(k).length) || keys[0];
  const short_ = k => (amountsHidden() ? "•" : Math.round(k / 100).toLocaleString("ru-RU"));
  const grid = el(
    "div",
    { class: "cal year" },
    ...keys.map((k, i) => {
      const l = of.get(k),
        inc = sum(l, INC),
        exp = sum(l, EXP);
      return el(
        "div",
        {
          class: (S.month === k ? "sel " : "") + (k === now ? "now" : ""),
          onclick: () => {
            S.month = k;
            late.draw();
          },
        },
        el("span", {}, MONTHS[i]),
        inc ? el("small", { class: "in" }, "+" + short_(inc)) : null,
        exp ? el("small", { class: "out" }, "−" + short_(exp)) : null,
        l.length
          ? el("b", { class: inc < exp ? "out" : "" }, "= " + short_(inc - exp))
          : el("small", {}, "—")
      );
    })
  );
  const l = of.get(S.month),
    inc = sum(l, INC),
    exp = sum(l, EXP),
    top = group(
      l.filter(x => x.type === EXP),
      x => root(x.cat)
    ),
    days = () => {
      S.mode = "month";
      S.anchor = pbounds(S.month)[0];
      S.sub = "days";
      if (window.PC) {
        late.setPcPeriod("month");
        Object.assign(late.pcR, late.pcBlank(), S.acc ? { accs: [S.acc] } : {});
      }
      late.draw();
    };
  const big = l
    .filter(x => x.type === EXP)
    .sort((a, b) => b.byn - a.byn)
    .slice(0, 5);
  v.append(
    el("div", { class: "tot-row" }, totals(list), balanceTip()),
    grid,
    card(
      el(
        "div",
        { class: "row" },
        el("h2", {}, MONTHS[+S.month.slice(5) - 1] + " " + y),
        el(
          "div",
          { class: "day-sum" },
          el("b", { class: "in" }, "+" + num(inc)),
          el("b", { class: "out" }, "−" + num(exp))
        )
      ),
      l.length
        ? el(
            "small",
            {},
            T("Баланс месяца") + ": " + num(inc - exp) + " · " + T("Записей: ") + l.length
          )
        : el("small", {}, T("Записей нет")),
      ...top.slice(0, 6).map(([id, s]) => {
        const bar = el("i");
        bar.style.width = (s / top[0][1]) * 100 + "%";
        return el(
          "div",
          { class: "row item" },
          el("div", { class: "ico" }, emoji(id)),
          el(
            "div",
            { class: "grow" },
            el("div", { class: "row" }, el("span", {}, cname(id)), el("b", {}, num(s))),
            el("div", { class: "progress" }, bar)
          )
        );
      }),
      window.PC && big.length ? el("h2", { class: "big-head" }, T("Крупнейшие расходы")) : null,
      ...(window.PC ? big.map(late.record) : []),
      l.length
        ? el(
            "button",
            { class: "sec", style: "margin:10px 0 0", onclick: days },
            T("Открыть по дням")
          )
        : null
    )
  );
}
Object.assign(DICT, {
  "Открыть по дням": ["Open by days", "Адкрыць па днях"],
  "Крупнейшие расходы": ["Largest expenses", "Найбуйнейшыя выдаткі"],
  "Записей: ": ["Records: ", "Запісаў: "],
});
/* Records */
