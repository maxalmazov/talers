import { late, provide } from "../late";
import { T, N } from "../i18n";
import { ADJ, TRF, ru } from "../core/util";
import {
  ALL_TIME,
  limitTone,
  S,
  aname,
  balances,
  cname,
  db,
  money,
  moves,
  shownBalance,
  today,
  typeOf,
} from "../core/model";
import { shiftDays } from "../core/recurcalc";
import { addMonths } from "../core/accountcalc.ts";
import { touches } from "../core/period";
import { save } from "../data/storage";
import { card, closeSheet, el, select, sheet } from "../ui/dom";
import { creditBar } from "../ui/widgets";
import { accountSheet } from "./accounts-edit";

provide({
  get yearLine() {
    return yearLine;
  },
  get accountTapCard() {
    return accountTapCard;
  },
  get tapAccount() {
    return tapAccount;
  },
});

/* What a tap on an account opens: its records, its settings, a line of its balance, or all of it. */

export type AccountTap = "records" | "settings" | "chart" | "all";
export const ACCOUNT_TAPS: [AccountTap, string][] = [
  ["records", N("Записи счёта")],
  ["settings", N("Настройки счёта")],
  ["chart", N("График баланса за год")],
  ["all", N("Всё вместе: график, записи, настройки")],
];

/** The balance an account showed at the end of every day of a year, in its own currency and minor
 *  units; null before its first record. The year ends today, or `back` years ago. */
export function yearBalance(a: Account, back = 0): { days: string[]; values: (number | null)[] } {
  const to = addMonths(today, -12 * back),
    from = addMonths(to, -12),
    list = db.tx
      .filter(x => x.date <= to && touches(x, a.id))
      .sort((x, y) => x.date.localeCompare(y.date)),
    days: string[] = [],
    values: (number | null)[] = [];
  let raw: number | undefined,
    i = 0;
  for (let d = from; d <= to; d = shiftDays(d, 1)) {
    for (; i < list.length && list[i].date <= d; i++)
      for (const [id, v] of moves(list[i])) if (id === a.id) raw = (raw || 0) + v;
    days.push(d);
    values.push(raw === undefined ? null : shownBalance(a, raw, d));
  }
  return { days, values };
}

let yearChart: { destroy(): void } | null = null;
/** The line of a year; a swipe over it or the arrows show the year before or after. */
export function yearLine(a: Account): HTMLElement {
  const dates = db.tx.filter(x => x.date <= today && touches(x, a.id)).map(x => x.date);
  if (!dates.length) return el("p", { class: "plan-note" }, T("Записей нет"));
  const first = dates.reduce((m, d) => (d < m ? d : m)),
    box = el("div", { class: "year-line" });
  let back = 0;
  const older = () => first < addMonths(today, -12 * (back + 1)),
    go = (n: number) => {
      if (n > 0 ? !older() : !back) return;
      back += n;
      show();
    },
    arrow = (n: number, sign: string, name: string, can: boolean) =>
      el(
        "button",
        { type: "button", class: "move", ariaLabel: name, disabled: !can, onclick: () => go(n) },
        sign
      ),
    show = () => {
      const { days } = yearBalance(a, back);
      box.replaceChildren(
        el(
          "div",
          { class: "row year-nav" },
          arrow(1, "‹", T("Предыдущий год"), older()),
          el("b", {}, ru(days[0]) + " — " + ru(days[days.length - 1])),
          arrow(-1, "›", T("Следующий год"), back > 0)
        ),
        ...yearChartOf(a, back)
      );
    };
  let at: [number, number] | null = null;
  box.addEventListener(
    "touchstart",
    e => {
      at = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
    },
    { passive: true }
  );
  box.addEventListener("touchend", e => {
    if (!at) return;
    const dx = e.changedTouches[0].clientX - at[0],
      dy = e.changedTouches[0].clientY - at[1];
    at = null;
    /* to the right: what was before, as in the calendar */
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? 1 : -1);
  });
  show();
  return box;
}
/** The chart with the lowest, the highest and the change under it. */
function yearChartOf(a: Account, back: number): HTMLElement[] {
  const { days, values } = yearBalance(a, back),
    known = values.filter(v => v !== null) as number[];
  const c = el("canvas", { ariaLabel: T("График баланса за год") }),
    low = Math.min(...known),
    high = Math.max(...known),
    change = known[known.length - 1] - known[0],
    first = days[values.findIndex(v => v !== null)],
    on = (v: number) => ru(days[values.lastIndexOf(v)]);
  setTimeout(() => {
    if (!c.isConnected || !window.Chart) return;
    yearChart?.destroy();
    yearChart = new Chart(c, {
      type: "line",
      data: {
        labels: days.map(d => ru(d).slice(3)),
        datasets: [
          {
            data: values.map(v => (v === null ? null : v / 100)),
            borderColor: "#6c63d9",
            backgroundColor: "rgba(108,99,217,.12)",
            fill: "origin",
            borderWidth: 2,
            pointRadius: 0,
            /* the balance stays as it is until the next record */
            stepped: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 5 },
          },
          y: { ticks: { maxTicksLimit: 5 } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false,
            callbacks: {
              title: (l: any) => ru(days[l[0].dataIndex]),
              label: (l: any) => money(Math.round(l.raw * 100), a.cur),
            },
          },
        },
      },
    });
  }, 0);
  return [
    el("div", { class: "box" }, c),
    el(
      "table",
      { class: "kv" },
      ...[
        [
          T("Изменение с {date}", { date: ru(first) }),
          (change > 0 ? "+" : "") + money(change, a.cur),
        ],
        [T("Больше всего") + ", " + on(high), money(high, a.cur)],
        [T("Меньше всего") + ", " + on(low), money(low, a.cur)],
      ].map(([k, v]) => el("tr", {}, el("td", {}, k), el("td", {}, v)))
    ),
  ];
}

