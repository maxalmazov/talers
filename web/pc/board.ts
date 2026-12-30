import { late } from "../late";
import { N, T } from "../i18n";
import {
  $,
  colorAt,
  EXP,
  INC,
  MONTHS,
  MS,
  WD,
  iso,
  parseD,
  ru,
  structuredCopy,
  uid,
  REST_COLOR,
} from "../core/util";
import {
  C,
  S,
  amountsHidden,
  aname,
  balances,
  cname,
  db,
  group,
  money,
  moves,
  root,
  toByn,
  today,
  worthOf,
} from "../core/model";
import { pbounds, pkey, sum, ybounds } from "../core/period";
import { closeSheet, confirmBox, el, sheet } from "../ui/dom";
import { counted } from "../screens/accounts-edit";
import { applyScale, scaleBounds, scaleModes, scaleSheet } from "../ui/scale";
import {
  DATAS,
  DIMS,
  MEASURES,
  TYPES,
  WDAY,
  chartSets,
  customData,
  isSliced,
  mergeDim,
  mergeOptions,
  newChart,
  splitOf,
  upToDate,
} from "../screens/builder-data";
import { SCREENS, TABS, draw } from "../main";
import {
  pcBlank,
  pcControls,
  pcField,
  pcFilterBar,
  pcInput,
  pcMatcher,
  pcSet,
  pcs,
} from "./filters";
import { pcSel } from "./drop";
import { emoji } from "../core/categories";
import { goalProgress, goals } from "../core/goals";
import { loanState, openLoans } from "../core/loans";
import { occurrences, overdue, rules } from "../core/recurring";
import { shiftDays } from "../core/recurcalc";
import { budgetFor } from "../screens/budget";
import { occSheet } from "../screens/payments";
import { pendingNote } from "../core/recurring";
/* The overview: tiles, ready charts and the user's own ones, in any order and width. */
export let pcCharts = [],
  pcMonth = pkey(today),
  pcPreview = null;
export const pcF = pcBlank();
export const pcDestroy = () => {
  pcCharts.forEach(c => c.destroy());
  pcCharts = [];
};
export const pcShift = (k, n) => {
  for (; n < 0; n++) {
    const d = parseD(pbounds(k)[0]);
    d.setDate(d.getDate() - 1);
    k = pkey(iso(d));
  }
  for (; n > 0; n--) {
    const d = parseD(pbounds(k)[1]);
    d.setDate(d.getDate() + 1);
    k = pkey(iso(d));
  }
  return k;
};
export const pcCss = n => getComputedStyle(document.body).getPropertyValue(n).trim();

export function pcConfig(config) {
  const ink = pcCss("--mute"),
    grid = pcCss("--line"),
    sliced = config.type === "doughnut" || config.type === "pie",
    round = sliced || ["polarArea", "radar"].includes(config.type),
    o = (config.options ??= {});
  Object.assign(o, { responsive: true, maintainAspectRatio: false, color: ink });
  if (!round) {
    o.interaction = { mode: "index", intersect: false, axis: o.indexAxis === "y" ? "y" : "x" };
    o.scales ??= {};
    for (const a of ["x", "y"])
      o.scales[a] = { ...o.scales[a], grid: { color: grid }, ticks: { color: ink } };
  }
  o.plugins = {
    legend: {
      display: round || config.data.datasets.length > 1,
      position: sliced ? "right" : "bottom",
      labels: { color: ink, usePointStyle: true, boxWidth: 8, boxHeight: 8 },
    },
    tooltip: {
      callbacks: {
        label: i =>
          (sliced ? i.label : i.dataset.label || i.label) +
          ": " +
          (config.count ? i.raw : money((i.raw || 0) * 100)),
      },
    },
  };
  return config;
}
export const pcArea = color => ctx => {
  const c = ctx.chart,
    h = c.chartArea;
  if (!h) return color + "22";
  const g = c.ctx.createLinearGradient(0, h.top, 0, h.bottom);
  g.addColorStop(0, color + "88");
  g.addColorStop(1, color + "05");
  return g;
};
export const pcRound = { borderRadius: 8, maxBarThickness: 34 };

