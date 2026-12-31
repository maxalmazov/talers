import { late, provide } from "../late";
import { T } from "../i18n";
import {
  REST_COLOR,
  colorAt,
  EXP,
  INC,
  MS,
  TRF,
  WD,
  hourLabel,
  iso,
  parseD,
  ru,
  readAmount,
} from "../core/util";
import { A, S, aname, cname, db, full, money, root, today, typeOf } from "../core/model";
import { pkey, range } from "../core/period";
import { el } from "../ui/dom";
import { applyScale, scaleButton } from "../ui/scale";
import { curName } from "../core/currency";
import { chart, setChart } from "./stats-history";

provide({
  get DATAS() {
    return DATAS;
  },
  get DIMS() {
    return DIMS;
  },
  get MEASURES() {
    return MEASURES;
  },
  get renderCustom() {
    return renderCustom;
  },
});

/* ===== Custom charts ===== */
export const WDAY = d => (parseD(d).getDay() + 6) % 7;
export function weekStart(d) {
  const a = parseD(d);
  a.setDate(a.getDate() - WDAY(d));
  return iso(a);
}
export const SIZES = [10, 25, 50, 100, 250, 500, 1000];
/* each dimension: title, key of a record, label of a key, whether keys are ordered in time */
export const DIMS = {
  cat: [T("Категория"), x => (x.cat ? root(x.cat) : ""), k => (k ? cname(k) : T("Без категории"))],
  sub: [T("Подкатегория"), x => x.cat || "", k => (k ? full(k) : T("Без категории"))],
  acc: [T("Счёт"), x => x.acc, k => aname(k)],
  group: [T("Группа счетов"), x => typeOf(A[x.acc].group), k => late.typeName(k)],
  cur: [T("Валюта"), x => A[x.acc].cur, k => (db.cur[k] ? curName(k) : k)],
  note: [T("Комментарий"), x => x.note.trim().toLowerCase(), k => k || T("Без комментария")],
  type: [
    T("Тип операции"),
    x => x.type,
    k => [T("Доход"), T("Расход"), T("Перевод"), T("Корректировка")][k],
  ],
  size: [
    T("Размер суммы"),
    x => SIZES.filter(s => Math.abs(x.byn) >= s * 100).length,
    k => (k === 0 ? T("до 10") : k === SIZES.length ? "1000+" : SIZES[k - 1] + "–" + SIZES[k]),
    true,
  ],
  day: [T("День"), x => x.date, k => ru(k).slice(0, 5) + "." + k.slice(2, 4), true],
  week: [
    T("Неделя"),
    x => weekStart(x.date),
    k => T("с ") + ru(k).slice(0, 5) + "." + k.slice(2, 4),
    true,
  ],
  month: [T("Месяц"), x => pkey(x.date), k => MS[+k.slice(5) - 1] + " " + k.slice(2, 4), true],
  year: [T("Год"), x => pkey(x.date).slice(0, 4), k => k, true],
  wd: [T("День недели"), x => WDAY(x.date), k => WD[k], true],
  md: [T("Число месяца"), x => +x.date.slice(8), k => String(k), true],
  hour: [T("Час записи"), x => new Date(x.t).getHours(), hourLabel, true],
};
export const MEASURES = {
  sum: T("Сумма"),
  count: T("Количество"),
  avg: T("Средняя"),
  max: T("Самая большая"),
  min: T("Самая маленькая"),
};
export const DATAS = {
  exp: T("Расходы"),
  inc: T("Доходы"),
  both: T("Доходы и расходы"),
  net: T("Разница (доход − расход)"),
  trf: T("Переводы"),
};
export const TYPES = {
  bar: T("Столбцы"),
  hbar: T("Полосы"),
  stack: T("Стопкой"),
  line: T("Линия"),
  area: T("Область"),
  pie: T("Круг"),
  donut: T("Кольцо"),
  polar: T("Лепестки"),
  radar: T("Паутина"),
  table: T("Таблица"),
};
export const newChart = () => ({
  name: "",
  data: "exp",
  measure: "sum",
  group: "cat",
  split: "",
  type: "bar",
  period: "screen",
  accounts: [],
  cats: [],
  note: "",
  min: "",
  max: "",
  sort: "value",
  top: "0",
  partTop: "0",
  rest: "join",
  merge: [],
});
/** Pictures of one whole: each value is a slice, colors cannot divide it further. */
export const isSliced = type => type === "pie" || type === "donut" || type === "polar";
/** What the chart is divided into by color, "" for nothing. */
export const splitOf = g => (g.data === "both" ? "type" : isSliced(g.type) ? "" : g.split);
/** The dimension whose values may be put together: the colors, else the groups; "" for dates and such. */
export const mergeDim = g => {
  const d = splitOf(g) || g.group;
  return d === "type" || DIMS[d][3] ? "" : d;
};
/** A chart saved before 1.0.58 in the form of today; "10" was then the default nobody had chosen. */
export const upToDate = g =>
  g.rest ? g : { ...g, rest: "join", merge: [], partTop: "0", top: g.top === "10" ? "0" : g.top };
