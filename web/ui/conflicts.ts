import { late, provide } from "../late";
import { N, T } from "../i18n";
import { ADJ, EXP, INC, TRF, ru, structuredCopy, uid } from "../core/util";
import { A, C, aname, db, full, index, money } from "../core/model";
import { alike, putAt } from "../core/merge";
import { save } from "../data/storage";
import { closeSheet, el, sheet } from "./dom";
import { tagNames } from "./details";

provide({
  get showConflicts() {
    return showConflicts;
  },
});

/*
 * What was changed on the phone and on a computer at once, differently. The database holds one of
 * the versions, db.conflicts the other; both are shown side by side and the user chooses.
 */
const FIELDS: Record<string, [string, (x: any) => string]> = {
  type: [
    N("Вид"),
    x =>
      ({
        [EXP]: T("Расход"),
        [INC]: T("Доход"),
        [TRF]: T("Перевод"),
        [ADJ]: T("Корректировка баланса"),
      })[x.type],
  ],
  amt: [N("Сумма"), x => money(Math.abs(x.amt), A[x.acc]?.cur)],
  acc: [N("Счёт"), x => aname(x.acc)],
  to: [N("На счёт"), x => (x.to ? aname(x.to) : "—")],
  toAmt: [N("Зачислено"), x => (x.toAmt ? money(x.toAmt, A[x.to]?.cur) : "—")],
  cat: [N("Категория"), x => (x.cat && C[x.cat] ? full(x.cat) : "—")],
  date: [N("Дата"), x => ru(x.date)],
  note: [N("Комментарий"), x => x.note || "—"],
  desc: [N("Описание"), x => x.desc || "—"],
  tags: [
    N("Теги"),
    x =>
      tagNames(x)
        .map(n => "#" + n)
        .join(" ") || "—",
  ],
  photos: [N("Фото"), x => String((x.photos || []).length)],
};
const KINDS: Record<string, string> = {
  accounts: N("Счёт"),
  cats: N("Категория"),
  budgets: N("Бюджет"),
  rates: N("Курсы для пересчёта"),
  goals: N("Цель"),
  loans: N("Кредит"),
  recurring: N("Регулярный платёж"),
  owes: N("Долг человеку"),
  tags: N("Теги"),
  cur: N("Валюты"),
};
const PARTS: Record<string, string> = {
  name: N("Название"),
  group: N("Тип счёта"),
  cur: N("Валюта"),
  icon: N("Значок"),
  parent: N("Родительская категория"),
  target: N("Сумма цели"),
  date: N("Дата"),
  amount: N("Сумма"),
  rateBp: N("Ставка"),
  term: N("Срок"),
  hidden: N("Скрытый"),
  excluded: N("Вне итогов"),
  gone: N("Удалён"),
};
const plainText = (v: any): string =>
  v === null || v === undefined
    ? T("нет")
    : v === true
      ? T("да")
      : v === false
        ? T("нет")
        : typeof v === "object"
          ? v.name || JSON.stringify(v).slice(0, 80)
          : String(v);
/* what a setting's clash is about: the item it belongs to and the field in it */
function about(c: Conflict): [string, string] {
  let o: any = db[c.kind],
    item = "";
  for (const k of c.path || []) {
    o = Array.isArray(o) ? o.find(x => x.id === k) : o?.[k];
    if (o && typeof o === "object" && o.name) item = o.name;
  }
  const last = (c.path || []).at(-1) || "";
  return [
    T(KINDS[c.kind] || N("Настройка")) + (item ? " «" + item + "»" : ""),
    PARTS[last] ? T(PARTS[last]) : item === "" ? last : "",
  ];
}
function rowsOf(c: Conflict): [string, string, string][] {
  if (c.kind !== "tx") return [[about(c)[1], plainText(c.mine), plainText(c.theirs)]];
  const deleted = T("Удалена"),
    show = (x: any, k: string) => (x ? FIELDS[k][1](x) : deleted);
  const now = db.tx.find(x => x.id === c.tx) || null;
  return Object.keys(FIELDS)
    .filter(k => !c.mine || !now || !alike(c.mine[k], now[k]))
    .filter(k => (c.mine || now)?.[k] !== undefined || (now && now[k] !== undefined))
    .map(k => [T(FIELDS[k][0]), show(c.mine, k), show(now, k)]);
}
/** Ends a conflict with the chosen version; "both" keeps this page's record as another one. */
export function resolveConflict(id: string, choice: "mine" | "theirs" | "both") {
  const c = (db.conflicts || []).find(x => x.id === id);
  if (!c) return;
  if (choice !== "theirs") {
    if (c.kind === "tx") {
      const at = db.tx.findIndex(x => x.id === c.tx);
      if (choice === "both") db.tx.push({ ...structuredCopy(c.mine), id: uid() });
      else if (!c.mine) at >= 0 && db.tx.splice(at, 1);
      else if (at >= 0) db.tx[at] = structuredCopy(c.mine);
      else db.tx.push(structuredCopy(c.mine));
    } else if (!c.path?.length) db[c.kind] = structuredCopy(c.mine);
    else putAt((db[c.kind] ??= {}), c.path, c.mine === null ? undefined : structuredCopy(c.mine));
  }
  db.conflicts = db.conflicts.filter(x => x.id !== id);
  index();
  save();
}
export function showConflicts() {
  const list = db.conflicts || [];
  if (!list.length) return closeSheet();
  const choose = (c: Conflict, how: "mine" | "theirs" | "both") => () => {
    resolveConflict(c.id, how);
    if ((db.conflicts || []).length) showConflicts();
    else closeSheet();
    late.draw();
    late.syncShown();
  };
  sheet(
    T("Изменено на двух устройствах"),
    el(
      "small",
      { class: "plan-note" },
      T(
        "Одно и то же изменили по-разному на телефоне и на компьютере. Обе версии сохранены, выберите нужную."
      )
    ),
    ...list.map(c => {
      const rows = rowsOf(c),
        x = c.mine || db.tx.find(t => t.id === c.tx),
        now = c.kind === "tx" && db.tx.some(t => t.id === c.tx);
      return el(
        "div",
        { class: "clash" },
        el(
          "b",
          {},
          c.kind === "tx"
            ? T("Запись") +
                (x ? " · " + ru(x.date) + " · " + money(Math.abs(x.amt), A[x.acc]?.cur) : "")
            : about(c)[0]
        ),
        el(
          "table",
          { class: "clash-table" },
          el(
            "tr",
            {},
            el("th", {}, ""),
            el("th", {}, T("Не сохранено")),
            el("th", {}, T("Сейчас в базе"))
          ),
          ...rows.map(r => el("tr", {}, ...r.map(t => el("td", {}, t))))
        ),
        el(
          "div",
          { class: "goal-actions" },
          el(
            "button",
            { class: "main", onclick: choose(c, "mine") },
            c.kind === "tx" && !c.mine ? T("Удалить запись") : T("Взять несохранённое")
          ),
          el("button", { class: "sec", onclick: choose(c, "theirs") }, T("Оставить как в базе")),
          c.kind === "tx" && c.mine && now
            ? el("button", { class: "sec", onclick: choose(c, "both") }, T("Сохранить обе записи"))
            : null
        )
      );
    })
  );
}
