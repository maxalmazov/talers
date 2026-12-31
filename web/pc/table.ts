import { late, provide } from "../late";
import { N, T } from "../i18n";
import { ADJ, EXP, INC, MONTHS, TRF, ru } from "../core/util";
import { A, S, aname, db, full, index, money, num } from "../core/model";
import { pbounds, pkey, sum, ybounds } from "../core/period";
import { emoji } from "../core/categories";
import { save } from "../data/storage";
import { el, toast } from "../ui/dom";
import { accPick } from "../ui/widgets";
import { tagNames } from "../ui/details";
import { digits, sym } from "../core/currency";
import { calendar } from "../screens/records-calendar";
import { months } from "../screens/records-months";
import { entryDefaults, saveEntry } from "../screens/entry";
import { SCREENS, draw } from "../main";
import { pcBlank, pcFilterBar, pcInput, pcMatcher, pcSet, pcs } from "./filters";
import { pcDrop, pcSel } from "./drop";
import { pcShift } from "./board";
import { accCombo, catCombo, typeWord } from "./combo";
import { closePanel, panelKey } from "./panel";
import { shownRecord } from "./details-panel";
import { askDeleteRecords, tagCombo } from "./entry-panel";

provide({
  get pcR() {
    return pcR;
  },
  get setPcPeriod() {
    return setPcPeriod;
  },
});

/*
 * Records as a table: filtered, sorted, chosen by mouse or keyboard, changed in place or many at
 * once. A click shows the record in the panel at the side, a double click on a cell changes it.
 */
export const pcR = pcBlank();
export let pcSort: [string, number] = ["date", -1];
export let pcPeriod = "month",
  pcFrom = "",
  pcTo = "",
  pcShown = 150;
export const PC_COLS: [string, string, (x: Tx) => any][] = [
  ["date", N("Дата"), x => x.date],
  ["note", N("Комментарий"), x => x.note || x.desc || ""],
  [
    "cat",
    N("Категория"),
    x =>
      x.type === TRF
        ? aname(x.acc) + " → " + aname(x.to)
        : x.type === ADJ
          ? T("Корректировка баланса")
          : x.cat
            ? full(x.cat)
            : "",
  ],
  ["acc", N("Счёт"), x => aname(x.acc)],
  ["type", N("Вид"), x => (x.type === ADJ ? T("Корректировка") : typeWord(x.type))],
  [
    "tags",
    N("Теги"),
    x =>
      tagNames(x)
        .map(n => "#" + n)
        .join(" "),
  ],
  ["sum", N("Сумма"), x => x.byn * (x.type === EXP ? -1 : 1)],
];
/* share of the width each column asks for; the user's own widths in pixels come first */
const WIDTHS = { date: 104, note: 0, cat: 0, acc: 150, type: 104, tags: 130, sum: 140 };
const offCols = (): string[] => pcs().colsOff;
const shownCols = () => PC_COLS.filter(c => !offCols().includes(c[0]));

/** Chosen records, the row the keyboard is on, where a Shift range starts. */
export const picked = new Set<string>();
let row = "",
  rangeFrom = "",
  list: Tx[] = [];

const bounds = () =>
  pcPeriod === "month"
    ? pbounds(pkey(S.anchor))
    : pcPeriod === "year"
      ? ybounds(pkey(S.anchor).slice(0, 4))
      : pcPeriod === "custom"
        ? [pcFrom || "0000-01-01", pcTo || "9999-12-31"]
        : ["0000-01-01", "9999-12-31"];
/** The records the filters let through, in the chosen order. */
export function pcList(): Tx[] {
  const [from, to] = bounds(),
    match = pcMatcher(pcR),
    col = PC_COLS.find(c => c[0] === pcSort[0]);
  return db.tx
    .filter(x => x.date >= from && x.date <= to && match(x))
    .map(x => [x, col[2](x)] as [Tx, any])
    .sort(
      ([a, p], [b, q]) =>
        (typeof p === "number" ? p - q : p.localeCompare(q)) * pcSort[1] ||
        b.date.localeCompare(a.date) ||
        b.t - a.t
    )
    .map(p => p[0]);
}
const amount = (x: Tx) => {
  const cur = A[x.acc] ? A[x.acc].cur : "BYN",
    sign = x.type === INC ? "+" : x.type === EXP ? "−" : "";
  return sign + num(x.amt, digits(cur)) + (cur === "BYN" ? "" : " " + sym(cur));
};