/** Every value of the dimension that can be put together, over all time, the largest first. */
export function mergeOptions(g): [string, string][] {
  const dim = mergeDim(g);
  if (!dim) return [];
  const d = customData({
    ...newChart(),
    ...upToDate(g),
    group: dim,
    split: "",
    data: g.data === "both" ? "exp" : g.data,
    type: "bar",
    period: "all",
    range: undefined,
    top: "0",
    merge: [],
    sort: "value",
  });
  return d.keys
    .map((k, i) => [String(k), d.labels[i]] as [string, string])
    .filter(x => x[0] !== REST);
}
const REST = "\0rest";
/* comments are endless: beyond these a picture says nothing */
const MOST = { note: [100, 20] };
export function customData(saved) {
  const g = upToDate(saved);
  const types = { exp: [EXP], inc: [INC], both: [INC, EXP], net: [INC, EXP], trf: [TRF] }[g.data];
  let r = range();
  if (g.range) r = g.range;
  else if (g.period !== "screen") {
    const mode = S.mode,
      anchor = S.anchor;
    S.mode = g.period;
    S.anchor = today;
    r = range();
    S.mode = mode;
    S.anchor = anchor;
  }
  /* a limit that is not a sum limits nothing */
  const num_ = s => (Number.isNaN(readAmount(s)) ? null : readAmount(s)),
    lo = num_(g.min),
    hi = num_(g.max),
    q = g.note.toLowerCase();
  const list = (g.list || db.tx).filter(
    x =>
      types.includes(x.type) &&
      x.date >= r[0] &&
      x.date <= r[1] &&
      (!g.accounts.length ||
        g.accounts.includes(x.acc) ||
        (x.type === TRF && g.accounts.includes(x.to))) &&
      (!g.cats.length || g.cats.includes(x.cat) || g.cats.includes(root(x.cat))) &&
      (!q || x.note.toLowerCase().includes(q)) &&
      (lo === null || !(x.byn < lo)) &&
      (hi === null || !(x.byn > hi))
  );
  const val = x => (g.data === "net" && x.type === EXP ? -x.byn : x.byn);
  const agg = l =>
    !l.length
      ? 0
      : g.measure === "count"
        ? l.length
        : (g.measure === "sum"
            ? l.reduce((s, x) => s + val(x), 0)
            : g.measure === "avg"
              ? l.reduce((s, x) => s + val(x), 0) / l.length
              : g.measure === "max"
                ? l.reduce((m, x) => Math.max(m, val(x)), -Infinity)
                : l.reduce((m, x) => Math.min(m, val(x)), Infinity)) / 100;
  const bucket = (l, key) => {
    const m = new Map();
    for (const x of l) {
      const k = key(x);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    return m;
  };
  const split = splitOf(g),
    [, key, name_, ordered] = DIMS[g.group],
    groups = bucket(list, key),
    label = k => (k === REST ? T("Остальное") : name_(k)),
    joins = mergeDim(g),
    merged = new Set((g.merge || []).map(String));
  /* the values shown on their own; what is over the limit or chosen by the user goes together */
  const cut = (all, dim, limit, part) => {
    const own = dim === joins ? all.filter(k => !merged.has(String(k))) : all;
    return own.slice(0, Math.min(+limit || Infinity, MOST[dim]?.[part] || Infinity));
  };
  let keys = [...groups.keys()];
  if (ordered || g.sort === "label")
    keys.sort((a, b) =>
      typeof a === "number"
        ? a - b
        : label(a).localeCompare(label(b)) * (ordered ? 0 : 1) || String(a).localeCompare(String(b))
    );
  else keys.sort((a, b) => agg(groups.get(b)) - agg(groups.get(a)));
  if (!ordered) {
    const all = keys;
    keys = cut(all, g.group, g.top, 0);
    if (keys.length < all.length && g.rest !== "hide") {
      const own = new Set(keys);
      groups.set(
        REST,
        all.filter(k => !own.has(k)).flatMap(k => groups.get(k))
      );
      keys.push(REST);
    }
  }
  const rest = keys.flatMap(k => groups.get(k));
  let series = [{ name: MEASURES[g.measure], data: keys.map(k => agg(groups.get(k))) }];
  if (split) {
    const [, sk, sl] = DIMS[split],
      inTime = DIMS[split][3],
      parts = bucket(rest, sk),
      order = [...parts.keys()].sort((a, b) =>
        inTime
          ? typeof a === "number"
            ? a - b
            : String(a).localeCompare(String(b))
          : Math.abs(agg(parts.get(b))) - Math.abs(agg(parts.get(a)))
      );
    const main = inTime ? order : cut(order, split, g.partTop, 1),
      lists = main.map(k => [sl(k), parts.get(k), false]);
    if (order.length > main.length && g.rest !== "hide") {
      const own = new Set(main);
      lists.push([T("Остальное"), order.filter(k => !own.has(k)).flatMap(k => parts.get(k)), true]);
    }
    const at = new Map(keys.flatMap((k, i) => groups.get(k).map(x => [x, i])));
    series = lists.map(([name, l, other]) => {
      const m = bucket(l, x => at.get(x));
      return { name, data: keys.map((k, i) => agg(m.get(i) || [])), ...(other ? { other } : {}) };
    });
    if (g.rest === "hide" && order.length > main.length) {
      const seen = lists.flatMap(l => l[1]);
      return { ...out(), total: agg(seen), count: seen.length };
    }
  }
  function out() {
    return {
      keys,
      labels: keys.map(label),
      series,
      total: agg(rest),
      count: rest.length,
      range: r,
    };
  }
  return out();
}
/** The colors of the groups of a chart, one each. */
export const groupColors = d => d.keys.map((k, i) => (k === REST ? REST_COLOR : colorAt(i)));
/** What Chart.js is given: the kind of chart, whether it has no axes, the sets of numbers with colors. */
export function chartSets(g, d) {
  const type =
      {
        pie: "pie",
        donut: "doughnut",
        polar: "polarArea",
        radar: "radar",
        line: "line",
        area: "line",
      }[g.type] || "bar",
    sliced = isSliced(g.type),
    colors = groupColors(d);
  const sets: any[] =
    sliced && d.series.length > 1
      ? [
          {
            label: T("Всего"),
            data: d.labels.map((x, i) => Math.abs(d.series.reduce((s, p) => s + p.data[i], 0))),
          },
        ]
      : d.series.map(p => ({ label: p.name, data: sliced ? p.data.map(Math.abs) : p.data }));
  sets.forEach((s, i) => {
    const color = d.series[i]?.other ? REST_COLOR : colorAt(i);
    s.backgroundColor =
      sliced || (type === "bar" && sets.length === 1)
        ? colors
        : color + (g.type === "area" || g.type === "radar" ? "44" : "");
    if (type === "line" || type === "radar") {
      s.borderColor = color;
      s.backgroundColor = color + "44";
      s.fill = g.type !== "line";
      s.pointRadius = d.labels.length > 40 ? 0 : 3;
    }
  });
  return { type, round: sliced || type === "radar", sets };
}
export function renderCustom(body, g) {
  if (chart) {
    chart.destroy();
    setChart(null);
  }
  const d = customData(g),
    fmt = v => (g.measure === "count" ? String(v) : money(v * 100));
  body.replaceChildren(
    el(
      "div",
      { class: "row" },
      el("h2", {}, g.name || DATAS[g.data] + " · " + DIMS[g.group][0].toLowerCase()),
      el("b", {}, fmt(Math.round(d.total * 100) / 100))
    ),
    el("small", {}, ru(d.range[0]) + " – " + ru(d.range[1]) + T(" · записей: ") + d.count)
  );
  if (!d.labels.length)
    return body.append(el("div", { class: "item" }, T("Нет данных. Измените период или фильтры.")));
  if (g.type !== "table") {
    const { type, round, sets } = chartSets(g, d),
      h = g.type === "hbar",
      /* the names of many parts take rows under the picture and must not squeeze it */
      legend = sets.length > 1 || type === "polarArea",
      names = legend ? (type === "polarArea" ? d.labels.length : sets.length) : 0;
    if (!round)
      body.append(
        scaleButton(g.scale, s => {
          g.scale = s;
          if (!s) delete g.scale;
          /* in the builder it is saved with the chart */
          if (db.custom?.includes(g)) late.save();
          late.draw();
        })
      );
    const box = el("div", { class: "box" }),
      c = el("canvas");
    box.style.height =
      (h
        ? Math.max(240, d.labels.length * (sets.length > 1 ? 14 * sets.length + 14 : 30) + 60)
        : g.type === "stack"
          ? 420
          : 320) +
      Math.max(0, Math.ceil(names / 3) - 2) * 22 +
      "px";
    box.append(c);
    body.append(box);
    setChart(
      new Chart(
        c,
        applyScale(
          {
            type,
            data: { labels: d.labels, datasets: sets },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              indexAxis: h ? "y" : "x",
              scales: round
                ? {}
                : {
                    x: { stacked: g.type === "stack", ticks: { maxRotation: 60 } },
                    y: { stacked: g.type === "stack", ticks: { autoSkip: !h } },
                  },
              plugins: {
                legend: {
                  display: legend,
                  position: "bottom",
                  labels: { usePointStyle: true, pointStyle: "circle", boxWidth: 8, boxHeight: 8 },
                },
                tooltip: {
                  callbacks: { label: i => (i.dataset.label || i.label) + ": " + fmt(i.raw) },
                },
              },
            },
          },
          g.scale
        )
      )
    );
  }
  const sliced = isSliced(g.type),
    colors = groupColors(d),
    values = d.labels.map((x, i) => d.series.reduce((s, p) => s + p.data[i], 0)),
    whole = values.reduce((s, v) => s + Math.abs(v), 0);
  body.append(
    ...d.labels.slice(0, 200).map((l, i) =>
      el(
        "div",
        { class: "row item" },
        el(
          "div",
          { class: "grow" },
          sliced ? el("span", { style: "color:" + colors[i] }, "● ") : null,
          l,
          sliced && whole ? " · " + ((Math.abs(values[i]) / whole) * 100).toFixed(1) + "%" : null,
          d.series.length > 1
            ? el(
                "small",
                {},
                d.series
                  .filter(p => p.data[i])
                  .map(p => p.name + ": " + fmt(Math.round(p.data[i] * 100) / 100))
                  .join(" · ")
              )
            : null
        ),
        d.series.length > 1
          ? null
          : el("div", { class: "sum" }, fmt(Math.round(d.series[0].data[i] * 100) / 100))
      )
    )
  );
}