/* everything the ready charts need, for the chosen month and filter */
export function pcData() {
  const match = pcMatcher(pcF),
    tx = db.tx.filter(match),
    keys = [...Array(12)].map((x, i) => pcShift(pcMonth, i - 11));
  const byKey = new Map(keys.map(k => [k, []]));
  for (const x of tx) {
    const l = byKey.get(pkey(x.date));
    if (l) l.push(x);
  }
  const b = pbounds(pcMonth),
    month = tx.filter(x => x.date >= b[0] && x.date <= b[1]);
  const live = db.accounts.filter(a => counted(a) && (!pcF.accs.length || pcF.accs.includes(a.id)));
  return {
    tx,
    keys,
    byKey,
    month,
    live,
    label: k => MS[+k.slice(5) - 1] + " " + k.slice(2, 4),
    year: keys.flatMap(k => byKey.get(k)),
  };
}
export const PC_READY = {
  flow: [
    N("Доходы и расходы за год"),
    2,
    d => ({
      type: "bar",
      data: {
        labels: d.keys.map(d.label),
        datasets: [
          {
            label: T("Доходы"),
            data: d.keys.map(k => sum(d.byKey.get(k), INC) / 100),
            backgroundColor: pcCss("--in"),
            ...pcRound,
          },
          {
            label: T("Расходы"),
            data: d.keys.map(k => sum(d.byKey.get(k), EXP) / 100),
            backgroundColor: pcCss("--out"),
            ...pcRound,
          },
          {
            type: "line",
            label: T("Итого"),
            data: d.keys.map(k => (sum(d.byKey.get(k), INC) - sum(d.byKey.get(k), EXP)) / 100),
            borderColor: pcCss("--accent"),
            backgroundColor: pcCss("--accent"),
            tension: 0.35,
            borderWidth: 3,
          },
        ],
      },
    }),
  ],
  where: [
    N("На что ушли деньги"),
    1,
    d => {
      const c = group(
          d.month.filter(x => x.type === EXP),
          x => root(x.cat)
        ),
        top = c.slice(0, db.joinSmall ? 7 : c.length),
        rest = c.slice(top.length).reduce((s, x) => s + x[1], 0);
      return {
        type: db.pieFull ? "pie" : "doughnut",
        data: {
          labels: [...top.map(x => cname(x[0])), ...(rest ? [T("Остальное")] : [])],
          datasets: [
            {
              data: [...top.map(x => x[1] / 100), ...(rest ? [rest / 100] : [])],
              backgroundColor: [...top.map((x, i) => colorAt(i)), ...(rest ? [REST_COLOR] : [])],
              borderWidth: 0,
              hoverOffset: 10,
            },
          ],
        },
        options: db.pieFull ? {} : { cutout: "68%" },
      };
    },
  ],
  worth: [
    N("Общий баланс по месяцам"),
    2,
    d => {
      const ids = new Set(d.live.map(a => a.id)),
        have = {},
        steps = db.tx.slice().sort((x, y) => (x.date < y.date ? -1 : 1));
      let at = 0;
      const trend = d.keys.map(k => {
        const end = pbounds(k)[1];
        for (; at < steps.length && steps[at].date <= end; at++)
          for (const [a, n] of moves(steps[at])) if (ids.has(a)) have[a] = (have[a] || 0) + n;
        return Object.entries(have).reduce((s, [a, n]) => s + toByn(n, a), 0) / 100;
      });
      return {
        type: "line",
        data: {
          labels: d.keys.map(d.label),
          datasets: [
            {
              label: T("Общий баланс"),
              data: trend,
              borderColor: pcCss("--accent"),
              backgroundColor: pcArea("#8b8bf0"),
              fill: true,
              tension: 0.35,
              borderWidth: 3,
            },
          ],
        },
      };
    },
  ],
  accounts: [
    N("Счета"),
    1,
    d => {
      const bal = balances(),
        l = d.live
          .map(a => [a, toByn(worthOf(a, bal[a.id]), a.id)])
          .filter(x => x[1])
          .sort((a, b) => b[1] - a[1])
          .slice(0, 12);
      return {
        type: "bar",
        data: {
          labels: l.map(x => aname(x[0].id)),
          datasets: [
            {
              label: T("Баланс"),
              data: l.map(x => x[1] / 100),
              backgroundColor: l.map((x, i) => colorAt(i)),
              ...pcRound,
            },
          ],
        },
        options: { indexAxis: "y" },
      };
    },
  ],
  running: [
    N("Расходы нарастающим итогом"),
    2,
    d => {
      const run = k => {
        const [from, to] = pbounds(k),
          days = new Map(
            group(
              d.tx.filter(x => x.type === EXP && x.date >= from && x.date <= to),
              x => x.date
            )
          ),
          out = [];
        let s = 0;
        for (const t = parseD(from); iso(t) <= to && iso(t) <= today; t.setDate(t.getDate() + 1)) {
          s += days.get(iso(t)) || 0;
          out.push(s / 100);
        }
        return out;
      };
      const now = run(pcMonth),
        before = run(pcShift(pcMonth, -1));
      return {
        type: "line",
        data: {
          labels: Array.from({ length: Math.max(now.length, before.length) }, (x, i) =>
            String(i + 1)
          ),
          datasets: [
            {
              label: T("Этот месяц"),
              data: now,
              borderColor: pcCss("--out"),
              backgroundColor: pcArea("#ff847d"),
              fill: true,
              tension: 0.3,
              pointRadius: 0,
              borderWidth: 3,
            },
            {
              label: T("Прошлый месяц"),
              data: before,
              borderColor: pcCss("--mute"),
              borderDash: [6, 6],
              tension: 0.3,
              pointRadius: 0,
            },
          ],
        },
      };
    },
  ],
  weekdays: [
    N("Дни недели за год"),
    1,
    d => {
      const n = [0, 0, 0, 0, 0, 0, 0];
      for (const x of d.year) if (x.type === EXP) n[WDAY(x.date)] += x.byn;
      return {
        type: "bar",
        data: {
          labels: WD,
          datasets: [
            {
              label: T("Расходы"),
              data: n.map(v => v / 100),
              backgroundColor: pcCss("--accent"),
              ...pcRound,
            },
          ],
        },
      };
    },
  ],
  top: [
    N("Крупнейшие категории за год"),
    3,
    d => {
      const c = group(
        d.year.filter(x => x.type === EXP),
        x => root(x.cat)
      ).slice(0, 14);
      return {
        type: "bar",
        data: {
          labels: c.map(x => cname(x[0])),
          datasets: [
            {
              label: T("Расходы"),
              data: c.map(x => x[1] / 100),
              backgroundColor: c.map((x, i) => colorAt(i)),
              ...pcRound,
            },
          ],
        },
      };
    },
  ],
};
/* blocks of the overview that are lists: what is due, budgets, goals and debts */
const lineRow = (name, value, hint = "", share: number | null = null, over = false, on?) => {
  const fill = share === null ? null : el("i", { class: over ? "over" : "" });
  if (fill) fill.style.width = Math.max(0, Math.min(100, share)) + "%";
  return el(
    on ? "button" : "div",
    { class: "line-row", ...(on ? { type: "button", onclick: on } : {}) },
    el("span", { class: "grow" }, name, hint ? el("small", {}, hint) : null),
    el("b", {}, value),
    fill ? el("div", { class: "progress" }, fill) : null
  );
};
const nothingYet = (text, button, on) =>
  el(
    "div",
    { class: "empty" },
    el("small", {}, text),
    el("button", { type: "button", class: "sec", onclick: on }, button)
  );
