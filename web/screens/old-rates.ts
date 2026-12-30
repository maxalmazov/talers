/*
 * Records counted one to one before their currency had a rate: shown, and recalculated only on the
 * user's word. The values they had are kept in db.recalcUndo, so that it can be taken back.
 */
import { late } from "../late";
import { T } from "../i18n";
import { ru } from "../core/util";
import { A, aname, db, index, money, offeredRate } from "../core/model";
import { oddTransfers, oneToOne, recalculated } from "../core/record";
import { sym } from "../core/currency";
import { persist } from "../data/storage";
import { typedRate } from "../ui/rate-line";
import { card, closeSheet, confirmBox, el, notify, sheet, toast } from "../ui/dom";

type Field = "byn" | "toAmt";
type Undo = Record<string, [number, number]>;
/* where the earlier values of each field are kept */
const KEPT: Record<Field, string> = { byn: "recalcUndo", toAmt: "transferUndo" };

/** Writes new values; when they cannot be saved, everything stays as it was. */
function write(field: Field, values: Record<string, number>, undo: Undo | undefined): boolean {
  const key = KEPT[field],
    list = db.tx.filter(x => x.id in values),
    before = list.map(x => x[field]),
    kept = db[key];
  list.forEach(x => (x[field] = values[x.id]));
  undo ? (db[key] = undo) : delete db[key];
  index();
  if (persist()) return true;
  list.forEach((x, i) => (x[field] = before[i]));
  kept ? (db[key] = kept) : delete db[key];
  index();
  return false;
}
/* changes these records, remembering what they held */
function change(field: Field, list: Tx[], next: (x: Tx) => number): boolean {
  const values: Record<string, number> = {},
    old: Undo = { ...db[KEPT[field]] };
  for (const x of list) {
    values[x.id] = next(x);
    old[x.id] = [x[field]!, values[x.id]];
  }
  return write(field, values, old);
}
/** Recalculates these records of one currency at a rate. */
export const recalc = (list: Tx[], rate: number): boolean =>
  change("byn", list, x => recalculated(x, rate));
/* only what nobody changed since goes back */
function takeBack(field: Field): boolean {
  const values: Record<string, number> = {};
  for (const x of db.tx) {
    const was = db[KEPT[field]]?.[x.id];
    if (was && x[field] === was[1]) values[x.id] = was[0];
  }
  return write(field, values, undefined);
}
const undoButton = (field: Field, text: string, ask: string) =>
  el(
    "button",
    {
      class: "sec",
      onclick: () =>
        confirmBox(ask, () => {
          if (!takeBack(field)) return notify(T("Не удалось сохранить данные"));
          late.draw();
        }),
    },
    text
  );

function recalcSheet(cur: string) {
  const list = oneToOne()
      .filter(x => A[x.acc].cur === cur)
      .sort((a, b) => b.date.localeCompare(a.date)),
    start = db.rates[cur] || offeredRate(cur),
    rate = el("input", {
      inputMode: "decimal",
      autocomplete: "off",
      value: start ? String(Number(start.toPrecision(8))).replace(".", ",") : "",
    }),
    rows = list.map(x => {
      const box = el("input", { type: "checkbox", checked: true }),
        next = el("small", {});
      return {
        x,
        box,
        next,
        node: el(
          "label",
          { class: "row item" },
          box,
          el(
            "div",
            { class: "grow" },
            ru(x.date) + " · " + aname(x.acc) + (x.note ? " · " + x.note : ""),
            next
          ),
          el("div", { class: "sum" }, (x.type === 1 ? "+" : "") + money(x.amt, cur))
        ),
      };
    }),
    show = () => {
      const r = typedRate(rate.value);
      for (const row of rows)
        row.next.textContent =
          T("сейчас {sum}", { sum: money(row.x.byn) }) +
          (r ? " → " + money(recalculated(row.x, r)) : "");
    };
  rate.oninput = show;
  show();
  sheet(
    T("Записи, посчитанные 1 к 1"),
    el("p", { class: "plan-note" }, T("Отметьте записи и проверьте курс.")),
    el("small", {}, T("Сколько Br за 1 {cur}", { cur: sym(cur) })),
    rate,
    ...rows.map(r => r.node),
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const r = typedRate(rate.value),
            chosen = rows.filter(row => row.box.checked).map(row => row.x);
          if (!r) return toast(T("Введите курс валюты"));
          if (!chosen.length) return toast(T("Ничего не выбрано"));
          confirmBox(T("Пересчитать записи: {n}?", { n: chosen.length }), () => {
            if (!recalc(chosen, r)) return notify(T("Не удалось сохранить данные"));
            /* the rate stands for the currency too, when it had none */
            if (!db.rates[cur]) {
              db.rates[cur] = r;
              persist();
            }
            closeSheet();
            late.draw();
            toast(T("Пересчитано: {n}", { n: chosen.length }));
          });
        },
      },
      T("Пересчитать")
    )
  );
}