/* ---- the head: period, filters, columns ---- */

function toolbar() {
  const step = n => {
      S.anchor =
        pcPeriod === "year"
          ? +S.anchor.slice(0, 4) + n + S.anchor.slice(4)
          : pbounds(pcShift(pkey(S.anchor), n))[0];
      draw();
    },
    paged = pcPeriod === "month" || pcPeriod === "year",
    title =
      pcPeriod === "month"
        ? MONTHS[+pkey(S.anchor).slice(5) - 1] + " " + pkey(S.anchor).slice(0, 4)
        : pkey(S.anchor).slice(0, 4);
  return [
    pcSel(
      pcPeriod,
      [
        ["month", T("Месяц")],
        ["year", T("Год")],
        ["all", T("Всё время")],
        ["custom", T("Свои даты")],
      ],
      x => {
        pcPeriod = x;
        pcShown = 150;
        draw();
      }
    ),
    paged
      ? el(
          "div",
          { class: "stepper" },
          el("button", { ariaLabel: T("Раньше"), onclick: () => step(-1) }, "‹"),
          el("b", {}, title),
          el("button", { ariaLabel: T("Позже"), onclick: () => step(1) }, "›")
        )
      : null,
    pcPeriod === "custom"
      ? pcInput(pcFrom, { type: "date", ariaLabel: T("С") }, x => {
          pcFrom = x;
          draw();
        })
      : null,
    pcPeriod === "custom"
      ? pcInput(pcTo, { type: "date", ariaLabel: T("По") }, x => {
          pcTo = x;
          draw();
        })
      : null,
  ];
}
function columnsMenu() {
  const head = el("button", { class: "pick" }, el("span", {}, T("Столбцы")), el("i", {}));
  return pcDrop(
    head,
    box =>
      box.append(
        ...PC_COLS.filter(c => c[0] !== "date" && c[0] !== "sum").map(([k, n]) => {
          const c = el("input", { type: "checkbox", checked: !offCols().includes(k) });
          c.onchange = () => {
            pcSet("colsOff", c.checked ? offCols().filter(x => x !== k) : [...offCols(), k]);
            draw();
          };
          return el("label", { class: "opt" }, c, el("span", {}, T(n)));
        }),
        el(
          "button",
          {
            type: "button",
            class: "link dd-clear",
            onclick: () => {
              pcSet("colW", {});
              pcSet("colsOff", ["type"]);
              draw();
            },
          },
          T("Вернуть ширину и столбцы")
        )
      ),
    { cls: "cols-menu", key: "cols" }
  );
}

/* ---- totals and bulk actions ---- */

function sums(l: Tx[], what: string) {
  const inc = sum(l, INC),
    exp = sum(l, EXP),
    foreign = l.some(x => (A[x.acc]?.cur || "BYN") !== "BYN"),
    about = foreign ? "≈ " : "";
  return [
    el("span", {}, what + ": " + l.length),
    el("span", { class: "in" }, T("Доходы") + ": " + about + "+" + num(inc)),
    el("span", { class: "out" }, T("Расходы") + ": " + about + "−" + num(exp)),
    el("b", {}, T("Итого") + ": " + about + money(inc - exp)),
    foreign
      ? el("small", {}, T("Другие валюты пересчитаны в рубли по курсу каждой записи."))
      : null,
  ].filter(Boolean);
}
/** Changes the chosen records through the record form's own rules, then saves once. */
function changeAll(l: Tx[], change: (f: any, x: Tx) => void) {
  let done = 0,
    why = "";
  for (const x of l) {
    const f = entryDefaults({ type: x.type }, x);
    change(f, x);
    const r = saveEntry(f, x.id, true);
    if (r.error) why = r.error;
    else done++;
  }
  index();
  save();
  toast(why ? T("Изменено: {n}", { n: done }) + ". " + why : T("Изменено: {n}", { n: done }));
  draw();
}
function bulkBar() {
  const l = list.filter(x => picked.has(x.id));
  if (!l.length) return null;
  const types = new Set(l.map(x => x.type)),
    type = types.size === 1 && l[0].type < TRF ? l[0].type : null,
    usable = l.filter(x => x.type !== ADJ),
    has = [...new Set(l.flatMap(x => x.tags || []))];
  const cat =
    type === null
      ? el(
          "span",
          {
            class: "off",
            title: T("Категорию можно сменить, когда выбраны только расходы или только доходы"),
          },
          T("Категория: разные виды")
        )
      : catCombo(type, "", c => changeAll(l, f => (f.cat = c)), false);
  (cat as any).input && ((cat as any).input.placeholder = T("Сменить категорию"));
  return el(
    "div",
    { class: "bulk", role: "toolbar", ariaLabel: T("Действия с выбранными") },
    el("b", {}, T("Выбрано: {n}", { n: l.length })),
    cat,
    tagCombo(t =>
      changeAll(usable, f => {
        if (!f.tags.includes(t)) f.tags.push(t);
      })
    ),
    has.length
      ? pcSel(
          "",
          [
            ["", T("Убрать тег")],
            ...has.map(t => [t, "#" + ((db.tags || []).find(x => x.id === t)?.name || "?")]),
          ],
          t => t && changeAll(usable, f => (f.tags = f.tags.filter(x => x !== t)))
        )
      : null,
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          const on = !l.every(x => x.mark);
          l.forEach((x: any) => {
            if (on) x.mark = true;
            else delete x.mark;
          });
          save();
          draw();
        },
      },
      l.every(x => x.mark) ? T("Убрать из закладок") : T("В закладки")
    ),
    el(
      "button",
      {
        class: "sec out",
        title: "Delete",
        onclick: () => askDeleteRecords([...l.map(x => x.id)], () => picked.clear()),
      },
      T("Удалить")
    ),
    el("span", { class: "grow" }),
    el(
      "button",
      {
        class: "link",
        onclick: () => {
          picked.clear();
          repaint();
        },
      },
      T("Снять выделение")
    )
  );
}

