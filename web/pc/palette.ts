import { late } from "../late";
import { N, T } from "../i18n";
import { EXP, INC, TRF, ru } from "../core/util";
import { C, S, aname, balances, db, full, money, shownBalance } from "../core/model";
import { emoji } from "../core/categories";
import { goals } from "../core/goals";
import { loans, openLoans } from "../core/loans";
import { rules } from "../core/recurring";
import { el, icon } from "../ui/dom";
import { fold } from "../ui/notes";
import { searchText } from "../ui/details";
import { ruleSheet } from "../screens/payments";
import { draw } from "../main";
import { pcBlank } from "./filters";
import { pcR, setPcPeriod } from "./table";
import { entryPanel } from "./entry-panel";
import { pcSign, pcWhat } from "./bits";
import { sectionName, sections } from "./sections";

/*
 * Ctrl+K: one field that finds records, accounts, categories, goals, loans, recurring payments and
 * sections, and runs the usual commands. All of it works without the mouse.
 */
interface Hit {
  group: string;
  label: string;
  hint?: string;
  pic: string | Node;
  run: () => void;
}
const has = (text: string, w: string[]) => {
  const t = fold(text);
  return w.every(x => t.includes(x));
};
/** The records table showing one category, all time. */
export function openCategory(id: string) {
  S.tab = "records";
  S.sub = "days";
  Object.assign(pcR, pcBlank(), { cats: [id] });
  setPcPeriod("all");
  draw();
}
const commands = (): Hit[] =>
  [
    [N("Новый расход"), "N", () => entryPanel(null, { type: EXP })],
    [N("Новый доход"), "", () => entryPanel(null, { type: INC })],
    [N("Новый перевод"), "", () => entryPanel(null, { type: TRF })],
    [
      N("Календарь платежей"),
      "",
      () => {
        S.payView = "month";
        go("payments");
      },
    ],
    ...(openLoans().length ? [[N("Внести платёж по кредиту"), "", () => late.loanPaySheet()]] : []),
    [N("Горячие клавиши"), "?", () => showKeys()],
  ].map(([label, hint, run]: any) => ({
    group: T("Команды"),
    label: T(label),
    hint,
    pic: icon("plus"),
    run,
  }));
let go: (k: string) => void = () => {};
/** Opening a section is desktop.ts's; it starts last and hands it over. */
export function setGo(value: typeof go) {
  go = value;
}

export function findAll(text: string): Hit[] {
  const w = fold(text).split(/\s+/).filter(Boolean),
    places = sections().map(([k, pic]) => ({
      group: T("Разделы"),
      label: sectionName(k),
      pic: icon(pic),
      run: () => go(k),
    }));
  if (!w.length) return [...commands(), ...places];
  const bal = balances(),
    out: Hit[] = [
      ...commands().filter(h => has(h.label, w)),
      ...places.filter(h => has(h.label, w)),
      ...db.accounts
        .filter(a => !a.gone && has(aname(a.id), w))
        .slice(0, 6)
        .map(a => ({
          group: T("Счета"),
          label: aname(a.id),
          hint: money(shownBalance(a, bal[a.id]), a.cur),
          pic: icon("wallet"),
          run: () => late.accountPanel(a.id),
        })),
      ...db.cats
        .filter(c => !c.gone && has(full(c.id), w))
        .slice(0, 6)
        .map(c => ({
          group: T("Категории"),
          label: full(c.id),
          hint: c.type === INC ? T("Доход") : T("Расход"),
          pic: emoji(c.id),
          run: () => openCategory(c.id),
        })),
      ...goals()
        .filter(g => has(g.name, w))
        .map(g => ({
          group: T("Цели"),
          label: g.name,
          hint: money(g.target, g.cur),
          pic: icon("target"),
          run: () => {
            S.goal = g.id;
            S.tab = "goals";
            draw();
          },
        })),
      ...loans()
        .filter(l => has(l.name, w))
        .map(l => ({
          group: T("Кредиты"),
          label: l.name,
          hint: money(l.principal, l.cur),
          pic: icon("loan"),
          run: () => {
            S.loan = l.id;
            S.tab = "loans";
            draw();
          },
        })),
      ...rules()
        .filter(r => has(r.name + " " + (r.note || ""), w))
        .map(r => ({
          group: T("Регулярные платежи"),
          label: r.name,
          hint: money(r.amount, late.db.accounts.find(a => a.id === r.acc)?.cur),
          pic: icon("cal"),
          run: () => {
            S.payView = "rules";
            go("payments");
            ruleSheet(r);
          },
        })),
    ];
  /* records: newest first; an amount typed as 12,50 or 12.5 finds the sum */
  const amount = /^\d+([.,]\d{1,2})?$/.test(text.trim())
    ? Math.round(+text.trim().replace(",", ".") * 100)
    : null;
  let n = 0;
  for (let i = db.tx.length - 1; i >= 0 && n < 12; i--) {
    const x = db.tx[i];
    if (
      x.amt !== amount &&
      !has(searchText(x) + " " + (x.cat && C[x.cat] ? full(x.cat) : "") + " " + ru(x.date), w)
    )
      continue;
    n++;
    out.push({
      group: T("Записи"),
      label: x.note || pcWhat(x),
      hint: ru(x.date) + " · " + pcSign(x),
      pic: x.cat ? emoji(x.cat) : "🔁",
      run: () => {
        S.tab = "records";
        S.sub = "days";
        S.anchor = x.date;
        Object.assign(pcR, pcBlank());
        setPcPeriod("month");
        draw();
        late.recordPanel(x.id);
      },
    });
  }
  if (n === 12)
    out.push({
      group: T("Записи"),
      label: T("Все найденные записи в таблице"),
      pic: icon("search"),
      run: () => {
        S.tab = "records";
        S.sub = "days";
        Object.assign(pcR, pcBlank(), { q: text.trim() });
        setPcPeriod("all");
        draw();
      },
    });
  return out;
}

