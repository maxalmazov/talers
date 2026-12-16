"use strict";
/* More chart types; returns false for ids handled elsewhere */
function extraChart(id, c) {
  const {
    body,
    r,
    all,
    list,
    kind,
    word,
    B,
    cats,
    catTotal,
    show,
    bar,
    line,
    head,
    catKey,
    scoped,
  } = c;
  const color = i => COLORS[i % 16],
    wd = d => (parseD(d).getDay() + 6) % 7;
  const count = (l, key) => {
    const m = new Map();
    for (const x of l) {
      const k = key(x);
      m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const hbar = (labels, data, label, extra = {}) =>
    show(
      "bar",
      labels,
      [
        bar(
          label,
          data,
          labels.map((x, i) => color(i))
        ),
      ],
      { axis: "y", height: Math.max(220, labels.length * 28 + 40), ...extra }
    );
  const noted = list.filter(x => x.note),
    key = x => x.note.trim().toLowerCase();
  const stacked = (labels, groups, pick, names, extra = {}) =>
    show(
      "bar",
      labels,
      groups.map((g, i) => bar(names[i], pick(g), color(i))),
      { stacked: true, height: 440, ...extra }
    );
  const byTop = (items, keyFn) => {
    const top = group(items, keyFn)
      .slice(0, 7)
      .map(x => x[0]);
    return {
      keys: [...top, null],
      match: (x, k) => (k === null ? !top.includes(keyFn(x)) : keyFn(x) == k),
    };
  };
  const days = Math.round((parseD(r[1]) - parseD(r[0])) / 864e5) + 1;
  if (id == "tree") {
    head(word + T(": карта категорий"));
    const box = el("div", { class: "tree" });
    body.append(box);
    const cut = (l, x, y, w, h) => {
      if (!l.length) return;
      if (l.length == 1) {
        const [[cid, s], i] = l[0];
        const d = el(
          "div",
          {},
          w > 12 && h > 6 ? cname(cid) + " " + Math.round((s / catTotal) * 100) + "%" : ""
        );
        d.style.cssText =
          "left:" +
          x +
          "%;top:" +
          y +
          "%;width:" +
          w +
          "%;height:" +
          h +
          "%;background:" +
          color(i);
        d.onclick = () => notify(cname(cid) + ": " + money(s));
        box.append(d);
        return;
      }
      const t = l.reduce((a, v) => a + v[0][1], 0);
      let acc = 0,
        n = 0;
      while (n < l.length - 1 && acc + l[n][0][1] / 2 < t / 2) acc += l[n++][0][1];
      n = n || 1;
      const f = l.slice(0, n).reduce((a, v) => a + v[0][1], 0) / t;
      if (w >= h) {
        cut(l.slice(0, n), x, y, w * f, h);
        cut(l.slice(n), x + w * f, y, w * (1 - f), h);
      } else {
        cut(l.slice(0, n), x, y, w, h * f);
        cut(l.slice(n), x, y + h * f, w, h * (1 - f));
      }
    };
    cut(
      cats.filter(x => x[1] > 0).map((x, i) => [x, i]),
      0,
      0,
      100,
      100
    );
  } else if (id == "subcats") {
    const g = group(list, x => x.cat);
    head(word + T(" по подкатегориям"));
    hbar(
      g.map(a => full(a[0])),
      g.map(a => a[1] / 100),
      word
    );
  } else if (id == "pareto") {
    let s = 0;
    const pct = cats.map(a => ((s += a[1]) / catTotal) * 100);
    head(T("Парето: накопленная доля категорий"));
    show(
      "line",
      cats.map(a => cname(a[0])),
      [line(T("Накоплено"), pct, 0, true)],
      { pct: true, max: 100 }
    );
  } else if (id == "catcount") {
    const g = count(scoped, catKey);
    head(T("Число операций по категориям"));
    hbar(
      g.map(a => cname(a[0])),
      g.map(a => a[1]),
      T("Операций"),
      { plain: true }
    );
  } else if (id == "catavg") {
    const n = new Map(count(scoped, catKey)),
      g = cats.map(([k, s]) => [k, s / n.get(k)]).sort((a, b) => b[1] - a[1]);
    head(T("Средний чек по категориям"));
    hbar(
      g.map(a => cname(a[0])),
      g.map(a => a[1] / 100),
      T("Средний чек")
    );
  } else if (id == "catchange") {
    head(T("Изменение к прошлому периоду"));
    if (!["week", "month", "year"].includes(S.mode)) {
      body.append(el("small", {}, T("Выберите неделю, месяц или год")));
      return true;
    }
    const prev = inPeriod(range(shiftAnchor(-1))).filter(
      x => x.type == kind && catMatch(x) && noteMatch(x) && (!drill || root(x.cat) == drill)
    );
    const m = new Map(cats);
    for (const [k, s] of group(prev, catKey)) m.set(k, (m.get(k) || 0) - s);
    const g = [...m].filter(a => a[1]).sort((a, b) => b[1] - a[1]);
    show(
      "bar",
      g.map(a => cname(a[0])),
      [
        bar(
          T("Изменение"),
          g.map(a => a[1] / 100),
          g.map(a => (a[1] > 0 ? "#d9663f" : "#4a9e5c"))
        ),
      ],
      { axis: "y", height: Math.max(220, g.length * 28 + 40) }
    );
  } else if (id == "budget") {
    const month = pkey(S.anchor),
      lim = budgetFor(month),
      ids = Object.keys(lim).filter(k => C[k]),
      m = db.tx.filter(x => x.type == EXP && pkey(x.date) == month && touches(x, S.acc));
    head(T("Бюджет и факт, ") + MONTHS[+month.slice(5) - 1] + " " + month.slice(0, 4));
    show(
      "bar",
      ids.map(full),
      [
        bar(
          T("Бюджет"),
          ids.map(k => lim[k] / 100),
          "#a9b8b3"
        ),
        bar(
          T("Факт"),
          ids.map(
            k => m.reduce((s, x) => (x.cat == k || root(x.cat) == k ? s + x.byn : s), 0) / 100
          ),
          "#d9663f"
        ),
      ],
      { axis: "y", height: Math.max(260, ids.length * 40 + 60) }
    );
  } else if (id == "acccat") {
    const accs = group(list, x => x.acc)
        .slice(0, 10)
        .map(a => a[0]),
      t = byTop(list, x => root(x.cat));
    head(word + T(": из чего складываются по счетам"));
    stacked(
      accs.map(aname),
      t.keys,
      k =>
        accs.map(
          a => list.reduce((s, x) => (x.acc == a && t.match(x, k) ? s + x.byn : s), 0) / 100
        ),
      t.keys.map(k => (k === null ? T("Остальное") : cname(k))),
      { axis: "y", height: accs.length * 40 + 200 }
    );
  } else if (id == "accflow") {
    const accs = [...new Set(all.filter(x => x.type < TRF).map(x => x.acc))],
      v = t =>
        accs.map(
          a =>
            sum(
              all.filter(x => x.acc == a),
              t
            ) / 100
        );
    head(T("Приход и расход по счетам"));
    show(
      "bar",
      accs.map(aname),
      [bar(T("Доходы"), v(INC), "#4a9e5c"), bar(T("Расходы"), v(EXP), "#d9663f")],
      { axis: "y", height: Math.max(240, accs.length * 44 + 60) }
    );
  } else if (id == "acctime") {
    const t = byTop(list, x => x.acc);
    head(word + T(" счетов во времени"));
    stacked(
      B.labels,
      t.keys,
      k =>
        B.series(
          list.filter(x => t.match(x, k)),
          kind
        ),
      t.keys.map(k => (k === null ? T("Остальные") : aname(k)))
    );
  } else if (id == "acctrans") {
    const g = group(
      all.filter(x => x.type == TRF),
      x => aname(x.acc) + " → " + aname(x.to)
    ).slice(0, 25);
    head(T("Переводы между счетами"));
    hbar(
      g.map(a => a[0]),
      g.map(a => a[1] / 100),
      T("Переведено")
    );
  } else if (id == "days") {
    head(word + T(" по дням"));
    if (days > 400) {
      body.append(el("small", {}, T("Выберите период до года")));
      return true;
    }
    const m = new Map(group(list, x => x.date)),
      keys = [];
    for (const d = parseD(r[0]); iso(d) <= r[1]; d.setDate(d.getDate() + 1)) keys.push(iso(d));
    show(
      "bar",
      keys.map(k => k.slice(8) + "." + k.slice(5, 7)),
      [
        bar(
          word,
          keys.map(k => (m.get(k) || 0) / 100),
          "#14665a"
        ),
      ]
    );
  } else if (id == "topdays") {
    const g = group(list, x => x.date).slice(0, 20);
    head(T("Самые крупные дни"));
    hbar(
      g.map(a => ru(a[0])),
      g.map(a => a[1] / 100),
      word
    );
  } else if (id == "wdavg") {
    const n = [0, 0, 0, 0, 0, 0, 0],
      v = [0, 0, 0, 0, 0, 0, 0],
      end = r[1] < today ? r[1] : today;
    for (const d = parseD(r[0]); iso(d) <= end; d.setDate(d.getDate() + 1))
      n[(d.getDay() + 6) % 7]++;
    list.forEach(x => {
      if (x.date <= end) v[wd(x.date)] += x.byn / 100;
    });
    head(T("В среднем за один такой день"));
    show("bar", WD, [
      bar(
        word,
        v.map((s, i) => (n[i] ? s / n[i] : 0)),
        "#3b78b5"
      ),
    ]);
  } else if (id == "wdcat") {
    const t = byTop(list, x => root(x.cat));
    head(T("Дни недели по категориям"));
    stacked(
      WD,
      t.keys,
      k =>
        WD.map(
          (n, i) =>
            list.reduce((s, x) => (wd(x.date) == i && t.match(x, k) ? s + x.byn : s), 0) / 100
        ),
      t.keys.map(k => (k === null ? T("Остальное") : cname(k)))
    );
  } else if (id == "hours") {
    const v = Array(24).fill(0);
    list.forEach(x => (v[new Date(x.t).getHours()] += x.byn / 100));
    head(word + T(" по времени суток"));
    body.append(el("small", {}, T("По времени, указанному в записи")));
    show(
      "bar",
      v.map((x, i) => hourLabel(i)),
      [bar(word, v, "#8a5bb0")]
    );
  } else if (id == "notecount") {
    const g = count(noted, key).slice(0, 25);
    head(T("Самые частые комментарии"));
    hbar(
      g.map(a => a[0].slice(0, 22)),
      g.map(a => a[1]),
      T("Раз"),
      { plain: true }
    );
  } else if (id == "notetime") {
    const t = byTop(noted, key);
    t.keys.pop();
    head(T("Топ комментариев во времени"));
    stacked(
      B.labels,
      t.keys,
      k =>
        B.series(
          noted.filter(x => key(x) == k),
          kind
        ),
      t.keys.map(k => k.slice(0, 18))
    );
  } else if (id == "notecat") {
    head(T("Комментарии внутри категорий"));
    for (const [cid, s] of cats) {
      const l = noted.filter(x => catKey(x) == cid);
      if (!l.length) continue;
      body.append(
        el(
          "details",
          {},
          el("summary", {}, cname(cid) + " — " + money(s)),
          ...group(l, key)
            .slice(0, 10)
            .map(([n, v]) =>
              el(
                "div",
                { class: "row item" },
                el("div", { class: "grow" }, n),
                el("div", { class: "sum" }, money(v))
              )
            )
        )
      );
    }
  } else if (id == "rate") {
    const i = B.series(all, INC),
      e = B.series(all, EXP);
    head(T("Норма сбережений, % от дохода"));
    body.append(el("small", {}, T("Отрезки без дохода показаны нулём; ниже −100% обрезано")));
    show(
      "bar",
      B.labels,
      [
        bar(
          T("Сбережено"),
          i.map((v, k) => (v ? Math.max(-100, ((v - e[k]) / v) * 100) : 0)),
          "#4a9e5c"
        ),
      ],
      { pct: true }
    );
  } else if (id == "count") {
    head(T("Число операций во времени"));
    const m = {};
    list.forEach(x => {
      const k = B.key(x.date);
      m[k] = (m[k] || 0) + 1;
    });
    show(
      "bar",
      B.labels,
      [
        bar(
          T("Операций"),
          B.keys.map(k => m[k] || 0),
          "#6b7a8f"
        ),
      ],
      { plain: true }
    );
  } else if (id == "hist") {
    const edges = [0, 10, 25, 50, 100, 250, 500, 1000, Infinity],
      v = edges
        .slice(1)
        .map((hi, i) => list.filter(x => x.byn / 100 >= edges[i] && x.byn / 100 < hi).length);
    head(T("Сколько операций какого размера, Br"));
    show(
      "bar",
      ["<10", "10–25", "25–50", "50–100", "100–250", "250–500", "500–1000", "1000+"],
      [bar(T("Операций"), v, "#2aa6a1")],
      { plain: true }
    );
  } else return false;
  return true;
}
function history(v) {
  const box = el("div");
  const fill = () => {
    const q = S.q.toLowerCase();
    const list = inPeriod().filter(
      x =>
        (S.kind < 0 || x.type == S.kind) &&
        catMatch(x) &&
        (!q || (searchText(x) + " " + (x.cat ? full(x.cat).toLowerCase() : "")).includes(q))
    );
    box.replaceChildren(
      card(
        el(
          "h2",
          {},
          T("Найдено: ") +
            list.length +
            (S.kind == INC || S.kind == EXP ? " · " + money(sum(list, S.kind)) : "")
        ),
        ...recordList(list, S.shown),
        list.length > S.shown
          ? el(
              "button",
              {
                class: "sec",
                onclick: () => {
                  S.shown += 200;
                  fill();
                },
              },
              T("Показать ещё")
            )
          : null
      )
    );
  };
  const search = el("input", { placeholder: T("Поиск по комментарию или категории"), value: S.q });
  search.oninput = () => {
    S.q = search.value;
    S.shown = 100;
    fill();
  };
  v.append(
    accSelect(
      S.acc,
      a => {
        S.acc = a;
        draw();
      },
      { all: true }
    ),
    el(
      "div",
      { class: "two" },
      select(
        String(S.kind),
        [
          ["-1", T("Все операции")],
          ["1", T("Расходы")],
          ["0", T("Доходы")],
          ["2", T("Переводы")],
          ["3", T("Корректировки")],
        ],
        k => {
          S.kind = +k;
          S.cat = "";
          draw();
        }
      ),
      S.kind == INC || S.kind == EXP
        ? catSelect(S.cat, catsOf(S.kind), T("Все категории"), c => {
            S.cat = c;
            draw();
          })
        : null
    ),
    search,
    box
  );
  fill();
}
/* Charts */
let chart = null,
  drill = "";
function buckets(r) {
  const days = Math.round((parseD(r[1]) - parseD(r[0])) / 864e5) + 1,
    unit = days <= 62 ? "d" : days <= 1100 ? "m" : "y";
  const key = d => (unit == "d" ? d : unit == "m" ? pkey(d) : pkey(d).slice(0, 4)),
    keys = [];
  for (const d = parseD(r[0]); iso(d) <= r[1]; d.setDate(d.getDate() + 1)) {
    const k = key(iso(d));
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  const labels = keys.map(k =>
    unit == "d"
      ? k.slice(8) + "." + k.slice(5, 7)
      : unit == "m"
        ? MS[+k.slice(5) - 1] + " " + k.slice(2, 4)
        : k
  );
  return {
    keys,
    labels,
    key,
    series: (list, type) => {
      const m = {};
      for (const x of list)
        if (x.type == type) {
          const k = key(x.date);
          m[k] = (m[k] || 0) + x.byn;
        }
      return keys.map(k => (m[k] || 0) / 100);
    },
  };
}
function draw_chart(body) {
  if (chart) {
    chart.destroy();
    chart = null;
  }
  body.replaceChildren();
  const r = range(),
    all = inPeriod(r).filter(noteMatch),
    kind = S.kind == INC ? INC : EXP,
    word = kind == INC ? T("Доходы") : T("Расходы");
  const list = all.filter(x => x.type == kind && catMatch(x)),
    total = list.reduce((s, x) => s + x.byn, 0),
    B = buckets(r);
  const catKey = x => (drill && root(x.cat) == drill ? x.cat : root(x.cat));
  const scoped = drill ? list.filter(x => root(x.cat) == drill) : list,
    cats = group(scoped, catKey),
    catTotal = cats.reduce((s, c) => s + c[1], 0);
  const show = (type, labels, datasets, extra = {}) => {
    if (!datasets.some(d => d.data.some(v => v))) {
      body.append(el("small", {}, T("Нет данных за этот период")));
      return;
    }
    const box = el("div", { class: "box" });
    if (extra.height) box.style.height = extra.height + "px";
    const c = el("canvas");
    box.append(c);
    body.append(box);
    const round = ["doughnut", "polarArea", "radar"].includes(type);
    chart = new Chart(c, {
      type,
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 350 },
        indexAxis: extra.axis || "x",
        interaction: {
          mode: round || extra.axis ? "nearest" : "index",
          intersect: !!(round || extra.axis),
        },
        scales: round
          ? {}
          : {
              x: { stacked: !!extra.stacked, ticks: { maxRotation: 60, autoSkip: true } },
              y: {
                stacked: !!extra.stacked,
                beginAtZero: true,
                ticks: { autoSkip: !extra.axis },
                ...(extra.max ? { max: extra.max } : {}),
              },
            },
        plugins: {
          legend: {
            display: datasets.length > 1 || type == "polarArea",
            position: "bottom",
            labels: { usePointStyle: true, pointStyle: "circle", boxWidth: 8, boxHeight: 8 },
          },
          tooltip: {
            callbacks: {
              label: i =>
                (i.dataset.label || i.label) +
                ": " +
                (extra.pct
                  ? i.raw.toFixed(1) + "%"
                  : extra.plain
                    ? String(i.raw)
                    : money(i.raw * 100)),
            },
          },
        },
        onClick: extra.click,
      },
    });
  };
  const line = (label, data, i, fill) => ({
    label,
    data,
    borderColor: COLORS[i % 16],
    backgroundColor: COLORS[i % 16] + (fill ? "33" : ""),
    fill: !!fill,
    tension: 0,
    pointRadius: data.length > 40 ? 0 : 3,
  });
  const bar = (label, data, color) => ({ label, data, backgroundColor: color });
  const table = rows =>
    body.append(
      ...rows.map(([a, b, c]) =>
        el(
          "div",
          { class: "row item" },
          el("div", { class: "grow" }, a, c ? el("div", {}, el("small", {}, c)) : null),
          el("div", { class: "sum" }, b)
        )
      )
    );
  const catTable = () => {
    if (drill)
      body.append(
        el(
          "button",
          {
            class: "sec",
            onclick: () => {
              drill = "";
              draw_chart(body);
            },
          },
          T("← Все категории")
        )
      );
    body.append(
      ...cats.map(([id, s], i) => {
        const row = el(
          "div",
          { class: "row item" },
          el(
            "div",
            { class: "grow" },
            el("span", { style: "color:" + COLORS[i % 16] }, "● "),
            cname(id) + " · " + ((s / catTotal) * 100).toFixed(1) + "%"
          ),
          el("div", { class: "sum" }, money(s))
        );
        row.onclick = () => {
          if (!drill && db.cats.some(c => c.parent == id)) {
            drill = id;
            draw_chart(body);
          } else {
            S.cat = id;
            S.kind = kind;
            S.q = S.nq;
            S.shown = 100;
            S.tab = "records";
            S.sub = "find";
            draw();
          }
        };
        return row;
      })
    );
  };
  const head = t => body.append(el("h2", {}, t));
  const id = S.chart;
  if (id == "loan") return loanChart(body, { show, table, head, bar });
  if (id == "donut" || id == "bars" || id == "polar") {
    head(word + (drill ? ": " + cname(drill) : "") + " — " + money(catTotal));
    const labels = cats.map(c => cname(c[0])),
      data = cats.map(c => c[1] / 100),
      colors = cats.map((c, i) => COLORS[i % 16]);
    if (id == "bars")
      show("bar", labels, [bar(word, data, colors)], {
        axis: "y",
        height: Math.max(220, cats.length * 28 + 40),
      });
    else
      show(id == "donut" ? "doughnut" : "polarArea", labels, [{ data, backgroundColor: colors }], {
        height: Math.min(520, 320 + cats.length * 8),
      });
    catTable();
  } else if (id == "accounts") {
    const g = group(list, x => x.acc);
    head(word + T(" по счетам — ") + money(total));
    show(
      "doughnut",
      g.map(a => aname(a[0])),
      [{ data: g.map(a => a[1] / 100), backgroundColor: g.map((a, i) => COLORS[i % 16]) }]
    );
    table(g.map(([a, s]) => [aname(a), money(s), ((s / total) * 100).toFixed(1) + "%"]));
  } else if (id == "flow") {
    head(T("Доходы и расходы"));
    show("bar", B.labels, [
      bar(T("Доходы"), B.series(all, INC), "#4a9e5c"),
      bar(T("Расходы"), B.series(all, EXP), "#d9663f"),
    ]);
    table([
      [T("Доходы"), money(sum(all, INC))],
      [T("Расходы"), money(sum(all, EXP))],
      [T("Разница"), money(sum(all, INC) - sum(all, EXP))],
    ]);
  } else if (id == "net") {
    const i = B.series(all, INC),
      e = B.series(all, EXP),
      n = i.map((v, k) => v - e[k]);
    head(T("Доходы минус расходы"));
    show("bar", B.labels, [
      bar(
        T("Разница"),
        n,
        n.map(v => (v < 0 ? "#d9663f" : "#4a9e5c"))
      ),
    ]);
  } else if (id == "trend") {
    head(word + T(" во времени"));
    show("line", B.labels, [line(word, B.series(list, kind), kind == INC ? 5 : 1, true)]);
    table([
      [T("Всего"), money(total)],
      [T("В среднем за отрезок"), money(total / B.keys.length)],
      [
        T("В среднем за день"),
        money(total / (Math.round((parseD(r[1]) - parseD(r[0])) / 864e5) + 1)),
      ],
      [T("Операций"), String(list.length)],
    ]);
  } else if (id == "avg") {
    const s = B.series(list, kind),
      n = Math.min(s.length, B.keys[0]?.length == 10 ? 7 : 3),
      m = s.map((v, i) => {
        const p = s.slice(Math.max(0, i - n + 1), i + 1);
        return p.reduce((a, b) => a + b, 0) / p.length;
      });
    head(T("Скользящее среднее (") + n + ")");
    show("line", B.labels, [line(word, s, 9), line(T("Среднее"), m, 1)]);
  } else if (id == "stack" || id == "share") {
    const top = cats.slice(0, 8).map(c => c[0]),
      names = [...top.map(cname), ...(cats.length > 8 ? [T("Остальное")] : [])];
    const sets = top.map(c =>
      B.series(
        scoped.filter(x => catKey(x) == c),
        kind
      )
    );
    if (cats.length > 8)
      sets.push(
        B.series(
          scoped.filter(x => !top.includes(catKey(x))),
          kind
        )
      );
    const pct = id == "share";
    if (pct) {
      const t = B.keys.map((k, i) => sets.reduce((s, d) => s + d[i], 0));
      sets.forEach(d => d.forEach((v, i) => (d[i] = t[i] ? (v / t[i]) * 100 : 0)));
    }
    head(word + T(": категории во времени"));
    show(
      "bar",
      B.labels,
      sets.map((d, i) => bar(names[i], d, COLORS[i])),
      { stacked: true, height: 440, pct, max: pct ? 100 : 0 }
    );
  } else if (id == "cum") {
    const run = a => {
      let s = 0;
      return a.map(v => (s += v));
    };
    head(word + T(" нарастающим итогом"));
    const sets = [line(T("Этот период"), run(B.series(list, kind)), 0, true)];
    if (["week", "month", "year"].includes(S.mode)) {
      const pr = range(shiftAnchor(-1)),
        P = buckets(pr);
      sets.push(
        line(
          T("Прошлый период"),
          run(
            P.series(
              inPeriod(pr).filter(x => catMatch(x) && noteMatch(x)),
              kind
            )
          ),
          9
        )
      );
    }
    show("line", B.labels, sets);
  } else if (id == "years") {
    const src = db.tx.filter(
        x => x.type == kind && touches(x, S.acc) && catMatch(x) && noteMatch(x)
      ),
      years = [...new Set(src.map(x => pkey(x.date).slice(0, 4)))];
    const data = years.map(y =>
      MS.map(
        (m, i) =>
          src.reduce((s, x) => (pkey(x.date) == y + "-" + pad(i + 1) ? s + x.byn : s), 0) / 100
      )
    );
    head(word + T(" по месяцам, все годы"));
    body.append(el("small", {}, T("Нажмите на год в легенде, чтобы скрыть его")));
    show(
      "line",
      MS,
      years.map((y, i) => line(y, data[i], i)),
      { height: 420 }
    );
    table(years.map((y, i) => [y, money(data[i].reduce((a, b) => a + b, 0) * 100)]));
  } else if (id == "weekday" || id == "radar") {
    const d = [0, 0, 0, 0, 0, 0, 0];
    list.forEach(x => (d[(parseD(x.date).getDay() + 6) % 7] += x.byn / 100));
    head(word + T(" по дням недели"));
    if (id == "radar") show("radar", WD, [line(word, d, 0, true)]);
    else show("bar", WD, [bar(word, d, "#3b78b5")]);
  } else if (id == "monthday") {
    const d = Array(31).fill(0);
    list.forEach(x => (d[+x.date.slice(8) - 1] += x.byn / 100));
    head(word + T(" по числам месяца"));
    show(
      "bar",
      d.map((v, i) => i + 1),
      [bar(word, d, "#8a5bb0")]
    );
  } else if (id == "balance" || id == "accbal") {
    /* replay all history; value in Br uses today's rates */
    const ids = accIds(S.acc).length
        ? accIds(S.acc)
        : db.accounts.filter(a => !a.gone && (id != "balance" || !a.excluded)).map(a => a.id),
      run = {},
      series = Object.fromEntries(ids.map(a => [a, []]));
    const src = db.tx;
    let p = 0;
    const step = x => {
      for (const [a, v] of moves(x)) run[a] = (run[a] || 0) + v;
    };
    while (p < src.length && src[p].date < r[0]) step(src[p++]);
    for (const k of B.keys) {
      while (p < src.length && src[p].date <= r[1] && B.key(src[p].date) <= k) step(src[p++]);
      ids.forEach(a => series[a].push(toByn(run[a] || 0, a) / 100));
    }
    if (id == "balance") {
      head(T("Капитал, Br"));
      show("line", B.labels, [
        line(
          T("Баланс"),
          B.keys.map((k, i) => ids.reduce((s, a) => s + series[a][i], 0)),
          0,
          true
        ),
      ]);
    } else {
      const used = ids
        .filter(a => series[a].some(v => Math.abs(v) >= 1))
        .sort(
          (a, b) => Math.max(...series[b].map(Math.abs)) - Math.max(...series[a].map(Math.abs))
        );
      head(T("Балансы счетов, Br"));
      show(
        "line",
        B.labels,
        used.map((a, i) => line(aname(a), series[a], i)),
        { height: 440 }
      );
    }
    body.append(el("small", {}, T("Валютные счета пересчитаны по текущему курсу")));
  } else if (id == "heat") {
    const y = pkey(S.anchor).slice(0, 4),
      yb = ybounds(y),
      days = {};
    db.tx.forEach(x => {
      if (x.type == kind && between(x, yb) && touches(x, S.acc) && catMatch(x) && noteMatch(x))
        days[x.date] = (days[x.date] || 0) + x.byn;
    });
    const vals = Object.values(days).sort((a, b) => a - b),
      hi = vals[Math.floor(vals.length * 0.95)] || 1;
    head(word + T(" по дням, ") + y);
    const g = el("div", { class: "heat" }),
      d = parseD(yb[0]),
      info = el("div", {}, T("Нажмите на день"));
    for (let i = 0; i < (d.getDay() + 6) % 7; i++)
      g.append(el("i", { style: "visibility:hidden" }));
    for (; iso(d) <= yb[1]; d.setDate(d.getDate() + 1)) {
      const k = iso(d),
        v = days[k] || 0;
      g.append(
        el("i", {
          onclick: () => (info.textContent = ru(k) + ": " + money(v)),
          style: v ? "background:rgba(20,102,90," + (0.2 + 0.8 * Math.min(1, v / hi)) + ")" : "",
        })
      );
    }
    body.append(g, info);
    table(
      Object.entries(days)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([k, v]) => [ru(k), money(v)])
    );
  } else if (id == "notes") {
    const g = group(
      list.filter(x => x.note),
      x => x.note.trim().toLowerCase()
    ).slice(0, 20);
    head(word + T(": топ комментариев"));
    show(
      "bar",
      g.map(a => a[0].slice(0, 22)),
      [
        bar(
          word,
          g.map(a => a[1] / 100),
          "#2aa6a1"
        ),
      ],
      { axis: "y", height: g.length * 28 + 40 }
    );
  } else if (id == "top") {
    head(T("Крупнейшие операции: ") + word.toLowerCase());
    body.append(
      ...list
        .slice()
        .sort((a, b) => b.byn - a.byn)
        .slice(0, 30)
        .map(record)
    );
  } else if (
    extraChart(id, {
      body,
      r,
      all,
      list,
      total,
      kind,
      word,
      B,
      cats,
      catTotal,
      show,
      bar,
      line,
      table,
      head,
      catKey,
      scoped,
    })
  ) {
    // drawn by the loan chart itself
  } else if (id == "table") {
    head(T("Доходы, расходы, разница"));
    table(
      B.keys
        .map((k, i) => [
          B.labels[i],
          money((B.series(all, INC)[i] - B.series(all, EXP)[i]) * 100),
          "+" + money(B.series(all, INC)[i] * 100) + "   −" + money(B.series(all, EXP)[i] * 100),
        ])
        .reverse()
    );
  }
}
/* Charts: a catalogue of questions, then one chart per screen */
const CATALOG = {
  cat: [
    ["donut", "🍩", T("Доли категорий"), T("Что съедает больше всего")],
    ["bars", "📊", T("Рейтинг категорий"), T("От большего к меньшему")],
    ["subcats", "🔎", T("Подкатегории"), T("Подробный рейтинг")],
    ["tree", "🧩", T("Карта расходов"), T("Размер плитки равен сумме")],
    ["catchange", "↕️", T("Что изменилось"), T("Против прошлого периода")],
    ["budget", "🎯", T("Бюджет и факт"), T("Где вышли за лимит")],
    ["catavg", "🧾", T("Средний чек"), T("Сколько стоит одна покупка")],
    ["catcount", "🔢", T("Частота покупок"), T("Число операций")],
    ["pareto", "📐", T("Парето"), T("Что даёт основную сумму")],
    ["polar", "🌸", T("Лепестки"), T("Категории по кругу")],
  ],
  time: [
    ["flow", "⚖️", T("Доходы и расходы"), T("Два столбца рядом")],
    ["trend", "📈", T("Динамика"), T("Растут или падают траты")],
    ["net", "➕", T("Разница"), T("Плюс или минус по периодам")],
    ["stack", "🧱", T("Категории во времени"), T("Из чего складывались траты")],
    ["share", "🥧", T("Доли во времени"), T("Проценты категорий")],
    ["cum", "⛰️", T("Нарастающим итогом"), T("Сравнение с прошлым периодом")],
    ["years", "🗓️", T("Год к году"), T("Месяцы разных лет")],
    ["rate", "🐷", T("Норма сбережений"), T("Сколько остаётся от дохода")],
    ["avg", "〰️", T("Сглаженный тренд"), T("Без случайных скачков")],
    ["count", "🔢", T("Число записей"), T("По периодам")],
    ["table", "📋", T("Таблица"), T("Все цифры списком")],
  ],
  days: [
    ["days", "📆", T("По дням"), T("Каждый день периода")],
    ["heat", "🟩", T("Календарь года"), T("Яркие дни дороже")],
    ["topdays", "🔥", T("Дорогие дни"), T("Рекордные траты")],
    ["weekday", "📅", T("Дни недели"), T("Суммы")],
    ["wdavg", "➗", T("Средний день"), T("Среднее по дням недели")],
    ["wdcat", "🎨", T("Неделя и категории"), T("Что и в какой день")],
    ["radar", "🕸️", T("Паутина недели"), T("Форма вашей недели")],
    ["monthday", "🔟", T("Числа месяца"), T("Когда в месяце траты")],
    ["hours", "🕒", T("Время суток"), T("По времени записи")],
  ],
  acc: [
    ["loan", "🏦", T("Обслуживание кредита"), T("Тело долга и проценты")],
    ["balance", "💎", T("Капитал"), T("Как менялся общий баланс")],
    ["accbal", "📉", T("Балансы счетов"), T("Каждый счёт отдельно")],
    ["accounts", "💳", T("Расходы по счетам"), T("Откуда платите")],
    ["acccat", "🧮", T("Счета и категории"), T("На что идёт каждый счёт")],
    ["accflow", "🔄", T("Приход и расход"), T("По каждому счёту")],
    ["acctime", "⏳", T("Счета во времени"), T("Расходы по периодам")],
    ["acctrans", "🔁", T("Переводы"), T("Между какими счетами")],
  ],
  note: [
    ["notes", "💬", T("Топ по сумме"), T("Комментарии с большими тратами")],
    ["notecount", "♻️", T("Самые частые"), T("Повторяющиеся покупки")],
    ["notetime", "🕰️", T("Во времени"), T("Главные комментарии")],
    ["notecat", "🗂️", T("Внутри категорий"), T("Что скрывается в каждой")],
    ["top", "🏆", T("Крупнейшие операции"), T("Тридцать самых больших")],
  ],
};
const GROUPS = Object.values(CATALOG).map(l => ["", l.map(c => [c[0], c[2]])]);
const chartInfo = id =>
  id.startsWith("c:")
    ? (g => g && [id, "🛠️", g.name, T("Свой график")])(db.custom.find(x => x.id == id))
    : Object.values(CATALOG)
        .flat()
        .find(c => c[0] == id);
