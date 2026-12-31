import { late, provide } from "../late";
import { T } from "../i18n";
import { ADJ, EXP, INC, TRF, ru } from "../core/util";
import {
  ALL_TIME,
  limitTone,
  A,
  C,
  aname,
  balances,
  db,
  full,
  money,
  moves,
  num,
  root,
  toByn,
  bynRate,
  today,
  shownBalance,
} from "../core/model";
import { pkey } from "../core/period";
import { emoji } from "../core/categories";
import { digits, sym } from "../core/currency";
import { loans, loanState, payPartners, txLoan } from "../core/loans";
import { goalProgress, linkedTo } from "../core/goals";
import { rules } from "../core/recurring";
import { save } from "../data/storage";
import { el } from "../ui/dom";
import { creditBar } from "../ui/widgets";
import { tagNames } from "../ui/details";
import { accountSheet, typeName } from "../screens/accounts-edit";
import { draw } from "../main";
import { closePanel, facts, openPanel, panelKey } from "./panel";
import { askDeleteRecords, entryPanel } from "./entry-panel";
import { pcKind, pcPhoto, pcSign, pcWhat } from "./bits";

provide({
  get recordPanel() {
    return recordPanel;
  },
  get accountPanel() {
    return accountPanel;
  },
});

/* What is known about one record or one account, beside the page it was opened from. */
const kindWord = (x: Tx) =>
  ({
    [EXP]: T("Расход"),
    [INC]: T("Доход"),
    [TRF]: T("Перевод"),
    [ADJ]: T("Корректировка баланса"),
  })[x.type];
const small = (x: Tx) =>
  el(
    "button",
    { type: "button", class: "mini-row", onclick: () => recordPanel(x.id) },
    el("span", { class: "date" }, ru(x.date).slice(0, 5)),
    el("span", { class: "grow" }, x.note || pcWhat(x)),
    el("b", { class: pcKind(x) }, pcSign(x))
  );
/** The recurring payment a record stands for. */
const paidRule = (id: string) => {
  for (const r of rules())
    for (const [date, d] of Object.entries(r.occ)) if (d.tx === id) return r.name + ", " + ru(date);
  return "";
};

export function recordPanel(id: string) {
  const x = db.tx.find(t => t.id === id);
  if (!x) return void closePanel();
  const cur = A[x.acc]?.cur || "BYN",
    loan = txLoan(x),
    twins = payPartners(x),
    month = pkey(x.date),
    alike_ = db.tx.filter(
      t => t.id !== x.id && t.type === x.type && (x.note ? t.note === x.note : t.cat === x.cat)
    ),
    inCat = x.cat
      ? db.tx
          .filter(t => t.type === x.type && root(t.cat) === root(x.cat) && pkey(t.date) === month)
          .reduce((s, t) => s + t.byn, 0)
      : 0;
  openPanel({
    key: "tx:" + id,
    title: kindWord(x),
    redraw: () => recordPanel(id),
    body: [
      el("div", { class: "big " + pcKind(x) }, pcSign(x) + (cur === "BYN" ? " " + sym(cur) : "")),
      facts([
        [T("Дата"), ru(x.date)],
        [T("Категория"), x.cat ? emoji(x.cat) + " " + full(x.cat) : ""],
        [x.type === TRF ? T("Со счёта") : T("Счёт"), aname(x.acc)],
        [T("На счёт"), x.type === TRF ? aname(x.to) : ""],
        [
          T("Зачислено"),
          x.type === TRF && A[x.to] && A[x.to].cur !== cur ? money(x.toAmt, A[x.to].cur) : "",
        ],
        [T("В рублях по курсу записи"), cur === "BYN" ? "" : "≈ " + money(Math.abs(x.byn))],
        [T("Комментарий"), x.note],
        [T("Описание"), x.desc || ""],
        [
          T("Теги"),
          tagNames(x)
            .map(n => "#" + n)
            .join(" "),
        ],
        [
          T("Кредит"),
          loan ? loan.loan.name + (loan.early ? " · " + T("досрочное погашение") : "") : "",
        ],
        [T("Регулярный платёж"), paidRule(x.id)],
        [T("В этой категории за месяц"), x.cat && C[x.cat] ? money(inCat) : ""],
      ]),
      ...(twins.length
        ? [
            el("h3", {}, T("Вместе в одном платеже")),
            el("div", { class: "mini" }, ...twins.map(small)),
            el(
              "button",
              { type: "button", class: "sec", onclick: () => late.loanPaySheet({ record: x }) },
              T("Изменить весь платёж")
            ),
          ]
        : []),
      ...(x.photos?.length
        ? [el("div", { class: "thumbs" }, ...x.photos.map(n => pcPhoto(n)))]
        : []),
      ...(alike_.length
        ? [
            el("h3", {}, x.note ? T("Ещё с этим комментарием") : T("Ещё в этой категории")),
            el("div", { class: "mini" }, ...alike_.slice(-5).reverse().map(small)),
          ]
        : []),
    ],
    foot: [
      el(
        "button",
        { type: "button", class: "main", title: "E", onclick: () => entryPanel(id) },
        T("Изменить")
      ),
      x.type === ADJ
        ? null
        : el(
            "button",
            {
              type: "button",
              class: "sec",
              title: T("Новая запись с теми же полями"),
              onclick: () => duplicate(x),
            },
            T("Копия")
          ),
      el(
        "button",
        {
          type: "button",
          class: "sec",
          title: x.mark ? T("Убрать из закладок") : T("В закладки"),
          ariaLabel: x.mark ? T("Убрать из закладок") : T("В закладки"),
          onclick: () => {
            if (x.mark) delete x.mark;
            else (x as any).mark = true;
            save();
            draw();
          },
        },
        x.mark ? "🔖" : "☆"
      ),
      el(
        "button",
        {
          type: "button",
          class: "sec out",
          title: "Delete",
          onclick: () => askDeleteRecords([id], closePanel),
        },
        T("Удалить")
      ),
    ],
  });
}
/** The same record again, dated today; the amount is there to be checked. */
export const duplicate = (x: Tx) =>
  entryPanel(null, {
    type: x.type,
    acc: x.acc,
    to: x.to,
    cat: x.cat,
    note: x.note,
    desc: x.desc || "",
    tags: [...(x.tags || [])],
    amt: String(x.amt / 100).replace(".", ","),
    toAmt: x.toAmt ? String(x.toAmt / 100).replace(".", ",") : "",
    date: today,
  });