/** A record as this account sees it: what came or went. */
function line(a: Account, x: Tx) {
  const v = moves(x)
      .filter(([id]) => id === a.id)
      .reduce((s, m) => s + m[1], 0),
    what =
      x.type === TRF
        ? aname(x.acc) + " → " + aname(x.to)
        : x.type === ADJ
          ? T("Корректировка баланса")
          : cname(x.cat);
  return el(
    "div",
    {
      class: "row item tap",
      onclick: () => {
        closeSheet();
        late.openEntry(x);
      },
    },
    el(
      "div",
      { class: "grow" },
      what,
      el("small", {}, ru(x.date) + (x.note ? " · " + x.note : ""))
    ),
    el("div", { class: "sum " + (v < 0 ? "out" : "in") }, (v > 0 ? "+" : "") + money(v, a.cur))
  );
}
function openRecords(a: Account) {
  closeSheet();
  S.acc = a.id;
  S.mode = "month";
  S.tab = "records";
  S.sub = "days";
  late.draw();
}
function accountView(a: Account, full: boolean) {
  const raw = balances(ALL_TIME)[a.id],
    shown = shownBalance(a, raw),
    last = full
      ? db.tx
          .filter(x => touches(x, a.id))
          .sort((x, y) => y.date.localeCompare(x.date) || y.t - x.t)
          .slice(0, 7)
      : [],
    button = (name: string, onclick: () => void) =>
      el("button", { type: "button", class: "sec", onclick }, name);
  sheet(
    aname(a.id),
    el("small", { class: "plan-note" }, late.typeName(typeOf(a.group))),
    el(
      "div",
      { class: "big " + (limitTone(a, raw) || (shown < 0 ? "out" : "")) },
      money(shown, a.cur)
    ),
    creditBar(a, raw),
    late.accountNotes()(a),
    el("h3", {}, T("Баланс за год")),
    yearLine(a),
    last.length ? el("h3", {}, T("Последние записи")) : null,
    ...last.map(x => line(a, x)),
    el(
      "div",
      { class: "goal-actions" },
      button(T("Все записи счёта"), () => openRecords(a)),
      button(T("Настройки счёта"), () => accountSheet(a))
    ),
    late.hasPlan(a) ? button(late.hasPlan(a), () => late.accountPlan(a)) : null
  );
}
export function tapAccount(a: Account) {
  const how: AccountTap = db.accTap || "records";
  if (how === "settings") accountSheet(a);
  else if (how === "records") openRecords(a);
  else accountView(a, how === "all");
}
/** The choice itself; the computer has a panel with everything instead. */
export const accountTapCard = () =>
  window.PC
    ? null
    : card(
        el("small", {}, T("При нажатии на счёт открывать")),
        select(
          db.accTap || "records",
          ACCOUNT_TAPS.map(([k, n]) => [k, T(n)]),
          (v: AccountTap) => {
            v === "records" ? delete db.accTap : (db.accTap = v);
            save();
          }
        )
      );