let back: HTMLElement | null = null;
export const paletteOpen = () => !!document.getElementById("pc-over");
export function closePalette(): boolean {
  const o = document.getElementById("pc-over");
  if (!o) return false;
  o.remove();
  if (back?.isConnected) back.focus({ preventScroll: true });
  return true;
}
function over(label: string, ...nodes) {
  closePalette();
  back = document.activeElement as HTMLElement;
  const box = el("div", { class: "over-box" }, ...nodes),
    o = el("div", { id: "pc-over", onmousedown: e => e.target === o && closePalette() }, box);
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", label);
  /* Tab stays inside */
  box.addEventListener("keydown", e => {
    if (e.key !== "Tab") return;
    const f = [...box.querySelectorAll("input,button")] as HTMLElement[];
    if (!f.length) return;
    const last = e.shiftKey ? f[0] : f[f.length - 1];
    if (document.activeElement === last || f.length === 1) {
      e.preventDefault();
      (e.shiftKey ? f[f.length - 1] : f[0]).focus();
    }
  });
  document.body.append(o);
  return box;
}
export function openPalette() {
  let hits: Hit[] = [],
    at = 0;
  const input = el("input", {
      type: "text",
      placeholder: T("Найти запись, счёт, категорию, раздел или команду"),
      ariaLabel: T("Поиск и команды"),
      autocomplete: "off",
      spellcheck: false,
    }),
    list = el("div", { class: "hits", id: "pc-hits" });
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", "pc-hits");
  list.setAttribute("role", "listbox");
  const rows = () => [...list.querySelectorAll(".hit")] as HTMLElement[];
  const mark = (n: number) => {
    at = n;
    rows().forEach((r, i) => {
      r.classList.toggle("at", i === n);
      r.setAttribute("aria-selected", String(i === n));
    });
    rows()[n]?.scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", "hit-" + n);
  };
  const run = (h: Hit) => {
    back = null;
    closePalette();
    h?.run();
  };
  const paint = () => {
    hits = findAll(input.value);
    let group = "";
    list.replaceChildren(
      ...hits.flatMap((h, i) => {
        const r = el(
          "div",
          {
            class: "hit",
            id: "hit-" + i,
            onclick: () => run(h),
            onmousemove: () => at !== i && mark(i),
          },
          el("span", { class: "em" }, h.pic),
          el("span", { class: "grow" }, h.label),
          h.hint ? el("small", {}, h.hint) : null
        );
        r.setAttribute("role", "option");
        const head = h.group !== group ? [el("small", { class: "hit-group" }, h.group)] : [];
        group = h.group;
        return [...head, r];
      }),
      ...(hits.length ? [] : [el("div", { class: "empty" }, T("Ничего не найдено"))])
    );
    mark(0);
  };
  input.oninput = paint;
  input.onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (hits.length) mark((at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (hits[at]) run(hits[at]);
    }
  };
  over(T("Поиск и команды"), input, list);
  paint();
  input.focus();
}

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
export const CTRL = mac ? "⌘" : "Ctrl";
/** The list of keys, also shown by "?". */
export function showKeys() {
  const rows: [string, string][] = [
      ["N", N("Новая запись")],
      [CTRL + " + K", N("Поиск и команды")],
      ["/", N("Поиск по записям")],
      ["Esc", N("Закрыть панель, список или окно")],
      ["?", N("Горячие клавиши")],
    ],
    form: [string, string][] = [
      ["Enter", N("Сохранить")],
      ["Shift + Enter", N("Сохранить и ввести следующую")],
      [CTRL + " + Enter", N("Сохранить из любого поля")],
      ["Tab", N("Следующее поле")],
      ["↑ ↓ Enter", N("Выбрать в списке")],
    ],
    table: [string, string][] = [
      ["↑ ↓", N("Перейти по строкам")],
      ["Shift + ↑ ↓", N("Выделить подряд")],
      [N("Пробел"), N("Выделить строку")],
      [CTRL + " + A", N("Выделить все")],
      ["Enter", N("Показать подробности")],
      ["E", N("Изменить запись")],
      ["F2", N("Изменить комментарий на месте")],
      ["Delete", N("Удалить выбранное")],
    ];
  const part = (title: string, l: [string, string][]) => [
    el("h3", {}, title),
    el(
      "dl",
      { class: "keys-list" },
      ...l.flatMap(([k, what]) => [el("dt", {}, el("kbd", {}, T(k))), el("dd", {}, T(what))])
    ),
  ];
  const close = el("button", { class: "main", onclick: () => closePalette() }, T("Закрыть"));
  over(
    T("Горячие клавиши"),
    el(
      "div",
      { class: "keys-box" },
      el("h2", {}, T("Горячие клавиши")),
      ...part(T("Везде"), rows),
      ...part(T("Форма записи"), form),
      ...part(T("Таблица записей"), table),
      close
    )
  );
  close.focus();
}
