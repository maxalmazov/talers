import { late, provide } from "../late";
import { T } from "../i18n";
import { EXP, INC, MS, iso, parseD } from "../core/util";
import { S, db, full, money } from "../core/model";
import { catMatch, inPeriod, pkey, sum } from "../core/period";
import { catsOf } from "../core/categories";
import { card, el, select } from "../ui/dom";
import { accSelect, catSelect } from "../ui/widgets";
import { searchText } from "../ui/details";
import { recordList } from "./records-calendar";

provide({
  get drill() {
    return drill;
  },
  get historyView() {
    return historyView;
  },
  get setDrill() {
    return setDrill;
  },
});

export function historyView(v) {
  const box = el("div");
  const fill = () => {
    const q = S.q.toLowerCase();
    const list = inPeriod().filter(
      x =>
        (S.kind < 0 || x.type === S.kind) &&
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
            (S.kind === INC || S.kind === EXP ? " · " + money(sum(list, S.kind)) : "")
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
        late.draw();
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
          late.draw();
        }
      ),
      S.kind === INC || S.kind === EXP
        ? catSelect(S.cat, catsOf(S.kind), T("Все категории"), c => {
            S.cat = c;
            late.draw();
          })
        : null
    ),
    search,
    box
  );
  fill();
}
/* Charts: current Chart.js instance and drill-down key, reassigned from stats-draw.js */

export let chart = null;

export let drill = "";
export function buckets(r) {
  const days = Math.round((parseD(r[1]).getTime() - parseD(r[0]).getTime()) / 864e5) + 1,
    unit = days <= 62 ? "d" : days <= 1100 ? "m" : "y";
  const key = d => (unit === "d" ? d : unit === "m" ? pkey(d) : pkey(d).slice(0, 4)),
    keys = [];
  for (const d = parseD(r[0]); iso(d) <= r[1]; d.setDate(d.getDate() + 1)) {
    const k = key(iso(d));
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  const labels = keys.map(k =>
    unit === "d"
      ? k.slice(8) + "." + k.slice(5, 7)
      : unit === "m"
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
        if (x.type === type) {
          const k = key(x.date);
          m[k] = (m[k] || 0) + x.byn;
        }
      return keys.map(k => (m[k] || 0) / 100);
    },
  };
}

export function setDrill(value: typeof drill) {
  drill = value;
}

export function setChart(value: typeof chart) {
  chart = value;
}
/** Only the seven largest parts, the rest together: a choice of the user for the ready charts. */
export const joinSmall = () => !!db.joinSmall;
/** More room under a chart whose legend is long. */
export const legendRows = n => Math.max(0, Math.ceil(n / 3) - 3) * 22;
