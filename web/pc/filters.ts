import { late, provide } from "../late";
import { DICT, T } from "../i18n";
import { EXP, INC, TRF, WD, structuredCopy } from "../core/util";
import { A, aname, db, full, root } from "../core/model";
import { el, toast } from "../ui/dom";
import { tagNames } from "../ui/details";
import { save } from "../data/storage";
import { WDAY } from "../screens/builder-data";

provide({
  get pcBlank() {
    return pcBlank;
  },
});

/* The computer's own settings (db.pc, not used by the phone) and the filters shared by the overview and the records table. */
export const PC_DEF = {
  theme: "phone",
  style: "phone",
  dense: "yes",
  scale: 100,
  width: "full",
  side: "full",
  start: "board",
  cols: "auto",
  chartH: 280,
  table: true,
  board: [],
  widgets: [],
  filters: [],
};
export const pcs = () => ({ ...PC_DEF, ...db.pc });
export const pcSet = (k, v) => {
  db.pc = { ...db.pc, [k]: v };
  save();
};

export const pcInput = (value, props, on) => {
  const i = el("input", props);
  i.value = value || "";
  i.onchange = () => on(i.value.trim());
  return i;
};
export const pcField = (name, control) =>
  el("label", { class: "pc-field" }, el("small", {}, name), control);

export let pcOpen = "";
export const pcBlank = () => ({
  accs: [],
  cats: [],
  tags: [],
  curs: [],
  days: [],
  q: "",
  min: "",
  max: "",
  type: "",
  mark: "",
});
export const pcActive = f => Object.values(f).some(v => (Array.isArray(v) ? v.length : v !== ""));
export const pcCents = s =>
  s === "" ? null : Math.round(Number(String(s).replace(",", ".")) * 100);
export function pcMatcher(f) {
  const lo = pcCents(f.min),
    hi = pcCents(f.max),
    q = f.q.toLowerCase();
  return x =>
    (!f.accs.length || f.accs.includes(x.acc) || (x.type === TRF && f.accs.includes(x.to))) &&
    (!f.cats.length || f.cats.includes(x.cat) || f.cats.includes(root(x.cat))) &&
    (!f.tags.length || tagNames(x).some(n => f.tags.includes(n))) &&
    (!f.curs.length || f.curs.includes(A[x.acc]?.cur)) &&
    (!f.days.length || f.days.includes(String(WDAY(x.date)))) &&
    (f.type === "" || x.type === f.type) &&
    (!f.mark || x.mark) &&
    (!q ||
      [x.note, x.desc, x.cat ? full(x.cat) : "", aname(x.acc), ...tagNames(x)]
        .join(" ")
        .toLowerCase()
        .includes(q)) &&
    (lo === null || !(x.byn < lo)) &&
    (hi === null || !(x.byn > hi));
}
export const pcTypes = () => [
  ["", T("Все операции")],
  [String(EXP), T("Расходы")],
  [String(INC), T("Доходы")],
  [String(TRF), T("Переводы")],
];
/* the controls for a filter object; changed() is called after each change */
export function pcControls(f, key, changed, { type = true, search = true } = {}) {
  const set = k => v => {
    f[k] = v;
    changed();
  };
  const used = [...new Set(db.tx.flatMap(x => tagNames(x)))].sort(),
    curs = [...new Set(db.accounts.map(a => a.cur || "BYN"))];
  return [
    search ? pcInput(f.q, { placeholder: T("Поиск по тексту"), class: "pc-q" }, set("q")) : null,
    type ? late.pcSel(f.type, pcTypes(), set("type")) : null,
    late.pcMulti(
      key + "a",
      T("Счета"),
      db.accounts.filter(a => !a.gone).map(a => [a.id, aname(a.id)]),
      f.accs,
      set("accs")
    ),
    late.pcCatMulti(key + "c", T("Категории"), f.cats, set("cats")),
    used.length
      ? late.pcMulti(
          key + "t",
          T("Теги"),
          used.map(n => [n, "#" + n]),
          f.tags,
          set("tags")
        )
      : null,
    curs.length > 1
      ? late.pcMulti(
          key + "u",
          T("Валюты"),
          curs.map(c => [c, c]),
          f.curs,
          set("curs")
        )
      : null,
    late.pcMulti(
      key + "d",
      T("Дни недели"),
      WD.map((n, i) => [String(i), n]),
      f.days,
      set("days")
    ),
    pcInput(
      f.min,
      { placeholder: T("Сумма от"), inputMode: "decimal", class: "pc-num" },
      set("min")
    ),
    pcInput(
      f.max,
      { placeholder: T("Сумма до"), inputMode: "decimal", class: "pc-num" },
      set("max")
    ),
    late.pcSel(
      f.mark,
      [
        ["", T("Все записи")],
        ["1", T("Только закладки")],
      ],
      set("mark")
    ),
  ];
}
/* the filter bar with the saved sets of filters */
export function pcFilterBar(f, key, changed, options?) {
  const saved = pcs().filters,
    apply = s => {
      Object.assign(f, pcBlank(), structuredCopy(s));
      changed();
    };
  const name = el("input", { placeholder: T("Название фильтра"), maxLength: 30, class: "pc-name" });
  return el(
    "div",
    { class: "card pc-filters" },
    el("div", { class: "pc-bar" }, ...pcControls(f, key, changed, options)),
    saved.length || pcActive(f)
      ? el(
          "div",
          { class: "pc-bar saved" },
          ...saved.map((s, i) =>
            el(
              "span",
              {
                class:
                  "pill" +
                  (JSON.stringify({ ...pcBlank(), ...s.f }) === JSON.stringify(f) ? " on" : ""),
              },
              el("button", { type: "button", class: "apply", onclick: () => apply(s.f) }, s.name),
              el(
                "button",
                {
                  type: "button",
                  class: "drop-f",
                  ariaLabel: T("Удалить"),
                  onclick: () => {
                    pcSet(
                      "filters",
                      saved.filter((x, j) => j !== i)
                    );
                    changed();
                  },
                },
                "✕"
              )
            )
          ),
          pcActive(f)
            ? el(
                "button",
                { type: "button", class: "link", onclick: () => apply(pcBlank()) },
                T("Сбросить всё")
              )
            : null,
          pcActive(f) ? name : null,
          pcActive(f)
            ? el(
                "button",
                {
                  type: "button",
                  class: "link",
                  onclick: () => {
                    const n = name.value.trim();
                    if (!n) return toast(T("Введите название"));
                    pcSet("filters", [...saved, { name: n, f: structuredCopy(f) }]);
                    changed();
                  },
                },
                T("Сохранить фильтр")
              )
            : null
        )
      : null
  );
}
Object.assign(DICT, {
  все: ["all", "усе"],
  Сбросить: ["Clear", "Скінуць"],
  "Все операции": ["All operations", "Усе аперацыі"],
  "Поиск по тексту": ["Search text", "Пошук па тэксце"],
  Теги: ["Tags", "Тэгі"],
  "Дни недели": ["Weekdays", "Дні тыдня"],
  "Все записи": ["All records", "Усе запісы"],
  "Только закладки": ["Bookmarks only", "Толькі закладкі"],
  "Название фильтра": ["Filter name", "Назва фільтра"],
  "Сбросить всё": ["Clear all", "Скінуць усё"],
  "Сохранить фильтр": ["Save filter", "Захаваць фільтр"],
});

export function setPcOpen(value: typeof pcOpen) {
  pcOpen = value;
}