/* ---- the table ---- */

const cellOf = (k: string, x: Tx) => {
  if (k === "date") return [ru(x.date)];
  if (k === "note")
    return [
      x.note || (x.desc ? el("span", { class: "dim" }, x.desc) : ""),
      x.photos ? " 📎" : null,
    ];
  if (k === "cat")
    return [
      (x.type === TRF ? "🔁" : x.type === ADJ ? "⚖️" : emoji(x.cat)) + " " + PC_COLS[2][2](x),
      x.mark ? " 🔖" : null,
    ];
  if (k === "sum") return [amount(x)];
  return [PC_COLS.find(c => c[0] === k)[2](x)];
};
function rowOf(x: Tx) {
  const c = el("input", {
    type: "checkbox",
    checked: picked.has(x.id),
    tabIndex: -1,
    ariaLabel: T("Выбрать"),
  });
  c.onclick = e => {
    e.stopPropagation();
    pick(x.id, e.shiftKey);
  };
  const tr = el(
    "tr",
    {
      class: (picked.has(x.id) ? "picked " : "") + (shownRecord() === x.id ? "shown" : ""),
      tabIndex: row === x.id ? 0 : -1,
    },
    el("td", { class: "check-cell" }, c),
    ...shownCols().map(([k]) => {
      const td = el(
        "td",
        { class: k === "sum" ? "r " + (x.type === INC ? "in" : x.type === EXP ? "out" : "") : "" },
        ...cellOf(k, x)
      );
      td.dataset.col = k;
      if (k !== "sum" && k !== "type") td.title = PC_COLS.find(y => y[0] === k)[2](x) || "";
      return td;
    })
  );
  tr.dataset.id = x.id;
  tr.setAttribute("aria-selected", String(picked.has(x.id)));
  return tr;
}
const rowEl = (id: string) =>
  document.querySelector<HTMLElement>(`.pc-records tr[data-id="${CSS.escape(id)}"]`);

function pick(id: string, range = false) {
  if (range && rangeFrom) {
    const [a, b] = [rangeFrom, id].map(i => list.findIndex(x => x.id === i)).sort((p, q) => p - q);
    if (a >= 0) for (const x of list.slice(a, b + 1)) picked.add(x.id);
  } else {
    if (picked.has(id)) picked.delete(id);
    else picked.add(id);
    rangeFrom = id;
  }
  row = id;
  repaint();
}
function goTo(id: string, focus = true) {
  const old = rowEl(row);
  if (old) old.tabIndex = -1;
  row = id;
  const i = list.findIndex(x => x.id === id);
  if (i >= pcShown) more(i + 50);
  const tr = rowEl(id);
  if (!tr) return;
  tr.tabIndex = 0;
  if (focus) tr.focus({ preventScroll: true });
  tr.scrollIntoView({ block: "nearest" });
}
function show(id: string) {
  document.querySelector(".pc-records tr.shown")?.classList.remove("shown");
  late.recordPanel(id);
  rowEl(id)?.classList.add("shown");
}

