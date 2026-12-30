/*
 * Records counted one to one before their currency had a rate: shown, and recalculated only on the
 * user's word. The values they had are kept in db.recalcUndo, so that it can be taken back.
 */
import { late } from "../late";
import { T } from "../i18n";
import { ru } from "../core/util";
import { A, aname, db, index, money, offeredRate } from "../core/model";
import { oneToOne, recalculated } from "../core/record";
import { sym } from "../core/currency";
import { persist } from "../data/storage";
import { typedRate } from "../ui/rate-line";
import { card, closeSheet, confirmBox, el, notify, sheet, toast } from "../ui/dom";

/** Writes new values; when they cannot be saved, everything stays as it was. */
function write(values: Record<string, number>, undo: typeof db.recalcUndo): boolean {
  const list = db.tx.filter(x => x.id in values),
    before = list.map(x => x.byn),
    kept = db.recalcUndo;
  list.forEach(x => (x.byn = values[x.id]));
  undo ? (db.recalcUndo = undo) : delete db.recalcUndo;
  index();
  if (persist()) return true;
  list.forEach((x, i) => (x.byn = before[i]));
  kept ? (db.recalcUndo = kept) : delete db.recalcUndo;
  index();
  return false;
}
/** Recalculates these records of one currency at a rate. */
export function recalc(list: Tx[], rate: number): boolean {
  const values: Record<string, number> = {},
    old: Record<string, [number, number]> = { ...db.recalcUndo };
  for (const x of list) {
    values[x.id] = recalculated(x, rate);
    old[x.id] = [x.byn, values[x.id]];
  }
  return write(values, old);
}
/* only what nobody changed since goes back */
function takeBack(): boolean {
  const values: Record<string, number> = {};
  for (const x of db.tx) {
    const was = db.recalcUndo?.[x.id];
    if (was && x.byn === was[1]) values[x.id] = was[0];
  }
  return write(values, undefined);
}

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
    undo
      ? el(
          "button",
          {
            class: "sec",
            onclick: () =>
              confirmBox(T("Вернуть прежние суммы в рублях?"), () => {
                if (!takeBack()) return notify(T("Не удалось сохранить данные"));
                late.draw();
              }),
          },
          T("Отменить пересчёт")
        )
      : null
  );
}
