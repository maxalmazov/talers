import { late, provide } from "../late";
import { T } from "../i18n";
import { EXP, INC, TRF, WD, structuredCopy, readAmount } from "../core/util";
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
  /* the records table: columns not shown, widths the user has set */
  colsOff: ["type"] as string[],
  colW: {} as Record<string, number>,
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
/* a limit that is not a sum limits nothing */
export const pcCents = s => (Number.isNaN(readAmount(s)) ? null : readAmount(s));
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
    (f.type === "" || String(x.type) === String(f.type)) &&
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
export function pcControls(
  f,
  key,
  changed: (soft?: boolean) => boolean | void,
  { type = true, search = true } = {}
) {
  const set = k => v => {
    f[k] = v;
    changed();
  };
  const used = [...new Set(db.tx.flatMap(x => tagNames(x)))].sort(),
    curs = [...new Set(db.accounts.map(a => a.cur || "BYN"))];
  const text = search
    ? pcInput(
        f.q,
        {
          type: "search",
          placeholder: T("Поиск по тексту"),
          ariaLabel: T("Поиск по тексту"),
          title: "/",
          class: "pc-q",
        },
        set("q")
      )
    : null;
  let wait = 0,
    /* what is on the page already: leaving the field must not draw it again under the next click */
    applied = f.q;
  if (text) {
    text.oninput = () => {
      clearTimeout(wait);
      wait = window.setTimeout(() => {
        f.q = text.value.trim();
        if (changed(true)) applied = f.q;
      }, 180);
    };
    text.onchange = () => {
      clearTimeout(wait);
      f.q = text.value.trim();
      if (f.q !== applied) changed();
    };
  }
  return [
    text,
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
/** What is switched on in a filter, as words with a way to take each off. */
export function pcChips(f): [string, () => void][] {
  const out: [string, () => void][] = [],
    each = (key: string, name: (v: string) => string) =>
      f[key].forEach(v => out.push([name(v), () => (f[key] = f[key].filter(x => x !== v))]));
  if (f.q) out.push(["«" + f.q + "»", () => (f.q = "")]);
  if (f.type !== "")
    out.push([pcTypes().find(t => t[0] === String(f.type))[1], () => (f.type = "")]);
  each("accs", aname);
  each("cats", id => (db.cats.some(c => c.id === id) ? full(id) : "?"));
  each("tags", n => "#" + n);
  each("curs", c => c);
  each("days", d => WD[+d]);
  if (f.min) out.push([T("от") + " " + f.min, () => (f.min = "")]);
  if (f.max) out.push([T("до") + " " + f.max, () => (f.max = "")]);
  if (f.mark) out.push([T("Только закладки"), () => (f.mark = "")]);
  return out;
}
const moreOpen: Record<string, boolean> = {};
/**
 * The filter bar: the usual filters, the rest behind "more", then what is on and the saved sets.
 * changed(true) while text is being typed: the bar itself must stay then; it says whether it did it.
 */
export function pcFilterBar(
  f,
  key,
  changed: (soft?: boolean) => boolean | void,
  { extra, ...options }: { extra?: HTMLElement; type?: boolean; search?: boolean } = {}
) {
  const saved = pcs().filters,
    apply = s => {
      Object.assign(f, pcBlank(), structuredCopy(s));
      changed();
    };
  const name = el("input", {
      placeholder: T("Название фильтра"),
      ariaLabel: T("Название фильтра"),
      maxLength: 30,
      class: "pc-name",
    }),
    below = el("div", { class: "pc-bar saved" }),
    bar = el("div", { class: "card pc-filters" }),
    controls = pcControls(
      f,
      key,
      soft => {
        const done = changed(soft);
        if (soft) paint();
        return done;
      },
      options
    ).filter(Boolean),
    /* text, kind, accounts and categories; everything else is behind the button */
    main = controls.slice(0, 4),
    rest = controls.slice(4),
    hidden =
      [f.tags, f.curs, f.days].filter(x => x.length).length +
      [f.min, f.max, f.mark].filter(Boolean).length;
  const more = el("div", { class: "pc-bar rest", hidden: !(moreOpen[key] || hidden) }, ...rest),
    toggle = el(
      "button",
      {
        type: "button",
        class: "pick more-filters" + (hidden ? " set" : ""),
        onclick: () => {
          more.hidden = !more.hidden;
          moreOpen[key] = !more.hidden;
          toggle.setAttribute("aria-expanded", String(!more.hidden));
        },
      },
      el("span", {}, T("Ещё фильтры") + (hidden ? ": " + hidden : ""))
    );
  toggle.setAttribute("aria-expanded", String(!more.hidden));
  const paint = () => {
    const chips = pcChips(f);
    below.replaceChildren(
      ...chips.map(([label, off]) =>
        el(
          "button",
          {
            type: "button",
            class: "chip on",
            title: T("Убрать фильтр"),
            onclick: () => {
              off();
              changed();
            },
          },
          label + " ✕"
        )
      ),
      ...(chips.length
        ? [
            el(
              "button",
              { type: "button", class: "link", onclick: () => apply(pcBlank()) },
              T("Сбросить всё")
            ),
            el("span", { class: "grow" }),
            name,
            el(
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
            ),
          ]
        : []),
      ...(saved.length ? [el("small", {}, T("Сохранённые:"))] : []),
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
              ariaLabel: T("Удалить") + ": " + s.name,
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
      )
    );
    below.hidden = !below.children.length;
  };
  bar.append(
    el(
      "div",
      { class: "pc-bar" },
      ...main,
      toggle,
      ...(extra ? [el("span", { class: "grow" }), extra] : [])
    ),
    more,
    below
  );
  paint();
  return bar;
}

export function setPcOpen(value: typeof pcOpen) {
  pcOpen = value;
}