/** Everything under the filters again: rows, totals and the bulk actions; the filters stay as they are. */
export function repaint() {
  const box = document.querySelector<HTMLElement>(".pc-records");
  if (!box) return;
  const y = box.scrollTop,
    focused = box.contains(document.activeElement) && row;
  list = pcList();
  const ids = new Set(list.map(x => x.id));
  for (const id of picked) if (!ids.has(id)) picked.delete(id);
  if (!ids.has(row)) row = list[0]?.id || "";
  box.replaceChildren(...tableParts());
  box.scrollTop = y;
  document.querySelector(".pc-sum").replaceChildren(
    ...(picked.size
      ? sums(
          list.filter(x => picked.has(x.id)),
          T("Выбрано")
        )
      : sums(list, T("Записей")))
  );
  const bar = bulkBar();
  document.querySelector(".bulk-place").replaceChildren(...(bar ? [bar] : []));
  if (focused) rowEl(row)?.focus({ preventScroll: true });
}
/* The column of the sums grows to its longest one, unless the user chose its width. */
function fitSums() {
  const table = document.querySelector(".records-table");
  const col = table?.querySelector<HTMLElement>('col[data-col="sum"]');
  if (!col || pcs().colW.sum) return;
  let need = 0;
  for (const td of table.querySelectorAll<HTMLElement>("tbody td.r"))
    if (td.scrollWidth > td.clientWidth) need = Math.max(need, td.scrollWidth);
  if (need) col.style.width = need + 2 + "px";
}
function more(n: number) {
  const body = document.querySelector(".pc-records tbody");
  body?.append(...list.slice(pcShown, n).map(rowOf));
  pcShown = Math.max(pcShown, n);
  fitSums();
}
let watch: IntersectionObserver | null = null;
function tableParts() {
  const cols = shownCols(),
    own: Record<string, number> = pcs().colW;
  const all = el("input", {
    type: "checkbox",
    checked: list.length > 0 && picked.size === list.length,
    indeterminate: picked.size > 0 && picked.size < list.length,
    ariaLabel: T("Выбрать все"),
    title: "Ctrl+A",
  });
  all.onclick = () => {
    if (picked.size === list.length) picked.clear();
    else list.forEach(x => picked.add(x.id));
    repaint();
  };
  const head = ([k, n]: [string, string, any]) => {
    const dir = pcSort[0] === k ? pcSort[1] : 0,
      grip = el("i", { class: "grip", title: T("Потяните, чтобы изменить ширину") });
    const th = el(
      "th",
      { class: k === "sum" ? "r" : "" },
      el(
        "button",
        {
          type: "button",
          onclick: () => {
            pcSort = [k, dir ? -dir : k === "date" || k === "sum" ? -1 : 1];
            repaint();
          },
        },
        T(n) + (dir ? (dir > 0 ? " ↑" : " ↓") : "")
      ),
      grip
    );
    th.dataset.col = k;
    th.setAttribute("aria-sort", dir ? (dir > 0 ? "ascending" : "descending") : "none");
    grip.onpointerdown = e => {
      e.preventDefault();
      const from = e.clientX,
        w = th.offsetWidth;
      grip.setPointerCapture(e.pointerId);
      const width = ev => Math.max(70, Math.round(w + ev.clientX - from));
      const col = th.closest("table").querySelector(`col[data-col="${k}"]`) as HTMLElement;
      grip.onpointermove = ev => (col.style.width = width(ev) + "px");
      grip.onpointerup = ev => {
        grip.onpointermove = grip.onpointerup = null;
        if (ev.clientX !== from) pcSet("colW", { ...pcs().colW, [k]: width(ev) });
      };
    };
    return th;
  };
  const col = (k: string, w: number) => {
    const c = el("col", w ? { style: "width:" + w + "px" } : {});
    c.dataset.col = k;
    return c;
  };
  const end = el("div", { class: "table-end" });
  setTimeout(fitSums);
  watch?.disconnect();
  if (list.length > pcShown) {
    watch = new IntersectionObserver(
      seen => {
        if (!seen.some(x => x.isIntersecting)) return;
        more(pcShown + 200);
        if (list.length <= pcShown) watch.disconnect();
      },
      { root: document.querySelector(".pc-records"), rootMargin: "600px" }
    );
    setTimeout(() => end.isConnected && watch.observe(end));
  }
  return [
    el(
      "table",
      { class: "pc-table records-table" },
      el("colgroup", {}, col("", 40), ...cols.map(([k]) => col(k, own[k] || WIDTHS[k]))),
      el("thead", {}, el("tr", {}, el("th", { class: "check-cell" }, all), ...cols.map(head))),
      el("tbody", {}, ...list.slice(0, pcShown).map(rowOf))
    ),
    end,
    ...(list.length
      ? []
      : [
          el(
            "div",
            { class: "empty" },
            el("b", {}, T("Записей нет")),
            el("small", {}, T("Измените период или фильтры — или добавьте запись клавишей N."))
          ),
        ]),
  ];
}

