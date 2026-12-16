"use strict";
/* ===== Custom charts ===== */
const WDAY = d => (parseD(d).getDay() + 6) % 7;
function weekStart(d) {
  const a = parseD(d);
  a.setDate(a.getDate() - WDAY(d));
  return iso(a);
}
const SIZES = [10, 25, 50, 100, 250, 500, 1000];
/* each dimension: title, key of a record, label of a key, whether keys are ordered in time */
const DIMS = {
  cat: [T("Категория"), x => (x.cat ? root(x.cat) : ""), k => (k ? cname(k) : T("Без категории"))],
  sub: [T("Подкатегория"), x => x.cat || "", k => (k ? full(k) : T("Без категории"))],
  acc: [T("Счёт"), x => x.acc, k => aname(k)],
  group: [T("Группа счетов"), x => A[x.acc].group, k => k],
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
    k => (k == 0 ? T("до 10") : k == SIZES.length ? "1000+" : SIZES[k - 1] + "–" + SIZES[k]),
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
const MEASURES = {
  sum: T("Сумма"),
  count: T("Количество"),
  avg: T("Средняя"),
  max: T("Самая большая"),
  min: T("Самая маленькая"),
};
const DATAS = {
  exp: T("Расходы"),
  inc: T("Доходы"),
  both: T("Доходы и расходы"),
  net: T("Разница (доход − расход)"),
  trf: T("Переводы"),
};
const TYPES = {
  bar: T("Столбцы"),
  hbar: T("Полосы"),
  stack: T("Стопкой"),
  line: T("Линия"),
  area: T("Область"),
  donut: T("Кольцо"),
  polar: T("Лепестки"),
  radar: T("Паутина"),
  table: T("Таблица"),
};
const newChart = () => ({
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
  top: "10",
});
function customData(g) {
  const types = { exp: [EXP], inc: [INC], both: [INC, EXP], net: [INC, EXP], trf: [TRF] }[g.data];
  let r = range();
  if (g.range) r = g.range;
  else if (g.period != "screen") {
    const mode = S.mode,
      anchor = S.anchor;
    S.mode = g.period;
    S.anchor = today;
    r = range();
    S.mode = mode;
    S.anchor = anchor;
  }
  const num_ = s => (s === "" ? null : Math.round(Number(String(s).replace(",", ".")) * 100)),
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
        (x.type == TRF && g.accounts.includes(x.to))) &&
      (!g.cats.length || g.cats.includes(x.cat) || g.cats.includes(root(x.cat))) &&
      (!q || x.note.toLowerCase().includes(q)) &&
      (lo === null || !(x.byn < lo)) &&
      (hi === null || !(x.byn > hi))
  );
  const val = x => (g.data == "net" && x.type == EXP ? -x.byn : x.byn);
  const agg = l =>
    !l.length
      ? 0
      : g.measure == "count"
        ? l.length
        : (g.measure == "sum"
            ? l.reduce((s, x) => s + val(x), 0)
            : g.measure == "avg"
              ? l.reduce((s, x) => s + val(x), 0) / l.length
              : g.measure == "max"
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
  const [, key, label, ordered] = DIMS[g.group],
    groups = bucket(list, key);
  let keys = [...groups.keys()];
  if (ordered || g.sort == "label")
    keys.sort((a, b) =>
      typeof a == "number"
        ? a - b
        : label(a).localeCompare(label(b)) * (ordered ? 0 : 1) || String(a).localeCompare(String(b))
    );
  else keys.sort((a, b) => agg(groups.get(b)) - agg(groups.get(a)));
  if (!ordered) keys = keys.slice(0, +g.top || 100);
  const shown = new Set(keys),
    rest = list.filter(x => shown.has(key(x)));
  const split = g.data == "both" ? "type" : g.split;
  let series = [{ name: MEASURES[g.measure], data: keys.map(k => agg(groups.get(k))) }];
  if (split) {
    const [, sk, sl] = DIMS[split],
      parts = bucket(rest, sk),
      order = [...parts.keys()].sort((a, b) => parts.get(b).length - parts.get(a).length);
    const main = order.slice(0, order.length > 8 ? 7 : 8),
      lists = main.map(k => [sl(k), parts.get(k)]);
    if (order.length > main.length)
      lists.push([T("Остальное"), order.slice(main.length).flatMap(k => parts.get(k))]);
    series = lists.map(([name, l]) => {
      const m = bucket(l, key);
      return { name, data: keys.map(k => agg(m.get(k) || [])) };
    });
  }
  return { labels: keys.map(label), series, total: agg(rest), count: rest.length, range: r };
}
function renderCustom(body, g) {
  if (chart) {
    chart.destroy();
    chart = null;
  }
  const d = customData(g),
    fmt = v => (g.measure == "count" ? String(v) : money(v * 100));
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
  if (g.type != "table") {
    const round = ["donut", "polar", "radar"].includes(g.type),
      h = g.type == "hbar",
      type =
        { donut: "doughnut", polar: "polarArea", radar: "radar", line: "line", area: "line" }[
          g.type
        ] || "bar";
    const sets =
      g.type == "donut" || g.type == "polar"
        ? [
            d.series.length > 1
              ? {
                  label: T("Всего"),
                  data: d.labels.map((x, i) =>
                    Math.abs(d.series.reduce((s, p) => s + p.data[i], 0))
                  ),
                }
              : { label: d.series[0].name, data: d.series[0].data.map(Math.abs) },
          ]
        : d.series.map(p => ({ label: p.name, data: p.data }));
    sets.forEach((s, i) => {
      const one = type == "doughnut" || type == "polarArea" || (type == "bar" && sets.length == 1);
      s.backgroundColor = one
        ? s.data.map((x, j) => COLORS[j % 16])
        : COLORS[i % 16] + (g.type == "area" || g.type == "radar" ? "44" : "");
      if (type == "line" || type == "radar") {
        s.borderColor = COLORS[i % 16];
        s.backgroundColor = COLORS[i % 16] + "44";
        s.fill = g.type != "line";
        s.pointRadius = d.labels.length > 40 ? 0 : 3;
      }
    });
    const box = el("div", { class: "box" }),
      c = el("canvas");
    box.style.height =
      (h
        ? Math.max(
            240,
            d.labels.length * (g.split && g.type == "hbar" ? 14 * sets.length + 14 : 30) + 60
          )
        : g.type == "stack"
          ? 420
          : 320) + "px";
    box.append(c);
    body.append(box);
    chart = new Chart(c, {
      type,
      data: { labels: d.labels, datasets: sets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: h ? "y" : "x",
        scales: round
          ? {}
          : {
              x: { stacked: g.type == "stack", ticks: { maxRotation: 60 } },
              y: { stacked: g.type == "stack", ticks: { autoSkip: !h } },
            },
        plugins: {
          legend: {
            display: sets.length > 1 || type == "polarArea",
            position: "bottom",
            labels: { usePointStyle: true, pointStyle: "circle", boxWidth: 8, boxHeight: 8 },
          },
          tooltip: { callbacks: { label: i => (i.dataset.label || i.label) + ": " + fmt(i.raw) } },
        },
      },
    });
  }
  body.append(
    ...d.labels.slice(0, 200).map((l, i) =>
      el(
        "div",
        { class: "row item" },
        el(
          "div",
          { class: "grow" },
          l,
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
function pickMany(title, options, selected, done) {
  const set = new Set(selected);
  sheet(
    title,
    el(
      "div",
      { class: "pills" },
      ...options.map(([v, n]) => {
        const b = el(
          "button",
          {
            class: "pill" + (set.has(v) ? " on" : ""),
            onclick: () => {
              set.has(v) ? set.delete(v) : set.add(v);
              b.classList.toggle("on");
            },
          },
          n
        );
        return b;
      })
    ),
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          closeSheet();
          done([...set]);
        },
      },
      T("Готово")
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          closeSheet();
          done([]);
        },
      },
      T("Выбрать всё")
    )
  );
}
function pickCats(selected, done) {
  const set = new Set(selected);
  sheet(
    T("Категории"),
    catTree([...catsOf(EXP), ...catsOf(INC)], {
      isOn: id => set.has(id),
      pick: id => (set.has(id) ? set.delete(id) : set.add(id)),
    }),
    el(
      "button",
      {
        class: "main",
        style: "margin-top:10px",
        onclick: () => {
          closeSheet();
          done([...set]);
        },
      },
      T("Готово")
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          closeSheet();
          done([]);
        },
      },
      T("Выбрать всё")
    )
  );
}
function builder(v) {
  const g = S.draft,
    preview = el("div", { class: "card" }),
    refresh = () => renderCustom(preview, g);
  const field = (label, key, options) =>
    el(
      "div",
      {},
      el("small", {}, label),
      select(g[key], Object.entries(options), x => {
        g[key] = x;
        draw();
      })
    );
  const dims = Object.fromEntries(Object.entries(DIMS).map(([k, d]) => [k, d[0]]));
  const input = (key, props) => {
    const i = el("input", props);
    i.value = g[key];
    i.onchange = () => {
      g[key] = i.value.trim();
      refresh();
    };
    return i;
  };
  v.append(
    card(
      input("name", { placeholder: T("Название графика"), maxLength: 40 }),
      field(T("Что считать"), "data", DATAS),
      field(T("Как считать"), "measure", MEASURES),
      field(T("Разложить по"), "group", dims),
      g.data == "both"
        ? null
        : field(T("Разделить цветом по"), "split", { "": T("Не разделять"), ...dims }),
      field(T("Вид"), "type", TYPES),
      field(T("Период"), "period", {
        screen: T("Как выбрано вверху"),
        week: T("Эта неделя"),
        month: T("Этот месяц"),
        year: T("Этот год"),
        all: T("Всё время"),
      }),
      el(
        "div",
        { class: "pills" },
        el(
          "button",
          {
            class: "pill" + (g.accounts.length ? " on" : ""),
            onclick: () =>
              pickMany(T("Счета"), accOptions(true).slice(1), g.accounts, l => {
                g.accounts = l;
                draw();
              }),
          },
          T("Счета: ") + (g.accounts.length || T("все"))
        ),
        el(
          "button",
          {
            class: "pill" + (g.cats.length ? " on" : ""),
            onclick: () =>
              pickCats(g.cats, l => {
                g.cats = l;
                draw();
              }),
          },
          T("Категории: ") + (g.cats.length || T("все"))
        )
      ),
      input("note", { placeholder: T("Комментарий содержит") }),
      el(
        "div",
        { class: "cols", style: "margin:0" },
        el("div", {}, input("min", { placeholder: T("Сумма от"), inputMode: "decimal" })),
        el("div", {}, input("max", { placeholder: T("Сумма до"), inputMode: "decimal" }))
      ),
      field(T("Сортировка"), "sort", { value: T("По величине"), label: T("По алфавиту") }),
      field(T("Сколько показать"), "top", { 5: "5", 10: "10", 20: "20", 50: "50", 0: T("Все") })
    ),
    preview,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          g.name ||= DATAS[g.data] + " · " + DIMS[g.group][0].toLowerCase();
          g.id ||= "c:" + uid();
          const i = db.custom.findIndex(x => x.id == g.id);
          if (i < 0) db.custom.push(structuredCopy(g));
          else db.custom[i] = structuredCopy(g);
          save();
          toast(T("График сохранён"));
          openChart(g.id);
        },
      },
      T("Сохранить график")
    )
  );
  refresh();
}
function openBuilder(g) {
  S.tab = "stats";
  S.draft = g ? structuredCopy(g) : newChart();
  S.open = "builder";
  draw();
}