export function accountPanel(id: string) {
  const a = A[id];
  if (!a || a.gone) return void closePanel();
  const b = balances(ALL_TIME),
    cur = a.cur || "BYN",
    shown = shownBalance(a, b[id]),
    list = db.tx.filter(x => x.acc === id || x.to === id),
    now = list.filter(x => pkey(x.date) === pkey(today)),
    flow = (sign: number) =>
      now
        .flatMap(x => moves(x))
        .filter(m => m[0] === id && m[1] * sign > 0)
        .reduce((s, m) => s + Math.abs(m[1]), 0),
    own = loans().filter(l => l.acc === id && !l.closed),
    aims = linkedTo(id);
  openPanel({
    key: "acc:" + id,
    title: aname(id),
    redraw: () => accountPanel(id),
    body: [
      el(
        "div",
        { class: "big " + (limitTone(a, b[id]) || (shown < 0 ? "out" : "")) },
        money(shown, cur)
      ),
      creditBar(a, b[id]),
      late.accountNotes()(a),
      late.hasPlan(a)
        ? el(
            "button",
            { type: "button", class: "sec", onclick: () => late.accountPlan(a) },
            late.hasPlan(a)
          )
        : null,
      facts([
        [T("Тип счёта"), typeName(a.group)],
        [T("Валюта"), cur],
        [
          T("В рублях"),
          cur === "BYN" ? "" : bynRate(cur) ? "≈ " + money(toByn(shown, id)) : T("без курса"),
        ],
        [T("Пришло за месяц"), "+" + num(flow(1), digits(cur)) + " " + sym(cur)],
        [T("Ушло за месяц"), "−" + num(flow(-1), digits(cur)) + " " + sym(cur)],
        [T("Записей"), String(list.length)],
        [
          T("Состояние"),
          [a.hidden ? T("скрытый") : "", a.excluded ? T("вне итогов") : T("входит в капитал")]
            .filter(Boolean)
            .join(", "),
        ],
        ...own.map(
          l => [T("Кредит"), l.name + " · " + money(loanState(l, b).owed, l.cur)] as [string, any]
        ),
        ...aims.map(
          g =>
            [T("Цель"), g.name + " · " + Math.round(goalProgress(g, b).percent) + "%"] as [
              string,
              any,
            ]
        ),
      ]),
      el("h3", {}, T("Баланс за год")),
      late.yearLine(a),
      el("h3", {}, T("Последние записи")),
      el(
        "div",
        { class: "mini" },
        ...(list.length
          ? list.slice(-10).reverse().map(small)
          : [el("small", {}, T("Записей нет"))])
      ),
    ],
    foot: [
      el(
        "button",
        { type: "button", class: "main", onclick: () => late.pcOpenAccount(id) },
        T("Все записи счёта")
      ),
      el("button", { type: "button", class: "sec", onclick: () => accountSheet(a) }, T("Изменить")),
      el(
        "button",
        { type: "button", class: "sec", onclick: () => entryPanel(null, { acc: id }) },
        "＋ " + T("Запись")
      ),
    ],
  });
}
export const shownRecord = () => (panelKey().startsWith("tx:") ? panelKey().slice(3) : "");