const chartName = id => chartInfo(id)?.[2] || T("График");
function openChart(id) {
  S.tab = "stats";
  S.open = id;
  S.chart = id;
  S.cat = "";
  S.nq = "";
  drill = "";
  draw();
}
function toggleFav(id) {
  db.favs = db.favs.includes(id) ? db.favs.filter(x => x != id) : [...db.favs, id];
  save();
  draw();
}
const chartRow = c =>
  el(
    "div",
    { class: "row item tap", onclick: () => openChart(c[0]) },
    el("div", { class: "ico" }, c[1]),
    el("div", { class: "grow" }, c[2], el("small", {}, c[3])),
    el("small", {}, "›")
  );
function statsScreen(v) {
  if (S.open == "budget_screen") return budgetScreen(v);
  if (S.open == "builder") return builder(v);
  db.favs = db.favs.filter(chartInfo);
  if (!S.open) {
    const titles = Object.fromEntries(LAYOUTS.stats[1]);
    const section = k => {
      const l = CATALOG[k],
        all = S.more == k;
      return card(
        el("h2", {}, titles[k]),
        ...(all ? l : l.slice(0, 3)).map(chartRow),
        el(
          "button",
          {
            class: "link",
            onclick: () => {
              S.more = all ? "" : k;
              draw();
            },
          },
          all ? T("Свернуть") : T("Ещё ") + (l.length - 3)
        )
      );
    };
    const render = {
      favs: () =>
        db.favs.length
          ? card(el("h2", {}, T("Избранное")), ...db.favs.map(chartInfo).map(chartRow))
          : null,
    };
    render.my = () =>
      card(
        el("h2", {}, T("Мои графики")),
        ...db.custom.map(g => chartRow(chartInfo(g.id))),
        el(
          "button",
          { class: "main", style: "margin:8px 0 0", onclick: () => openBuilder() },
          T("＋ Создать свой график")
        )
      );
    Object.keys(CATALOG).forEach(k => (render[k] = () => section(k)));
    v.append(
      el(
        "div",
        {
          class: "card tap row",
          onclick: () => {
            S.open = "budget_screen";
            S.mode = "month";
            draw();
          },
        },
        el("div", { class: "ico" }, "🎯"),
        el("div", { class: "grow" }, T("Бюджеты"), el("small", {}, T("Лимиты по категориям"))),
        el("small", {}, "›")
      )
    );
    return blocks(v, "stats", render);
  }
  if (S.chart.startsWith("c:")) {
    const g = db.custom.find(x => x.id == S.chart);
    if (!g) {
      S.open = "";
      return statsScreen(v);
    }
    v.append(
      el(
        "div",
        { class: "pills" },
        el("button", { class: "pill", onclick: () => openBuilder(g) }, T("✎ Изменить")),
        el(
          "button",
          {
            class: "pill",
            onclick: () => {
              confirmBox(T("Удалить этот график?"), () => {
                db.custom = db.custom.filter(x => x != g);
                db.favs = db.favs.filter(x => x != g.id);
                save();
                S.open = "";
                draw();
              });
            },
          },
          T("Удалить")
        )
      )
    );
    const body = el("div", { class: "card" });
    v.append(
      body,
      aboutChart(
        T("Ваш график. Считает: ") +
          DATAS[g.data].toLowerCase() +
          " (" +
          MEASURES[g.measure].toLowerCase() +
          ")" +
          T("; разбивка: ") +
          DIMS[g.group][0].toLowerCase() +
          ". " +
          T("Чем выше значение, тем больше вклад этой части.")
      )
    );
    return renderCustom(body, g);
  }
  const kind = S.kind == INC ? INC : EXP;
  if (S.cat && (!C[S.cat] || C[S.cat].type != kind)) S.cat = "";
  const pill = (t, clear) => el("button", { class: "pill on", onclick: clear }, t + " ✕");
  v.append(
    el("small", { style: "display:block;margin-bottom:10px" }, chartInfo(S.chart)[3]),
    S.chart == "loan"
      ? ""
      : el(
          "div",
          { class: "pills" },
          el("button", { class: "pill", onclick: filters }, T("⚙ Фильтры")),
          el(
            "button",
            {
              class: "pill",
              onclick: () => {
                S.kind = kind == EXP ? INC : EXP;
                S.cat = "";
                drill = "";
                draw();
              },
            },
            (kind == EXP ? T("Расходы") : T("Доходы")) + " ⇄"
          ),
          S.acc
            ? pill(accIds(S.acc).map(aname).join(", "), () => {
                S.acc = "";
                draw();
              })
            : null,
          S.cat
            ? pill(cname(S.cat), () => {
                S.cat = "";
                drill = "";
                draw();
              })
            : null,
          S.nq
            ? pill("«" + S.nq + "»", () => {
                S.nq = "";
                draw();
              })
            : null
        )
  );
  const body = el("div", { class: "card" });
  v.append(body);
  draw_chart(body);
  if (CHART_INFO[S.chart]) v.append(aboutChart(L(CHART_INFO[S.chart])));
}
function canPeriod() {
  return (
    (S.tab == "records" && S.sub != "find") || S.tab == "records" || (S.tab == "stats" && !!S.open)
  );
}
function periodSheet() {
  if ((S.tab == "records" && (S.sub == "cal" || S.sub == "months")) || S.open == "budget_screen")
    return;
  const from = dateField(S.from),
    to = dateField(S.to);
  sheet(
    T("Период"),
    el(
      "div",
      { class: "pills" },
      ...[
        ["week", T("Неделя")],
        ["month", T("Месяц")],
        ["year", T("Год")],
        ["all", T("Всё время")],
      ].map(([m, n]) =>
        el(
          "button",
          {
            class: "pill" + (S.mode == m ? " on" : ""),
            onclick: () => {
              S.mode = m;
              S.anchor = today;
              closeSheet();
              draw();
            },
          },
          n
        )
      )
    ),
    el("small", {}, T("Свои даты")),
    from,
    to,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          S.from = from.value || S.from;
          S.to = to.value || S.to;
          S.mode = "custom";
          closeSheet();
          draw();
        },
      },
      T("Показать эти даты")
    )
  );
}
function favSettings(v) {
  db.favs = db.favs.filter(chartInfo);
  const row = (id, extra) => {
    const c = chartInfo(id),
      on = db.favs.includes(id);
    return el(
      "div",
      { class: "row item" },
      el("button", {
        class: "switch" + (on ? " on" : ""),
        ariaLabel: c[2],
        onclick: () => {
          if (!on) {
            const l = layout("home");
            l.find(x => x.id == "favs").on = true;
            setLayout("home", l);
          }
          toggleFav(id);
        },
      }),
      el("div", { class: "grow" }, c[1] + "  " + c[2]),
      ...(extra || [])
    );
  };
  const move = (i, d) => {
    [db.favs[i], db.favs[i + d]] = [db.favs[i + d], db.favs[i]];
    save();
    draw();
  };
  if (db.favs.length)
    v.append(
      card(
        el("h2", {}, T("Выбранные")),
        ...db.favs.map((id, i) =>
          row(id, [
            el("button", { class: "move", disabled: i == 0, onclick: () => move(i, -1) }, "↑"),
            el(
              "button",
              { class: "move", disabled: i == db.favs.length - 1, onclick: () => move(i, 1) },
              "↓"
            ),
          ])
        )
      )
    );
  const titles = Object.fromEntries(LAYOUTS.stats[1]),
    section = (t, ids) => {
      ids = ids.filter(id => !db.favs.includes(id));
      if (ids.length) v.append(card(el("h2", {}, t), ...ids.map(id => row(id))));
    };
  section(
    T("Мои графики"),
    db.custom.map(g => g.id)
  );
  for (const k in CATALOG)
    section(
      titles[k],
      CATALOG[k].map(c => c[0])
    );
}
/* ===== What every chart shows and how to read it [ru, en, be] ===== */
const CHART_INFO = {
  donut: [
    "Круг расходов, разделённый по категориям: чем больше сектор, тем большая доля денег туда ушла. Если один-два сектора занимают больше половины, экономить стоит начинать с них.",
    "A ring split by category: the bigger the slice, the larger share of money went there. If one or two slices take over half, start saving there.",
    "Кола расходаў па катэгорыях: чым большы сектар, тым большая доля грошай пайшла туды. Калі адзін-два сектары займаюць больш за палову, пачынайце эканоміць з іх.",
  ],
  bars: [
    "Категории, выстроенные от самой дорогой к самой дешёвой. Видно, что на первом месте и насколько оно отрывается от остальных.",
    "Categories from the most expensive to the cheapest. It shows what comes first and how far ahead it is.",
    "Катэгорыі ад самай дарагой да самай таннай. Відаць, што на першым месцы і наколькі яно адрываецца.",
  ],
  subcats: [
    "Рейтинг по подкатегориям, без объединения в большие группы. Помогает найти конкретную статью, например пиво внутри алкоголя.",
    "A ranking by subcategory, not merged into big groups. Helps to find the exact item, such as beer within alcohol.",
    "Рэйтынг па падкатэгорыях. Дапамагае знайсці канкрэтны артыкул, напрыклад піва ўнутры алкаголю.",
  ],
  tree: [
    "Каждая категория — плитка, площадь которой равна сумме. Одним взглядом видно, что занимает бюджет.",
    "Each category is a tile whose area equals the amount. You see at a glance what fills the budget.",
    "Кожная катэгорыя — плітка, плошча якой роўная суме. Адразу відаць, што займае бюджэт.",
  ],
  catchange: [
    "Насколько расходы по каждой категории изменились против прошлого такого же периода. Рост показывает, где траты ускорились, снижение — где удалось сэкономить.",
    "How each category changed against the previous period of the same length. Growth shows where spending sped up, a drop shows where you saved.",
    "Наколькі змяніліся расходы па катэгорыях супраць мінулага перыяду. Рост — дзе траты паскорыліся, зніжэнне — дзе ўдалося зэканоміць.",
  ],
  budget: [
    "Сравнивает лимит и фактические траты по категориям. Если факт выше лимита, это перерасход: урежьте траты или пересмотрите лимит.",
    "Compares the limit with actual spending per category. Above the limit means overspending: cut back or revise the limit.",
    "Параўноўвае ліміт і фактычныя траты. Калі факт вышэйшы, гэта перарасход: скараціце траты або перагледзьце ліміт.",
  ],
  catavg: [
    "Средняя сумма одной покупки в категории. Высокий чек — редкие крупные траты, низкий — частые мелкие.",
    "The average size of one purchase in a category. High means rare large spending, low means frequent small ones.",
    "Сярэдняя сума адной пакупкі. Высокі чэк — рэдкія буйныя траты, нізкі — частыя дробныя.",
  ],
  catcount: [
    "Сколько раз вы платили в каждой категории. Много мелких покупок часто незаметно складываются в большую сумму.",
    "How many times you paid in each category. Many small purchases quietly add up to a large sum.",
    "Колькі разоў вы плацілі ў кожнай катэгорыі. Шмат дробных пакупак непрыкметна складаюцца ў вялікую суму.",
  ],
  pareto: [
    "Категории идут слева направо от самой крупной, а линия показывает, какую долю расходов они набирают вместе. Всё, что левее отметки 80%, решает результат: экономить стоит там.",
    "Categories run from the largest, and the line shows what share of spending they reach together. Those left of the 80% mark decide the result: save there.",
    "Катэгорыі ідуць ад самай буйной, а лінія паказвае, якую долю расходаў яны набіраюць разам. Усё лявей за 80% вырашае вынік.",
  ],
  polar: [
    "Категории по кругу: длина лепестка показывает сумму. Удобно, чтобы увидеть перекос в одну сторону.",
    "Categories around a circle: petal length is the amount. Handy for seeing a lean to one side.",
    "Катэгорыі па крузе: даўжыня пялёстка паказвае суму. Зручна, каб убачыць перакос.",
  ],
  flow: [
    "Доходы и расходы рядом по каждому периоду. Если столбец расходов выше, в этом периоде вы тратили запасы или брали в долг.",
    "Income and expenses side by side for each period. A taller expense bar means you used savings or borrowed then.",
    "Даходы і расходы побач па кожным перыядзе. Калі расход вышэйшы, вы трацілі запасы або пазычалі.",
  ],
  trend: [
    "Как меняется сумма во времени. Линия вверх — траты растут, вниз — сокращаются; одиночный пик обычно означает крупную покупку.",
    "How the amount changes over time. Up means spending grows, down means it shrinks; a lone spike is usually a big purchase.",
    "Як мяняецца сума з часам. Лінія ўверх — траты растуць, уніз — скарачаюцца; адзіночны пік — буйная пакупка.",
  ],
  net: [
    "Доход минус расход по периодам. Выше нуля — удалось отложить, ниже нуля — потрачено больше, чем получено.",
    "Income minus expenses by period. Above zero you saved, below zero you spent more than you received.",
    "Даход мінус расход. Вышэй за нуль — удалося адкласці, ніжэй — патрачана больш, чым атрымана.",
  ],
  stack: [
    "Каждый столбец — все расходы периода, цвета — категории. Видно, из-за чего период получился дорогим.",
    "Each bar is all spending in a period, colours are categories. You see why a period was expensive.",
    "Кожны слупок — усе расходы перыяду, колеры — катэгорыі. Відаць, чаму перыяд выйшаў дарагім.",
  ],
  share: [
    "Доли категорий в процентах от расходов каждого периода. Показывает, как меняются привычки независимо от общей суммы.",
    "Category shares as a percentage of each period. Shows how habits change regardless of the total.",
    "Долі катэгорый у працэнтах. Паказвае, як мяняюцца звычкі незалежна ад агульнай сумы.",
  ],
  cum: [
    "Расходы, складываемые день за днём, против прошлого периода. Если текущая линия выше прошлой, вы тратите быстрее.",
    "Spending added up day by day, against the previous period. A current line above the old one means you spend faster.",
    "Расходы, што назапашваюцца, супраць мінулага перыяду. Калі цяперашняя лінія вышэйшая, вы траціце хутчэй.",
  ],
  years: [
    "Одни и те же месяцы разных лет. Помогает увидеть сезонность: отпуск, подарки, подготовку к школе.",
    "The same months in different years. Helps to see seasons: holidays, gifts, back to school.",
    "Адны і тыя ж месяцы розных гадоў. Дапамагае ўбачыць сезоннасць.",
  ],
  rate: [
    "Какой процент дохода остаётся после расходов. 20% и выше — хороший запас; отрицательное значение — расходы больше дохода.",
    "What percentage of income is left after expenses. 20% or more is a good margin; negative means expenses exceed income.",
    "Які працэнт даходу застаецца пасля расходаў. 20% і больш — добры запас; адмоўнае — расходы большыя за даход.",
  ],
  avg: [
    "Расходы, усреднённые по соседним периодам: случайные скачки сглажены. Показывает настоящее направление.",
    "Spending averaged over neighbouring periods, so random spikes are smoothed. Shows the real direction.",
    "Расходы, усярэдненыя па суседніх перыядах. Паказвае сапраўдны кірунак.",
  ],
  count: [
    "Сколько операций было в каждом периоде. Рост при той же сумме означает больше мелких покупок.",
    "How many operations each period had. More of them for the same total means more small purchases.",
    "Колькі аперацый было ў кожным перыядзе. Больш пры той жа суме — больш дробных пакупак.",
  ],
  table: [
    "Доход, расход и разница за каждый отрезок периода списком, без рисунка. Для точной сверки.",
    "Income, expenses and the difference for each part of the period as a list. For exact checking.",
    "Даход, расход і розніца за кожны адрэзак спісам. Для дакладнай зверкі.",
  ],
  days: [
    "Сумма за каждый день периода. Высокие столбцы — дни крупных трат.",
    "The total for every day of the period. Tall bars are days of big spending.",
    "Сума за кожны дзень перыяду. Высокія слупкі — дні буйных трат.",
  ],
  heat: [
    "Год по дням: чем насыщеннее клетка, тем больше потрачено. Видны дорогие недели и дни без трат.",
    "A year by days: the stronger the colour of a cell, the more was spent. Shows expensive weeks and no-spend days.",
    "Год па днях: чым ярчэйшая клетка, тым больш патрачана.",
  ],
  topdays: [
    "Самые дорогие дни периода. Стоит проверить, были ли эти траты запланированы.",
    "The most expensive days of the period. Check whether that spending was planned.",
    "Самыя дарагія дні перыяду. Праверце, ці былі гэтыя траты запланаваны.",
  ],
  weekday: [
    "Суммы по дням недели. Пик в выходные обычно означает кафе, развлечения и импульсные покупки.",
    "Totals by weekday. A weekend peak usually means cafés, fun and impulse buys.",
    "Сумы па днях тыдня. Пік у выхадныя — звычайна кавярні і імпульсныя пакупкі.",
  ],
  wdavg: [
    "Средняя трата в конкретный день недели. Честнее суммы: учитывает, сколько таких дней было.",
    "Average spending on each weekday. Fairer than totals because it accounts for how many such days there were.",
    "Сярэдняя трата ў пэўны дзень тыдня. Улічвае, колькі такіх дзён было.",
  ],
  wdcat: [
    "Что именно вы покупаете в разные дни недели. Цвета — категории.",
    "What you buy on different weekdays. Colours are categories.",
    "Што вы купляеце ў розныя дні тыдня. Колеры — катэгорыі.",
  ],
  radar: [
    "Форма недели: чем дальше точка от центра, тем дороже этот день.",
    "The shape of your week: the further a point from the centre, the costlier that day.",
    "Форма тыдня: чым далей пункт ад цэнтра, тым даражэйшы дзень.",
  ],
  monthday: [
    "Траты по числам месяца. Всплески после зарплаты и даты регулярных платежей.",
    "Spending by day of month. Shows jumps after payday and dates of regular payments.",
    "Траты па датах месяца. Усплёскі пасля зарплаты і даты рэгулярных плацяжоў.",
  ],
  hours: [
    "В какое время суток добавлены записи. Отражает время ввода, а не всегда время покупки.",
    "The time of day records were added. It reflects entry time, not always purchase time.",
    "У які час сутак дададзены запісы. Гэта час уводу, а не заўсёды час пакупкі.",
  ],
  balance: [
    "Все ваши деньги минус долги на каждую дату. Линия вверх — вы богатеете; ниже нуля — долги больше денег. Счета, исключённые из подсчёта, не входят.",
    "All your money minus debts on each date. Up means you are getting richer; below zero means debts exceed money. Excluded accounts are left out.",
    "Усе грошы мінус даўгі на кожную дату. Лінія ўверх — вы багацееце; ніжэй за нуль — даўгі большыя за грошы. Выключаныя рахункі не ўваходзяць.",
  ],
  accbal: [
    "Остаток каждого счёта отдельно. Видно, где копятся деньги и какие долги уменьшаются.",
    "The balance of each account. Shows where money piles up and which debts shrink.",
    "Астатак кожнага рахунку. Відаць, дзе збіраюцца грошы і якія даўгі змяншаюцца.",
  ],
  accounts: [
    "С каких счетов и карт вы платите чаще всего.",
    "Which accounts and cards you pay from most.",
    "З якіх рахункаў і картак вы плаціце найбольш.",
  ],
  acccat: [
    "На что идут деньги с каждого счёта.",
    "What the money from each account goes on.",
    "На што ідуць грошы з кожнага рахунку.",
  ],
  accflow: [
    "Поступления и расходы по каждому счёту. Счёт, где расход больше прихода, пополняется переводами.",
    "Money in and out per account. An account spending more than it receives is topped up by transfers.",
    "Прыход і расход па кожным рахунку. Калі расход большы, рахунак папаўняецца пераводамі.",
  ],
  acctime: [
    "Расходы по периодам с разбивкой по счетам. Показывает, как менялся способ оплаты.",
    "Spending by period split by account. Shows how your way of paying changed.",
    "Расходы па перыядах з падзелам па рахунках.",
  ],
  acctrans: [
    "Переводы между своими счетами. Это не расходы: деньги просто переехали. Платежи по кредиту и рассрочке тоже здесь.",
    "Transfers between your own accounts. Not expenses: money just moved. Loan and instalment payments are here too.",
    "Пераводы паміж сваімі рахункамі. Гэта не расходы. Плацяжы па крэдыце і растэрміноўцы таксама тут.",
  ],
  notes: [
    "Комментарии, на которые ушло больше всего денег: магазины, услуги, конкретные вещи.",
    "Comments that took the most money: shops, services, specific things.",
    "Каментарыі, на якія пайшло найбольш грошай: крамы, паслугі, рэчы.",
  ],
  notecount: [
    "Самые повторяющиеся покупки по комментариям. Это привычки, которые проще всего изменить.",
    "The most repeated purchases by comment. These habits are the easiest to change.",
    "Пакупкі, што паўтараюцца часцей за ўсё. Гэтыя звычкі прасцей за ўсё змяніць.",
  ],
  notetime: [
    "Как менялись траты по главным комментариям во времени.",
    "How spending on the main comments changed over time.",
    "Як мяняліся траты па галоўных каментарыях.",
  ],
  notecat: [
    "Что скрывается внутри категорий: какие комментарии составляют сумму.",
    "What is inside categories: which comments make up the total.",
    "Што ўнутры катэгорый: якія каментарыі складаюць суму.",
  ],
  top: [
    "Тридцать самых крупных операций периода. Обычно именно они объясняют дорогой месяц.",
    "The thirty largest operations of the period. They usually explain an expensive month.",
    "Трыццаць самых буйных аперацый. Звычайна яны тлумачаць дарагі месяц.",
  ],
};
const aboutChart = text =>
  el(
    "div",
    { class: "card about" },
    el("h2", {}, "💡 " + T("Что показывает этот график")),
    el("div", {}, text)
  );
