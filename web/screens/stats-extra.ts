import { late } from "../late";
import { T } from "../i18n";
import {
  REST_COLOR,
  colorAt,
  EXP,
  INC,
  MONTHS,
  TRF,
  WD,
  hourLabel,
  iso,
  parseD,
  ru,
} from "../core/util";
import { C, S, aname, cname, db, full, group, money, root, today } from "../core/model";
import {
  catMatch,
  inPeriod,
  noteMatch,
  pkey,
  range,
  shiftAnchor,
  sum,
  touches,
} from "../core/period";
import { el, notify } from "../ui/dom";
import { joinSmall, legendRows } from "./stats-history";

/* More chart types; returns false for ids handled elsewhere */
export function extraChart(id, c) {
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
  const color = i => colorAt(i),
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
  const stacked = (labels, groups, pick, names, extra: any = {}) =>
    show(
      "bar",
      labels,
      groups.map((g, i) => bar(names[i], pick(g), g === null ? REST_COLOR : color(i))),
      { stacked: true, ...extra, height: (extra.height || 440) + legendRows(groups.length) }
    );
  /* every value, or the seven largest and the rest together, as the user has chosen */
  const byTop = (items, keyFn, most = joinSmall() ? 7 : Infinity) => {
    const all = group(items, keyFn).map(x => x[0]),
      top = all.slice(0, most);
    return {
      keys: top.length < all.length ? [...top, null] : top,
      match: (x, k) => (k === null ? !top.includes(keyFn(x)) : keyFn(x) === k),
    };
  };
  const days = Math.round((parseD(r[1]).getTime() - parseD(r[0]).getTime()) / 864e5) + 1;
  if (id === "tree") {
    head(word + T(": карта категорий"));
    const box = el("div", { class: "tree" });
    body.append(box);
    const cut = (l, x, y, w, h) => {
      if (!l.length) return;
      if (l.length === 1) {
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
  } else if (id === "subcats") {
    const g = group(list, x => x.cat);
    head(word + T(" по подкатегориям"));
    hbar(
      g.map(a => full(a[0])),
      g.map(a => a[1] / 100),
      word
    );
  } else if (id === "pareto") {
    let s = 0;
    const pct = cats.map(a => ((s += a[1]) / catTotal) * 100);
    head(T("Парето: накопленная доля категорий"));
    show(
      "line",
      cats.map(a => cname(a[0])),
      [line(T("Накоплено"), pct, 0, true)],
      { pct: true, max: 100 }
    );
  } else if (id === "catcount") {
    const g = count(scoped, catKey);
    head(T("Число операций по категориям"));
    hbar(
      g.map(a => cname(a[0])),
      g.map(a => a[1]),
      T("Операций"),
      { plain: true }
    );
  } else if (id === "catavg") {
    const n = new Map(count(scoped, catKey)),
      g = cats.map(([k, s]) => [k, s / n.get(k)]).sort((a, b) => b[1] - a[1]);
    head(T("Средний чек по категориям"));
    hbar(
      g.map(a => cname(a[0])),
      g.map(a => a[1] / 100),
      T("Средний чек")
    );
  } else if (id === "catchange") {
    head(T("Изменение к прошлому периоду"));
    if (!["week", "month", "year"].includes(S.mode)) {
      body.append(el("small", {}, T("Выберите неделю, месяц или год")));
      return true;
    }
    const prev = inPeriod(range(shiftAnchor(-1))).filter(
      x =>
        x.type === kind &&
        catMatch(x) &&
        noteMatch(x) &&
        (!late.drill || root(x.cat) === late.drill)
    );
    const m = new Map<string, number>(cats);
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
  } else if (id === "budget") {
    const month = pkey(S.anchor),
      lim = late.budgetFor(month),
      ids = Object.keys(lim).filter(k => C[k]),
      m = db.tx.filter(x => x.type === EXP && pkey(x.date) === month && touches(x, S.acc));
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
            k => m.reduce((s, x) => (x.cat === k || root(x.cat) === k ? s + x.byn : s), 0) / 100
          ),
          "#d9663f"
        ),
      ],
      { axis: "y", height: Math.max(260, ids.length * 40 + 60) }
    );
  } else if (id === "acccat") {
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
          a => list.reduce((s, x) => (x.acc === a && t.match(x, k) ? s + x.byn : s), 0) / 100
        ),
      t.keys.map(k => (k === null ? T("Остальное") : cname(k))),
      { axis: "y", height: accs.length * 40 + 200 }
    );
  } else if (id === "accflow") {
    const accs = [...new Set(all.filter(x => x.type < TRF).map(x => x.acc))],
      v = t =>
        accs.map(
          a =>
            sum(
              all.filter(x => x.acc === a),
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
  } else if (id === "acctime") {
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
  } else if (id === "acctrans") {
    const g = group(
      all.filter(x => x.type === TRF),
      x => aname(x.acc) + " → " + aname(x.to)
    ).slice(0, 25);
    head(T("Переводы между счетами"));
    hbar(
      g.map(a => a[0]),
      g.map(a => a[1] / 100),
      T("Переведено")
    );
  } else if (id === "days") {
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
  } else if (id === "topdays") {
    const g = group(list, x => x.date).slice(0, 20);
    head(T("Самые крупные дни"));
    hbar(
      g.map(a => ru(a[0])),
      g.map(a => a[1] / 100),
      word
    );
  } else if (id === "wdavg") {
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
  } else if (id === "wdcat") {
    const t = byTop(list, x => root(x.cat));
    head(T("Дни недели по категориям"));
    stacked(
      WD,
      t.keys,
      k =>
        WD.map(
          (n, i) =>
            list.reduce((s, x) => (wd(x.date) === i && t.match(x, k) ? s + x.byn : s), 0) / 100
        ),
      t.keys.map(k => (k === null ? T("Остальное") : cname(k)))
    );
  } else if (id === "hours") {
    const v = Array(24).fill(0);
    list.forEach(x => (v[new Date(x.t).getHours()] += x.byn / 100));
    head(word + T(" по времени суток"));
    body.append(el("small", {}, T("По времени, указанному в записи")));
    show(
      "bar",
      v.map((x, i) => hourLabel(i)),
      [bar(word, v, "#8a5bb0")]
    );
  } else if (id === "notecount") {
    const g = count(noted, key).slice(0, 25);
    head(T("Самые частые комментарии"));
    hbar(
      g.map(a => a[0].slice(0, 22)),
      g.map(a => a[1]),
      T("Раз"),
      { plain: true }
    );
  } else if (id === "notetime") {
    const t = byTop(noted, key, 7);
    t.keys = t.keys.filter(k => k !== null);
    head(T("Топ комментариев во времени"));
    stacked(
      B.labels,
      t.keys,
      k =>
        B.series(
          noted.filter(x => key(x) === k),
          kind
        ),
      t.keys.map(k => k.slice(0, 18))
    );
  } else if (id === "notecat") {
    head(T("Комментарии внутри категорий"));
    for (const [cid, s] of cats) {
      const l = noted.filter(x => catKey(x) === cid);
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
  } else if (id === "rate") {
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
  } else if (id === "count") {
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
  } else if (id === "hist") {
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