/* ---- changing one cell ---- */

function editCell(id: string, k: string) {
  const x = db.tx.find(t => t.id === id),
    td = rowEl(id)?.querySelector<HTMLElement>(`td[data-col="${k}"]`);
  if (!x || !td || x.type === ADJ || td.querySelector("input")) return;
  if (k === "cat" && x.type === TRF) return toast(T("У перевода нет категории"));
  if (k === "sum" || k === "type" || (k === "acc" && x.type === TRF))
    return void late.entryPanel(id);
  let over = false;
  const finish = (change?: (f: any) => void) => {
    if (over) return;
    over = true;
    if (change) {
      const f = entryDefaults({ type: x.type }, x);
      change(f);
      const r = saveEntry(f, id);
      if (r.error) toast(r.error);
    }
    if (panelKey() === "tx:" + id) late.recordPanel(id);
    repaint();
    goTo(id);
  };
  let box: HTMLElement, input: HTMLInputElement;
  if (k === "cat") {
    const c = catCombo(x.type, x.cat, v => finish(f => (f.cat = v)));
    [box, input] = [c, c.input];
  } else if (k === "acc") {
    /* another currency would need another sum: that is for the full form */
    const c = accCombo(
      x.acc,
      v => finish(f => (f.acc = v)),
      T("Счёт"),
      a => !a.hidden && (a.cur || "BYN") === (A[x.acc]?.cur || "BYN")
    );
    [box, input] = [c, c.input];
  } else if (k === "tags") {
    const c = tagCombo(
      t => finish(f => (f.tags = f.tags.includes(t) ? f.tags : [...f.tags, t])),
      x.tags || []
    );
    [box, input] = [c as any, (c as any).input];
  } else {
    input = el("input", {
      type: k === "date" ? "date" : "text",
      value: k === "date" ? x.date : x.note,
      maxLength: 200,
      ariaLabel: T(PC_COLS.find(c => c[0] === k)[1]),
    });
    box = input;
  }
  const take = () =>
    k === "date"
      ? input.value && input.value !== x.date
        ? finish(f => (f.date = input.value))
        : finish()
      : k === "note" && input.value.trim() !== x.note
        ? finish(f => (f.note = input.value))
        : finish();
  td.classList.add("editing");
  td.replaceChildren(box);
  /* before the field's own list sees it: one Esc leaves the cell */
  box.addEventListener(
    "keydown",
    e => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      finish();
    },
    true
  );
  box.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Enter" && (k === "note" || k === "date")) {
      e.preventDefault();
      take();
    }
  });
  input.addEventListener("blur", () =>
    setTimeout(() => (k === "note" || k === "date" ? take() : finish()), 0)
  );
  input.focus();
  if (k === "note") input.select();
}

/* ---- mouse and keyboard ---- */