const goTab = tab => () => {
  S.tab = tab;
  S.open = "";
  draw();
};
export const PC_LISTS: Record<string, [string, number, () => HTMLElement[]]> = {
  upcoming: [
    N("Ближайшие платежи"),
    1,
    () => {
      const open = goTab("payments");
      const planned = late.dueItems("", shiftDays(today, 30));
      if (!rules().length && !openLoans().length && !planned.length)
        return [
          nothingYet(
            T("Аренда, подписки, зарплата: приложение напомнит о каждой дате."),
            T("Добавить"),
            open
          ),
        ];
      const late_ = overdue(),
        soon = occurrences(today, shiftDays(today, 30)).filter(o =>
          ["due", "upcoming"].includes(o.status)
        ),
        debts = openLoans()
          .map(l => [l, loanState(l).next] as const)
          .filter(([, n]) => n);
      const rows = [
        ...[...late_, ...soon].map(o => ({
          date: o.when,
          node: lineRow(
            o.rule.name,
            (o.type === INC ? "+" : o.type === EXP ? "−" : "") + money(o.pay.amount, o.cur),
            (o.status === "overdue" ? "! " + T("просрочен") + " · " : "") + ru(o.when),
            null,
            false,
            () => occSheet(o)
          ),
          late: o.status === "overdue",
        })),
        ...debts.map(([l, n]) => ({
          date: n.date,
          node: lineRow(
            "🏦 " + l.name,
            "−" + money(n.total, l.cur),
            T("по графику") + " · " + ru(n.date),
            null,
            false,
            () => {
              S.loan = l.id;
              goTab("loans")();
            }
          ),
          late: false,
        })),
        ...planned.map(x => ({
          date: x.date,
          node: lineRow(
            x.icon + " " + x.name,
            x.text,
            (x.late ? "! " + T("просрочен") + " · " : "") + x.hint + " · " + ru(x.date),
            null,
            false,
            x.open
          ),
          late: x.late,
        })),
      ].sort((a, b) => a.date.localeCompare(b.date));
      rows.filter(r => r.late).forEach(r => r.node.classList.add("late"));
      return rows.length
        ? rows.slice(0, 7).map(r => r.node)
        : [el("small", {}, T("В ближайшие 30 дней платежей нет."))];
    },
  ],
  budget: [
    N("Бюджет месяца"),
    1,
    () => {
      const lim = budgetFor(pcMonth),
        open = () => {
          S.anchor = pbounds(pcMonth)[0];
          S.tab = "stats";
          S.open = "budget_screen";
          draw();
        },
        list = db.tx.filter(x => x.type === EXP && pkey(x.date) === pcMonth),
        spent = id =>
          list.reduce((s, x) => (!id || x.cat === id || root(x.cat) === id ? s + x.byn : s), 0),
        ids = Object.keys(lim).filter(k => C[k]);
      if (!lim.total && !ids.length)
        return [nothingYet(T("Лимит на месяц и по категориям."), T("Задать бюджет"), open)];
      const row = (name, l, s) =>
        lineRow(
          name,
          money(s),
          s > l ? T("Перерасход ") + money(s - l) : T("Осталось ") + money(l - s),
          (s / l) * 100,
          s > l,
          open
        );
      return [
        ...(lim.total ? [row(T("Всего"), lim.total, spent(""))] : []),
        ...ids
          .map(id => [id, spent(id) / lim[id]] as [string, number])
          .sort((a, b) => b[1] - a[1])
          .slice(0, lim.total ? 5 : 6)
          .map(([id]) => row(emoji(id) + " " + cname(id), lim[id], spent(id))),
      ];
    },
  ],
  plans: [
    N("Цели и кредиты"),
    1,
    () => {
      const aims = goals().filter(g => g.status === "active"),
        debts = openLoans();
      if (!aims.length && !debts.length)
        return [
          nothingYet(
            T("Накопления к сроку и кредиты с графиком."),
            T("Новая цель"),
            goTab("goals")
          ),
        ];
      const bal = balances();
      return [
        ...aims.slice(0, 4).map(g => {
          const p = goalProgress(g, bal);
          return lineRow(
            (g.icon || "🎯") + " " + g.name,
            Math.round(p.percent) + "%",
            money(p.saved, g.cur) + T(" из ") + money(p.target, g.cur),
            p.percent,
            false,
            () => {
              S.goal = g.id;
              goTab("goals")();
            }
          );
        }),
        ...debts.slice(0, 4).map(l => {
          const st = loanState(l, bal);
          return lineRow(
            "🏦 " + l.name,
            money(st.owed, l.cur),
            st.plan ? T("погашение ") + ru(st.plan.last) : "",
            l.principal ? (1 - st.owed / l.principal) * 100 : 0,
            false,
            () => {
              S.loan = l.id;
              goTab("loans")();
            }
          );
        }),
      ];
    },
  ],
};
export const PC_PERIODS = () => [
  ["month", T("Выбранный месяц")],
  ["year12", T("12 месяцев до него")],
  ["year", T("Его год")],
  ["all", T("Всё время")],
  ["custom", T("Свои даты")],
];
export const pcNewWidget = () => ({
  id: "w" + uid(),
  name: "",
  w: 1,
  period: "year12",
  from: "",
  to: "",
  data: "exp",
  measure: "sum",
  group: "cat",
  split: "",
  type: "bar",
  sort: "value",
  top: "0",
  partTop: "0",
  rest: "join",
  merge: [],
  f: pcBlank(),
});
export function pcRange(w) {
  const b = pbounds(pcMonth);
  if (w.period === "month") return b;
  if (w.period === "year12") return [pbounds(pcShift(pcMonth, -11))[0], b[1]];
  if (w.period === "year") return ybounds(pcMonth.slice(0, 4));
  if (w.period === "custom") return [w.from || "0000-01-01", w.to || today];
  const dates = db.tx.map(x => x.date).sort();
  return [dates[0] || today, dates[dates.length - 1] || today];
}
/* a widget's numbers come from the same code as the phone's custom charts */
export function pcWidgetData(w) {
  const own = pcMatcher({ ...pcBlank(), ...w.f }),
    all = pcMatcher(pcF);
  return customData({
    ...newChart(),
    data: w.data,
    measure: w.measure,
    group: w.group,
    split: w.split,
    sort: w.sort,
    top: w.top,
    type: w.type,
    partTop: w.partTop,
    rest: w.rest,
    merge: w.merge,
    range: pcRange(w),
    list: db.tx.filter(x => all(x) && own(x)),
  });
}
/* a chart or a table of the widget's numbers; returns the chart made, if any */
export function pcPlot(box, w, d) {
  const fmt = v => (w.measure === "count" ? String(v) : money(v * 100)),
    r = v => Math.round(v * 100) / 100;
  if (!d.labels.length) {
    box.append(el("div", { class: "item" }, T("Нет данных. Измените период или фильтры.")));
    return null;
  }
  if (w.type === "table") {
    box.classList.add("scroll");
    box.append(
      el(
        "table",
        { class: "pc-table" },
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            el("th", {}, DIMS[w.group][0]),
            ...d.series.map(s => el("th", { class: "r" }, s.name))
          )
        ),
        el(
          "tbody",
          {},
          ...d.labels.map((l, i) =>
            el(
              "tr",
              {},
              el("td", {}, l),
              ...d.series.map(s => el("td", { class: "r" }, fmt(r(s.data[i]))))
            )
          )
        )
      )
    );
    return null;
  }
  const { type, round, sets } = chartSets(w, d);
  for (const s of sets) {
    if (type === "bar") Object.assign(s, pcRound);
    if (type === "line") s.tension = 0.3;
  }
  const canvas = el("canvas");
  box.append(canvas);
  const config = pcConfig({
    type,
    count: w.measure === "count",
    data: { labels: d.labels, datasets: sets },
    options: {
      indexAxis: w.type === "hbar" ? "y" : "x",
      scales: round
        ? {}
        : { x: { stacked: w.type === "stack" }, y: { stacked: w.type === "stack" } },
    },
  });
  if (!round) for (const a of ["x", "y"]) config.options.scales[a].stacked = w.type === "stack";
  return new Chart(canvas, applyScale(config, w.scale));
}
/* the order and width of everything on the overview, saved ones first */
const FIRST = ["flow", "where", "upcoming", "budget", "plans"];
export function pcLayout() {
  const s = pcs(),
    ready = [...FIRST, ...Object.keys(PC_READY).filter(id => !FIRST.includes(id))],
    have = new Map([
      ...ready.map(id => [id, (PC_READY[id] || PC_LISTS[id])[1]] as [string, number]),
      ...s.widgets.map(w => [w.id, w.w] as [string, number]),
    ]);
  const list = s.board.filter(x => have.has(x.id)),
    known = new Set(list.map(x => x.id));
  for (const [id, w] of have) if (!known.has(id)) list.push({ id, w });
  return list;
}
export const pcCols = () => {
  const c = pcs().cols;
  return c === "auto"
    ? Math.max(1, Math.min(5, Math.floor(($("view").clientWidth || innerWidth - 264) / 390)))
    : +c;
};
export function pcCard(item, cols, layout, data) {
  const own = pcs().widgets.find(w => w.id === item.id),
    title = own
      ? own.name || DATAS[own.data] + " · " + DIMS[own.group][0].toLowerCase()
      : T((PC_READY[item.id] || PC_LISTS[item.id])[0]);
  const update = () => {
    pcSet("board", layout);
    draw();
  };
  const tool = (label, hint, on, now = "") =>
    el(
      "button",
      {
        type: "button",
        class: "tool",
        title: hint,
        ariaLabel: hint + (now ? " " + now : "") + ": " + title,
        onclick: on,
      },
      label
    );
  const lines = PC_LISTS[item.id],
    box = el("div", {
      class: lines ? "box lines" : "box",
      style: (lines ? "min-height:" : "height:") + pcs().chartH + "px",
    });
  /* without a mouse, or to be exact: one place earlier or later */
  const shift = d => {
    const seen = layout.filter(x => !x.off),
      other = seen[seen.indexOf(item) + d];
    if (!other) return;
    const [i, j] = [layout.indexOf(item), layout.indexOf(other)];
    [layout[i], layout[j]] = [layout[j], layout[i]];
    update();
    document.querySelector<HTMLElement>(`.pc-widget[data-id="${item.id}"] .tool`)?.focus();
  };
  const head = el(
    "div",
    { class: "pc-head", draggable: true },
    el("h2", {}, title),
    el(
      "span",
      { class: "tools" },
      tool("←", T("Переставить раньше"), () => shift(-1)),
      tool("→", T("Переставить позже"), () => shift(1)),
      tool(
        "⟷",
        T("Ширина"),
        () => {
          item.w = (item.w % Math.min(cols, 4)) + 1;
          update();
        },
        Math.min(item.w, cols) + "/" + cols
      ),
      !lines &&
        item.id !== "where" &&
        !(own && (isSliced(own.type) || own.type === "radar" || own.type === "table"))
        ? tool("↕", T("Шкала графика"), () =>
            scaleSheet(own ? own.scale : pcs().scales?.[item.id], s => {
              if (own)
                pcSet(
                  "widgets",
                  pcs().widgets.map(w => (w.id === own.id ? { ...w, scale: s } : w))
                );
              else pcSet("scales", { ...pcs().scales, [item.id]: s });
              draw();
            })
          )
        : null,
      own ? tool("✎", T("Изменить"), () => pcEditor(own)) : null,
      tool("✕", own ? T("Удалить") : T("Скрыть"), () => {
        if (!own) {
          item.off = true;
          return update();
        }
        confirmBox(T("Удалить график?") + "\n" + title, () => {
          pcSet(
            "widgets",
            pcs().widgets.filter(w => w.id !== own.id)
          );
          draw();
        });
      })
    )
  );
  const card = el(
    "div",
    { class: "card pc-widget", style: "grid-column:span " + Math.min(item.w, cols) },
    head,
    box
  );
  card.dataset.id = item.id;
  head.ondragstart = e => e.dataTransfer.setData("text/plain", item.id);
  card.ondragover = e => {
    e.preventDefault();
    card.classList.add("over");
  };
  card.ondragleave = () => card.classList.remove("over");
  card.ondrop = e => {
    e.preventDefault();
    const from = layout.findIndex(x => x.id === e.dataTransfer.getData("text/plain")),
      to = layout.indexOf(item);
    if (from < 0 || from === to) return card.classList.remove("over");
    layout.splice(to, 0, ...layout.splice(from, 1));
    update();
  };
  /* drawn after the card is on the page, so that the box has its size */
  card.plot = () => {
    if (lines) box.append(...lines[2]());
    else if (own) {
      const c = pcPlot(box, own, pcWidgetData(own));
      if (c) pcCharts.push(c);
    } else {
      const canvas = el("canvas");
      box.append(canvas);
      pcCharts.push(
        new Chart(canvas, applyScale(pcConfig(PC_READY[item.id][2](data)), pcs().scales?.[item.id]))
      );
    }
  };
  return card;
}
export function pcBoard(v) {
  const d = pcData(),
    bal = balances(),
    worth = d.live.reduce((s, a) => s + toByn(worthOf(a, bal[a.id]), a.id), 0),
    inc = sum(d.month, INC),
    exp = sum(d.month, EXP);
  const go = n => {
      pcMonth = pcShift(pcMonth, n);
      draw();
    },
    tile = (name, value, cls = "", hint = "") =>
      el(
        "div",
        { class: "card tile" },
        el("small", {}, name),
        el("div", { class: "big " + cls }, value),
        el("small", { class: "hint-line" }, hint)
      );
  const before = sum(d.byKey.get(pcShift(pcMonth, -1)) || [], EXP),
    days =
      (parseD(pbounds(pcMonth)[1] < today ? pbounds(pcMonth)[1] : today).getTime() -
        parseD(pbounds(pcMonth)[0]).getTime()) /
        864e5 +
      1,
    change = before ? Math.round(((exp - before) / before) * 100) : null;
  v.append(
    el(
      "div",
      { class: "pc-views" },
      el(
        "div",
        { class: "stepper" },
        el("button", { ariaLabel: T("Раньше"), onclick: () => go(-1) }, "‹"),
        el("b", {}, MONTHS[+pcMonth.slice(5) - 1] + " " + pcMonth.slice(0, 4)),
        el("button", { ariaLabel: T("Позже"), onclick: () => go(1) }, "›")
      ),
      pcMonth !== pkey(today)
        ? el(
            "button",
            {
              class: "link",
              onclick: () => {
                pcMonth = pkey(today);
                draw();
              },
            },
            T("Текущий месяц")
          )
        : null
    ),
    pcFilterBar(pcF, "b", soft => {
      /* the charts are drawn once the typing is over */
      if (!soft) draw();
    }),
    el(
      "div",
      { class: "pc-tiles" },
      tile(
        T("Общий баланс"),
        money(worth),
        worth < 0 ? "out" : "",
        pendingNote(d.live) || T("все счета, в рублях")
      ),
      tile(T("Доход за месяц"), money(inc), "in", T("Записей: ") + d.month.length),
      tile(
        T("Расход за месяц"),
        money(exp),
        "out",
        change === null || amountsHidden()
          ? ""
          : (change > 0 ? "+" : "") + change + "% " + T("к прошлому месяцу")
      ),
      tile(
        T("Баланс месяца"),
        money(inc - exp),
        inc < exp ? "out" : "",
        amountsHidden() || !inc || inc < exp
          ? ""
          : T("отложено {n}% дохода", { n: Math.round(((inc - exp) / inc) * 100) })
      ),
      tile(T("Средний расход в день"), money(exp / Math.max(1, days)), "", "")
    )
  );
  const cols = pcCols(),
    layout = pcLayout(),
    board = el("div", {
      class: "board",
      style: "grid-template-columns:repeat(" + cols + ",minmax(0,1fr))",
    }),
    cards = layout.filter(x => !x.off).map(x => pcCard(x, cols, layout, d));
  board.append(...cards);
  v.append(board);
  const off = layout.filter(x => x.off && (PC_READY[x.id] || PC_LISTS[x.id]));
  if (off.length)
    v.append(
      el(
        "div",
        { class: "pills pc-hidden" },
        el("small", {}, T("Скрытые:")),
        ...off.map(x =>
          el(
            "button",
            {
              class: "pill",
              onclick: () => {
                delete x.off;
                pcSet("board", layout);
                draw();
              },
            },
            "＋ " + T((PC_READY[x.id] || PC_LISTS[x.id])[0])
          )
        )
      )
    );
  cards.forEach(c => c.plot());
}
/* the settings of one chart beside its live preview */
export function pcEditor(source?) {
  const w = source ? structuredCopy(upToDate(source)) : pcNewWidget();
  w.f = { ...pcBlank(), ...w.f };
  const side = el("div", { class: "pc-form" }),
    box = el("div", { class: "box", style: "height:420px" }),
    total = el("div", { class: "row" });
  const preview = () => {
    pcPreview?.destroy();
    box.replaceChildren();
    box.classList.remove("scroll");
    const d = pcWidgetData(w);
    total.replaceChildren(
      el("small", {}, ru(d.range[0]) + " – " + ru(d.range[1]) + T(" · записей: ") + d.count),
      el("b", {}, w.measure === "count" ? String(d.total) : money(Math.round(d.total * 100)))
    );
    pcPreview = pcPlot(box, w, d);
  };
  const dims = Object.entries(DIMS).map(([k, x]) => [k, x[0]]),
    entries = o => Object.entries(o);
  /* the editor is a window itself: the values are ticked in place */
  const mergeBox = () => {
    const name = el("summary", {}, T("Объединить: ") + (w.merge.length || T("ничего")));
    return el(
      "details",
      { class: "pc-merge" },
      name,
      ...mergeOptions(w).map(([k, label]) =>
        el(
          "label",
          { class: "check" },
          el("input", {
            type: "checkbox",
            checked: w.merge.includes(k),
            onchange: e => {
              w.merge = e.target.checked ? [...w.merge, k] : w.merge.filter(x => x !== k);
              name.textContent = T("Объединить: ") + (w.merge.length || T("ничего"));
              preview();
            },
          }),
          label
        )
      )
    );
  };
  const form = () => {
    const pick = (name, key, options, again?) =>
      pcField(
        name,
        pcSel(w[key], options, v => {
          const was = mergeDim(w);
          w[key] = v;
          if (mergeDim(w) !== was) w.merge = [];
          if (again) form();
          preview();
        })
      );
    const split = splitOf(w),
      counts = [["0", T("Все")], ...["5", "10", "20", "50"].map(n => [n, n])];
    side.replaceChildren(
      pcField(
        T("Название графика"),
        pcInput(w.name, { maxLength: 40 }, v => (w.name = v))
      ),
      pick(T("Что считать"), "data", entries(DATAS), true),
      pick(T("Как считать"), "measure", entries(MEASURES)),
      pick(T("Разложить по"), "group", dims, true),
      w.data === "both" || isSliced(w.type)
        ? ""
        : pick(T("Разделить цветом по"), "split", [["", T("Не разделять")], ...dims], true),
      pick(T("Вид"), "type", entries(TYPES), true),
      pick(T("Период"), "period", PC_PERIODS(), true),
      w.period === "custom"
        ? el(
            "div",
            { class: "pc-two" },
            ...["from", "to"].map(k => {
              const i = pcInput(w[k], { type: "date" }, v => {
                w[k] = v;
                preview();
              });
              return pcField(k === "from" ? T("С") : T("По"), i);
            })
          )
        : "",
      pick(T("Сортировка"), "sort", [
        ["value", T("По величине")],
        ["label", T("По алфавиту")],
      ]),
      DIMS[w.group][3]
        ? ""
        : pick(T("Сколько показать") + ": " + DIMS[w.group][0].toLowerCase(), "top", counts),
      split && split !== "type" && !DIMS[split][3]
        ? pick(T("Сколько показать") + ": " + DIMS[split][0].toLowerCase(), "partTop", counts)
        : "",
      ...(mergeDim(w)
        ? [
            pick(T("Что не вошло"), "rest", [
              ["join", T("Собрать в «Остальное»")],
              ["hide", T("Не показывать")],
            ]),
            mergeBox(),
          ]
        : []),
      ...(isSliced(w.type) || w.type === "radar" || w.type === "table"
        ? []
        : [
            pcField(
              T("Шкала графика"),
              pcSel(w.scale?.mode || "zero", scaleModes(), v => {
                w.scale = v === "zero" ? undefined : { ...w.scale, mode: v };
                form();
                preview();
              })
            ),
            w.scale?.mode === "own" ? scaleBounds(w.scale, preview) : "",
          ]),
      el("h2", {}, T("Фильтры графика")),
      el(
        "div",
        { class: "pc-bar" },
        ...pcControls(w.f, "e", preview, { type: false }).filter(Boolean)
      )
    );
  };
  form();
  sheet(
    source ? T("Настройка графика") : T("Новый график"),
    el(
      "div",
      { class: "pc-editor" },
      side,
      el(
        "div",
        {},
        total,
        box,
        el(
          "button",
          {
            type: "button",
            class: "main",
            onclick: () => {
              if (document.activeElement) document.activeElement.blur();
              const list = pcs().widgets.filter(x => x.id !== w.id);
              pcSet(
                "widgets",
                source ? pcs().widgets.map(x => (x.id === w.id ? w : x)) : [...list, w]
              );
              if (!source)
                pcSet("board", [{ id: w.id, w: w.w }, ...pcLayout().filter(x => x.id !== w.id)]);
              closeSheet();
              draw();
            },
          },
          T("Сохранить")
        ),
        el("button", { type: "button", class: "sec", onclick: closeSheet }, T("Отмена"))
      )
    )
  );
  $("sheet").classList.add("wide");
  preview();
}
TABS.board = [T("Обзор"), "chart"];
SCREENS.board = pcBoard;
