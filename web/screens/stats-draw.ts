import { late } from "../late";
import { T } from "../i18n";
import { REST_COLOR, colorAt, EXP, INC, MS, WD, iso, pad, parseD, ru } from "../core/util";
import {
  S,
  aname,
  cname,
  db,
  group,
  money,
  moves,
  root,
  toByn,
  A,
  worthThen,
  today,
} from "../core/model";
import {
  accIds,
  between,
  catMatch,
  inPeriod,
  noteMatch,
  pkey,
  range,
  shiftAnchor,
  sum,
  touches,
  ybounds,
} from "../core/period";
import { el, tappable } from "../ui/dom";
import { applyScale, hasScale, scaleButton } from "../ui/scale";
import { record } from "./records";
import { extraChart } from "./stats-extra";
import { buckets, chart, drill, joinSmall, legendRows, setChart, setDrill } from "./stats-history";

export function draw_chart(body) {
  if (chart) {
    chart.destroy();
    setChart(null);
  }
  body.replaceChildren();
  const r = range(),
    all = inPeriod(r).filter(noteMatch),
    kind = S.kind === INC ? INC : EXP,
    word = kind === INC ? T("Доходы") : T("Расходы");
  const list = all.filter(x => x.type === kind && catMatch(x)),
    total = list.reduce((s, x) => s + x.byn, 0),
    B = buckets(r);
  const catKey = x => (drill && root(x.cat) === drill ? x.cat : root(x.cat));
  const scoped = drill ? list.filter(x => root(x.cat) === drill) : list,
    cats = group(scoped, catKey),
    catTotal = cats.reduce((s, c) => s + c[1], 0);
  const show = (type, labels, datasets, extra: any = {}) => {
    if (type === "doughnut" && db.pieFull) type = "pie";
    if (!datasets.some(d => d.data.some(v => v))) {
      body.append(el("small", {}, T("Нет данных за этот период")));
      return;
    }
    const scale = db.scales?.[S.chart];
    if (hasScale(type))
      body.append(
        scaleButton(scale, s => {
          db.scales = { ...db.scales, [S.chart]: s };
          if (!s) delete db.scales[S.chart];
          late.save();
          late.draw();
        })
      );
    const box = el("div", { class: "box" });
    if (extra.height) box.style.height = extra.height + "px";
    const c = el("canvas");
    box.append(c);
    body.append(box);
    const round = ["doughnut", "pie", "polarArea", "radar"].includes(type);
    setChart(
      new Chart(
        c,
        applyScale(
          {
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
                  display: datasets.length > 1 || type === "polarArea",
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
          },
          scale
        )
      )
    );
  };
  const line = (label, data, i, fill?) => ({
    label,
    data,
    borderColor: colorAt(i),
    backgroundColor: colorAt(i) + (fill ? "33" : ""),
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
              setDrill("");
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
            el("span", { style: "color:" + colorAt(i) }, "● "),
            cname(id) + " · " + ((s / catTotal) * 100).toFixed(1) + "%"
          ),
          el("div", { class: "sum" }, money(s))
        );
        tappable(row).onclick = () => {
          if (!drill && db.cats.some(c => c.parent === id)) {
            setDrill(id);
            draw_chart(body);
          } else {
            S.cat = id;
            S.kind = kind;
            S.q = S.nq;
            S.shown = 100;
            S.tab = "records";
            S.sub = "find";
            late.draw();
          }
        };
        return row;
      })
    );
  };
  const head = t => body.append(el("h2", {}, t));
  const id = S.chart;
  if (id === "loan") return late.loanChart(body, { show, table, head, bar });
  if (id === "donut" || id === "bars" || id === "polar") {
    head(word + (drill ? ": " + cname(drill) : "") + " — " + money(catTotal));
    const labels = cats.map(c => cname(c[0])),
      data = cats.map(c => c[1] / 100),
      colors = cats.map((c, i) => colorAt(i));
    if (id === "bars")
      show("bar", labels, [bar(word, data, colors)], {
        axis: "y",
        height: Math.max(220, cats.length * 28 + 40),
      });
    else
      show(id === "donut" ? "doughnut" : "polarArea", labels, [{ data, backgroundColor: colors }], {
        height: Math.min(520, 320 + cats.length * 8),
      });
    catTable();
  } else if (id === "accounts") {
    const g = group(list, x => x.acc);
    head(word + T(" по счетам — ") + money(total));
    show(
      "doughnut",
      g.map(a => aname(a[0])),
      [{ data: g.map(a => a[1] / 100), backgroundColor: g.map((a, i) => colorAt(i)) }]
    );
    table(g.map(([a, s]) => [aname(a), money(s), ((s / total) * 100).toFixed(1) + "%"]));
  } else if (id === "flow") {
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
  } else if (id === "net") {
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
  } else if (id === "trend") {
    head(word + T(" во времени"));
    show("line", B.labels, [line(word, B.series(list, kind), kind === INC ? 5 : 1, true)]);
    table([
      [T("Всего"), money(total)],
      [T("В среднем за отрезок"), money(total / B.keys.length)],
      [
        T("В среднем за день"),
        money(total / (Math.round((parseD(r[1]).getTime() - parseD(r[0]).getTime()) / 864e5) + 1)),
      ],
      [T("Операций"), String(list.length)],
    ]);
  } else if (id === "avg") {
    const s = B.series(list, kind),
      n = Math.min(s.length, B.keys[0]?.length === 10 ? 7 : 3),
      m = s.map((v, i) => {
        const p = s.slice(Math.max(0, i - n + 1), i + 1);
        return p.reduce((a, b) => a + b, 0) / p.length;
      });
    head(T("Скользящее среднее (") + n + ")");
    show("line", B.labels, [line(word, s, 9), line(T("Среднее"), m, 1)]);
  } else if (id === "stack" || id === "share") {
    const top = cats.slice(0, joinSmall() ? 7 : cats.length).map(c => c[0]),
      names = [...top.map(cname), ...(cats.length > top.length ? [T("Остальное")] : [])];
    const sets = top.map(c =>
      B.series(
        scoped.filter(x => catKey(x) === c),
        kind
      )
    );
    if (cats.length > top.length)
      sets.push(
        B.series(
          scoped.filter(x => !top.includes(catKey(x))),
          kind
        )
      );
    const pct = id === "share";
    if (pct) {
      const t = B.keys.map((k, i) => sets.reduce((s, d) => s + d[i], 0));
      sets.forEach(d => d.forEach((v, i) => (d[i] = t[i] ? (v / t[i]) * 100 : 0)));
    }
    head(word + T(": категории во времени"));
    show(
      "bar",
      B.labels,
      sets.map((d, i) => bar(names[i], d, names[i] === T("Остальное") ? REST_COLOR : colorAt(i))),
      { stacked: true, height: 440 + legendRows(sets.length), pct, max: pct ? 100 : 0 }
    );
  } else if (id === "cum") {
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
  } else if (id === "years") {
    const src = db.tx.filter(
        x => x.type === kind && touches(x, S.acc) && catMatch(x) && noteMatch(x)
      ),
      years = [...new Set(src.map(x => pkey(x.date).slice(0, 4)))];
    const data = years.map(y =>
      MS.map(
        (m, i) =>
          src.reduce((s, x) => (pkey(x.date) === y + "-" + pad(i + 1) ? s + x.byn : s), 0) / 100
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
  } else if (id === "weekday" || id === "radar") {
    const d = [0, 0, 0, 0, 0, 0, 0];
    list.forEach(x => (d[(parseD(x.date).getDay() + 6) % 7] += x.byn / 100));
    head(word + T(" по дням недели"));
    if (id === "radar") show("radar", WD, [line(word, d, 0, true)]);
    else show("bar", WD, [bar(word, d, "#3b78b5")]);
  } else if (id === "monthday") {
    const d = Array(31).fill(0);
    list.forEach(x => (d[+x.date.slice(8) - 1] += x.byn / 100));
    head(word + T(" по числам месяца"));
    show(
      "bar",
      d.map((v, i) => i + 1),
      [bar(word, d, "#8a5bb0")]
    );
  } else if (id === "balance" || id === "accbal") {
    /* replay all history; value in Br uses today's rates */
    const ids = accIds(S.acc).length
        ? accIds(S.acc)
        : db.accounts.filter(a => !a.gone && (id !== "balance" || !a.excluded)).map(a => a.id),
      run = {},
      series = Object.fromEntries(ids.map(a => [a, []]));
    const src = db.tx;
    let p = 0;
    const step = x => {
      for (const [a, v] of moves(x)) run[a] = (run[a] || 0) + v;
    };
    while (p < src.length && src[p].date < r[0] && src[p].date <= today) step(src[p++]);
    /* days when the gain of investments was noted */
    const noted = [...ids.flatMap(a => (A[a]?.gains || []).map(g => g[0])), today].sort();
    for (const k of B.keys) {
      const day = noted.filter(d => B.key(d) <= k).pop() || "0";
      const till = r[1] < today ? r[1] : today;
      while (p < src.length && src[p].date <= till && B.key(src[p].date) <= k) step(src[p++]);
      ids.forEach(a => series[a].push(toByn(worthThen(A[a], run[a], day), a) / 100));
    }
    if (id === "balance") {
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
  } else if (id === "heat") {
    const y = pkey(S.anchor).slice(0, 4),
      yb = ybounds(y),
      days: Record<string, number> = {};
    db.tx.forEach(x => {
      if (x.type === kind && between(x, yb) && touches(x, S.acc) && catMatch(x) && noteMatch(x))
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
  } else if (id === "notes") {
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
  } else if (id === "top") {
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
  } else if (id === "table") {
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
