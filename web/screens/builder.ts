import { late, provide } from "../late";
import { T } from "../i18n";
import { EXP, INC, structuredCopy, uid } from "../core/util";
import { S, db } from "../core/model";
import { catsOf } from "../core/categories";
import { accOptions, card, closeSheet, el, select, sheet, toast } from "../ui/dom";
import { catTree } from "../ui/widgets";
import { save } from "../data/storage";
import { openChart } from "./stats-catalog";
import {
  DATAS,
  DIMS,
  MEASURES,
  TYPES,
  isSliced,
  mergeDim,
  mergeOptions,
  newChart,
  renderCustom,
  splitOf,
  upToDate,
} from "./builder-data";

provide({
  get builder() {
    return builder;
  },
  get openBuilder() {
    return openBuilder;
  },
  get pickMany() {
    return pickMany;
  },
});

export function pickMany(title, options, selected, done, none = T("Выбрать всё")) {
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
      none
    )
  );
}
export function pickCats(selected, done) {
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
export function builder(v) {
  const g = S.draft,
    preview = el("div", { class: "card" }),
    refresh = () => renderCustom(preview, g);
  const field = (label, key, options) =>
    el(
      "div",
      {},
      el("small", {}, label),
      select(g[key], Object.entries(options), x => {
        /* other values are put together then */
        const was = mergeDim(g);
        g[key] = x;
        if (mergeDim(g) !== was) g.merge = [];
        late.draw();
      })
    );
  const split = splitOf(g),
    joins = mergeDim(g),
    counts = { 0: T("Все"), 5: "5", 10: "10", 20: "20", 50: "50" };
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
      g.data === "both" || isSliced(g.type)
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
                late.draw();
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
                late.draw();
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
      DIMS[g.group][3]
        ? null
        : field(T("Сколько показать") + ": " + DIMS[g.group][0].toLowerCase(), "top", counts),
      split && split !== "type" && !DIMS[split][3]
        ? field(T("Сколько показать") + ": " + DIMS[split][0].toLowerCase(), "partTop", counts)
        : null,
      joins && (+g.top || +g.partTop || g.merge.length)
        ? field(T("Что не вошло"), "rest", {
            join: T("Собрать в «Остальное»"),
            hide: T("Не показывать"),
          })
        : null,
      joins
        ? el(
            "div",
            { class: "pills" },
            el(
              "button",
              {
                class: "pill" + (g.merge.length ? " on" : ""),
                onclick: () =>
                  pickMany(
                    T("Объединить в «Остальное»"),
                    mergeOptions(g),
                    g.merge,
                    l => {
                      g.merge = l;
                      late.draw();
                    },
                    T("Ничего не объединять")
                  ),
              },
              T("Объединить: ") + (g.merge.length || T("ничего"))
            )
          )
        : null
    ),
    preview,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          g.name ||= DATAS[g.data] + " · " + DIMS[g.group][0].toLowerCase();
          g.id ||= "c:" + uid();
          const i = db.custom.findIndex(x => x.id === g.id);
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
export function openBuilder(g?) {
  S.tab = "stats";
  S.draft = g ? structuredCopy(upToDate(g)) : newChart();
  S.open = "builder";
  late.draw();
}