function listen(box: HTMLElement) {
  let wait = 0;
  box.onclick = e => {
    const t = e.target as HTMLElement,
      tr = t.closest<HTMLElement>("tbody tr");
    if (!tr || t.closest("input,.combo")) return;
    const id = tr.dataset.id;
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      getSelection()?.removeAllRanges();
      return pick(id, e.shiftKey);
    }
    rangeFrom = id;
    goTo(id);
    if (shownRecord() === id) return;
    /* the first time the panel takes its width from the table: not under a double click */
    clearTimeout(wait);
    if (panelKey()) show(id);
    else wait = window.setTimeout(() => show(id), 230);
  };
  box.ondblclick = e => {
    clearTimeout(wait);
    const td = (e.target as HTMLElement).closest<HTMLElement>("tbody td[data-col]");
    if (td && !td.querySelector("input"))
      editCell(td.closest<HTMLElement>("tr").dataset.id, td.dataset.col);
  };
}
/** Keys of the records table; true when the key was for it. */
export function tableKey(e: KeyboardEvent): boolean {
  if (S.tab !== "records" || S.sub !== "days" || !document.querySelector(".pc-records"))
    return false;
  const i = list.findIndex(x => x.id === row),
    strong = e.ctrlKey || e.metaKey;
  if (strong && e.code === "KeyA") {
    list.forEach(x => picked.add(x.id));
    repaint();
    return true;
  }
  if (strong || e.altKey || !list.length) return false;
  const inTable = !!document.activeElement?.closest(".pc-records tbody");
  const move = (n: number) => {
    const x = list[Math.max(0, Math.min(list.length - 1, n))];
    if (e.shiftKey) {
      rangeFrom ||= row;
      if (!picked.has(row)) picked.add(row);
      picked.add(x.id);
      goTo(x.id);
      repaint();
    }
    goTo(x.id);
    if (shownRecord()) show(x.id);
  };
  const page = 15;
  switch (e.key) {
    case "ArrowDown":
      move(inTable ? i + 1 : Math.max(0, i));
      return true;
    case "ArrowUp":
      move(inTable ? i - 1 : Math.max(0, i));
      return true;
    case "PageDown":
      move(i + page);
      return true;
    case "PageUp":
      move(i - page);
      return true;
    case "Home":
      move(0);
      return true;
    case "End":
      move(list.length - 1);
      return true;
    case " ":
      if (!inTable) return false;
      pick(row);
      return true;
    case "Enter":
      if (!inTable) return false;
      show(row);
      return true;
    case "F2":
      editCell(row, "note");
      return true;
    case "Delete":
      askDeleteRecords(picked.size ? [...picked] : [row], () => {
        picked.clear();
        if (shownRecord()) closePanel();
      });
      return true;
    case "Escape":
      if (!picked.size) return false;
      picked.clear();
      repaint();
      return true;
  }
  if (e.code === "KeyE" && row) {
    late.entryPanel(shownRecord() || row);
    return true;
  }
  return false;
}

export function pcTable(v) {
  list = pcList();
  const ids = new Set(list.map(x => x.id));
  for (const id of picked) if (!ids.has(id)) picked.delete(id);
  if (!ids.has(row)) row = list[0]?.id || "";
  const box = el("div", { class: "card pc-records" });
  v.querySelector(".pc-views").append(...toolbar().filter(Boolean));
  v.append(
    pcFilterBar(
      pcR,
      "r",
      (soft?) => {
        pcShown = 150;
        /* while the text is typed only the rows change, the field keeps the keyboard */
        if (soft) repaint();
        else draw();
        return true;
      },
      { extra: columnsMenu() }
    ),
    el("div", { class: "bulk-place" }),
    box,
    el("div", { class: "pc-sum", role: "status" })
  );
  listen(box);
  repaint();
  const at = (pcTable as any).at;
  if (at && at.key === tableKeyOf()) box.scrollTop = at.y;
  box.onscroll = () => ((pcTable as any).at = { key: tableKeyOf(), y: box.scrollTop });
}
const tableKeyOf = () => JSON.stringify([pcPeriod, S.anchor, pcFrom, pcTo, pcR, pcSort]);

export const phoneRecords = SCREENS.records;
SCREENS.records = v => {
  if (!pcs().table) return phoneRecords(v);
  if (S.sub !== "cal" && S.sub !== "months") S.sub = "days";
  v.append(
    el(
      "div",
      { class: "pc-views" },
      el(
        "div",
        { class: "seg" },
        ...[
          ["days", T("Таблица")],
          ["cal", T("Календарь")],
          ["months", T("Месяцы")],
        ].map(([k, n]) =>
          el(
            "button",
            {
              class: S.sub === k ? "on" : "",
              onclick: () => {
                S.sub = k;
                draw();
              },
            },
            n
          )
        )
      )
    )
  );
  if (S.sub === "days") return pcTable(v);
  v.append(accPick());
  (S.sub === "cal" ? calendar : months)(v);
};

export function setPcPeriod(value: typeof pcPeriod) {
  pcPeriod = value;
}