/* loan: transfers to the debt account are principal, one expense category is interest */
function loanSetup() {
  db.loan ??= {
    accs: db.accounts.filter(a => !a.gone && a.name.toLowerCase() == "debt").map(a => a.id),
    cat: db.cats.find(c => c.name.toLowerCase() == "bank commission")?.id || "",
  };
  return db.loan;
}
function loanChart(body, { show, table, head, bar }) {
  const L_ = loanSetup(),
    accs = L_.accs.filter(id => A[id]),
    cat = C[L_.cat] ? L_.cat : "";
  head(T("Обслуживание кредита"));
  body.append(
    el(
      "div",
      { class: "pills" },
      el(
        "button",
        {
          class: "pill on",
          onclick: () =>
            pickMany(
              T("Счета долга"),
              db.accounts.filter(a => !a.gone).map(a => [a.id, aname(a.id)]),
              L_.accs,
              l => {
                L_.accs = l;
                save();
                draw();
              }
            ),
        },
        T("Счета долга: ") + (accs.map(id => A[id].name).join(", ") || "—")
      )
    ),
    el("small", {}, T("Категория процентов")),
    catSelect(cat, catsOf(EXP), T("Категория процентов"), v => {
      L_.cat = v;
      save();
      draw();
    })
  );
  if (!accs.length || !cat)
    return body.append(el("small", {}, T("Выберите счёт долга и категорию процентов")));
  const principal = x => x.type == TRF && accs.includes(x.to) && !accs.includes(x.acc),
    interest = x => x.type == EXP && (x.cat == cat || root(x.cat) == cat);
  const mine = db.tx.filter(x => principal(x) || interest(x)),
    cur = pkey(S.anchor);
  let keys = [];
  if (S.mode == "year") keys = [...Array(12)].map((_, i) => cur.slice(0, 4) + "-" + pad(i + 1));
  else if (S.mode == "all" && mine.length)
    for (let k = pkey(mine[0].date); k <= pkey(mine[mine.length - 1].date); k = keyShift(k, 1))
      keys.push(k);
  else keys = [...Array(12)].map((_, i) => keyShift(cur, i - 11));
  const sums = f =>
    keys.map(k => mine.reduce((s, x) => (f(x) && pkey(x.date) == k ? s + x.byn : s), 0));
  const p = sums(principal),
    i = sums(interest),
    total = a => a.reduce((s, x) => s + x, 0);
  const bal = balances(),
    left = accs.reduce((s, a) => s + Math.min(0, toByn(bal[a] || 0, a)), 0),
    recent = p.filter(Boolean).slice(-3),
    avg = recent.length ? total(recent) / recent.length : 0;
  show(
    "bar",
    keys.map(k => MS[+k.slice(5) - 1] + " " + k.slice(2, 4)),
    [
      bar(
        T("Тело долга"),
        p.map(x => x / 100),
        "#6c63d9"
      ),
      bar(
        T("Проценты"),
        i.map(x => x / 100),
        "#f08a6b"
      ),
    ],
    { stacked: true, height: 340 }
  );
  table([
    [T("Погашено тела долга"), money(total(p))],
    [T("Уплачено процентов"), money(total(i))],
    [T("Всего на кредит"), money(total(p) + total(i))],
    [T("Остаток долга сейчас"), money(-left)],
    ...(avg
      ? [
          [T("Средний платёж по телу"), money(avg)],
          [T("Примерно осталось месяцев"), String(Math.ceil(-left / avg))],
        ]
      : []),
  ]);
  body.append(
    el(
      "small",
      {},
      T("Показаны 12 месяцев до выбранного; в режимах «Год» и «Всё время» — весь период.")
    )
  );
  table(
    keys
      .map((k, n) =>
        p[n] || i[n]
          ? [
              MONTHS[+k.slice(5) - 1] + " " + k.slice(0, 4),
              money(p[n] + i[n]),
              T("тело ") + num(p[n]) + " · " + T("проценты ") + num(i[n]),
            ]
          : null
      )
      .filter(Boolean)
      .reverse()
  );
}
CHART_INFO.loan = [
  "Сколько уходит на кредит по месяцам: фиолетовое — погашение самого долга (переводы на счёт долга), оранжевое — проценты банку. Чем больше доля фиолетового, тем быстрее тает долг. Срок до погашения — приблизительная оценка по трём последним платежам.",
  "What the loan takes each month: purple is repayment of the debt itself (transfers to the debt account), orange is interest to the bank. The more purple, the faster the debt shrinks. Months left is a rough estimate from the last three payments.",
  "Колькі ідзе на крэдыт па месяцах: фіялетавае — пагашэнне самога доўгу, аранжавае — працэнты банку. Чым больш фіялетавага, тым хутчэй тае доўг. Тэрмін — прыблізная ацэнка па трох апошніх плацяжах.",
];
