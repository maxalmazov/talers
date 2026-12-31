import { late, provide } from "../late";
import { T } from "../i18n";
import { MONTHS, iso, parseD } from "../core/util";
import {
  ALL_TIME,
  balances,
  db,
  money,
  moves,
  num,
  toByn,
  today,
  A,
  worthOf,
  worthThen,
} from "../core/model";
import { $ } from "../core/util";
import { pbounds, pkey } from "../core/period";
import { card, closeSheet, el, select, sheet, switchRow } from "../ui/dom";
import { noRateNote } from "../ui/rate-line";
import { save } from "../data/storage";
import { pendingNote } from "../core/recurring";
provide({
  get capitalCard() {
    return capitalCard;
  },
});

export const CAP_VIEWS = () => [
  ["total", T("Все счета, на сегодня")],
  ["accounts", T("Выбранные счета")],
  ["months", T("На конец месяца")],
];
/* the month for "months": a chosen one, or the previous one by default */
export const capMonths = () =>
  netByMonth([], 25)
    .map(x => x[0])
    .slice(0, -1)
    .reverse();
export const capMonthName = k => MONTHS[+k.slice(5) - 1] + " " + k.slice(0, 4);
export function capitalCard(live, b) {
  const view = db.capView || "total";
  let list = live.filter(late.counted),
    balance = a => toByn(worthOf(a, b[a.id]), a.id),
    label = T("Капитал");
  if (view === "accounts" && db.capAccs) {
    list = list.filter(a => db.capAccs.includes(a.id));
    label += " · " + T("выбранные счета");
  }
  if (view === "months") {
    const k = db.capMonth || capMonths()[0],
      end = pbounds(k)[1] < today ? pbounds(k)[1] : today,
      have = {};
    for (const x of db.tx)
      if (x.date <= end) for (const [a, v] of moves(x)) have[a] = (have[a] || 0) + v;
    balance = a => toByn(worthThen(a, have[a.id], end), a.id);
    label += " · " + capMonthName(k);
  }
  /* a month gone by has nothing still to come */
  const note = view === "months" ? "" : pendingNote(list, true);
  const values = list.map(balance),
    total = f => values.filter(f).reduce((s, v) => s + v, 0);
  return el(
    "div",
    { class: "card hero capital" },
    el(
      "div",
      { class: "row" },
      el("small", {}, label),
      el(
        "button",
        {
          type: "button",
          class: "month-pick cap-edit",
          ariaLabel: T("Настроить"),
          onclick: capitalSheet,
        },
        "✎"
      )
    ),
    el("div", { class: "big" }, money(total(() => true))),
    noRateNote(list.filter(a => b[a.id]).map(a => a.cur)),
    el(
      "div",
      { class: "cols" },
      el("div", {}, el("small", {}, T("Активы")), el("b", {}, num(total(v => v > 0)))),
      el("div", {}, el("small", {}, T("Долги")), el("b", {}, num(total(v => v < 0))))
    ),
    note ? el("small", { class: "pending-note" }, note) : null
  );
}
/* the same settings over the card, which follows every change */
export function capitalSheet() {
  const box = el("div", {}),
    fill = () => {
      box.replaceChildren();
      capitalSettings(box, () => {
        late.draw();
        fill();
      });
    };
  fill();
  sheet(
    T("Что считать в капитале"),
    box,
    el("button", { type: "button", class: "main", onclick: closeSheet }, T("Готово"))
  );
  /* every change is saved at once */
  $("sheet").dataset.live = "1";
}
export function capitalSettings(v, changed = late.draw) {
  const view = db.capView || "total",
    all = db.accounts.filter(late.counted);
  const box = card(
    el("small", {}, T("Что считать в карточке")),
    select(view, CAP_VIEWS(), x => {
      db.capView = x;
      save();
      changed();
    })
  );
  v.append(box);
  if (view === "months")
    box.append(
      el("small", {}, T("Месяц")),
      select(
        db.capMonth || "",
        [["", T("Прошлый месяц")], ...capMonths().map(k => [k, capMonthName(k)])],
        k => {
          db.capMonth = k;
          save();
          changed();
        }
      ),
      el("small", {}, T("Прошлые остатки пересчитываются по сегодняшнему курсу."))
    );
  if (view === "accounts") {
    const picked = new Set(
        all.filter(a => !db.capAccs || db.capAccs.includes(a.id)).map(a => a.id)
      ),
      bal = balances(ALL_TIME);
    v.append(
      card(
        ...all.map(a =>
          switchRow(a.name, money(worthOf(a, bal[a.id]), a.cur), picked.has(a.id), on => {
            on ? picked.add(a.id) : picked.delete(a.id);
            db.capAccs = picked.size === all.length ? null : [...picked];
            save();
            late.draw();
          })
        )
      )
    );
  }
}
/* [month, net worth at its end] for the last n months, at today's rates */
/** Month key and net worth at its end, for the last n months. */
export function netByMonth(accounts, n): [string, number][] {
  const keys = [pkey(today)];
  while (keys.length < n) {
    const d = parseD(pbounds(keys[0])[0]);
    d.setDate(d.getDate() - 1);
    keys.unshift(pkey(iso(d)));
  }
  const ids = new Set(accounts.map(a => a.id)),
    have = {},
    steps = db.tx.slice().sort((x, y) => (x.date < y.date ? -1 : 1));
  let at = 0;
  return keys.map(k => {
    const end = pbounds(k)[1] < today ? pbounds(k)[1] : today;
    for (; at < steps.length && steps[at].date <= end; at++)
      for (const [a, v] of moves(steps[at])) if (ids.has(a)) have[a] = (have[a] || 0) + v;
    return [
      k,
      Object.entries(have).reduce(
        (s, [a, v]) => s + toByn(worthThen(A[a], v as number, end), a),
        0
      ),
    ];
  });
}