/** The notice with a button for each currency; nothing when there are no such records. */
export function oneToOneCard(withUndo = false) {
  const curs = [...new Set(oneToOne().map(x => A[x.acc].cur))],
    undo = withUndo && db.recalcUndo;
  if (!curs.length && !undo) return null;
  return card(
    el("h2", {}, T("Записи, посчитанные 1 к 1")),
    curs.length
      ? el(
          "p",
          { class: "plan-note" },
          T("Пока у валюты не было курса, эти суммы считались рублями.")
        )
      : null,
    ...curs.map(cur =>
      el(
        "button",
        { class: "sec", onclick: () => recalcSheet(cur) },
        T("Посмотреть: {cur}, записей {n}", {
          cur,
          n: oneToOne().filter(x => A[x.acc].cur === cur).length,
        })
      )
    ),
    undo ? undoButton("byn", T("Отменить пересчёт"), T("Вернуть прежние суммы в рублях?")) : null
  );
}

function transferSheet() {
  const rows = oddTransfers()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(x => {
      const box = el("input", { type: "checkbox", checked: true }),
        cur = A[x.acc].cur;
      return {
        x,
        box,
        node: el(
          "label",
          { class: "row item" },
          box,
          el(
            "div",
            { class: "grow" },
            ru(x.date) + " · " + aname(x.acc) + " → " + aname(x.to!),
            el(
              "small",
              {},
              T("списано {a}, зачислено {b}", {
                a: money(x.amt, cur),
                b: money(x.toAmt!, cur),
              })
            )
          )
        ),
      };
    });
  sheet(
    T("Переводы с разными суммами"),
    el("p", { class: "plan-note" }, T("Зачисленная сумма станет равна списанной.")),
    ...rows.map(r => r.node),
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const chosen = rows.filter(r => r.box.checked).map(r => r.x);
          if (!chosen.length) return toast(T("Ничего не выбрано"));
          confirmBox(T("Исправить переводы: {n}?", { n: chosen.length }), () => {
            if (!change("toAmt", chosen, x => x.amt))
              return notify(T("Не удалось сохранить данные"));
            closeSheet();
            late.draw();
          });
        },
      },
      T("Исправить")
    )
  );
}

/** The notice about transfers in one currency with two sums; nothing when there are none. */
export function oddTransferCard(withUndo = false) {
  const n = oddTransfers().length,
    undo = withUndo && db.transferUndo;
  if (!n && !undo) return null;
  return card(
    el("h2", {}, T("Переводы с разными суммами")),
    n
      ? el(
          "p",
          { class: "plan-note" },
          T("Счета в одной валюте, а зачислено не столько, сколько списано.")
        )
      : null,
    n ? el("button", { class: "sec", onclick: transferSheet }, T("Посмотреть: {n}", { n })) : null,
    undo
      ? undoButton("toAmt", T("Отменить исправление"), T("Вернуть прежние суммы переводов?"))
      : null
  );
}
