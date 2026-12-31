import { linkedSums, noRateNote } from "../ui/rate-line";
import { late, provide } from "../late";
import { N, T } from "../i18n";
import { EXP, INC, MONTHS, TRF, WD, isLocked, ru, readNumber } from "../core/util";
import {
  A,
  C,
  S,
  aname,
  bynRate,
  cname,
  db,
  money,
  today,
  worthOf,
  shownBalance,
} from "../core/model";
import { catsOf } from "../core/categories";
import {
  type DayRule,
  type Repeat,
  type Unit,
  shiftDays,
  daysIn,
  weekday,
} from "../core/recurcalc";
import {
  type Occurrence,
  type Rule,
  type RuleInput,
  addRule,
  archive,
  changeOne,
  checkRule,
  confirm,
  decide,
  deleteRule,
  describe,
  forecast,
  link,
  lookAlikes,
  matchSuggestions,
  nextOf,
  notThis,
  occurrences,
  overdue,
  pause,
  reminders,
  reopen,
  resume,
  rules,
  pendingNote,
  type LoanDue,
  loanDues,
  settledByLoan,
  splitRule,
  stop,
  expectedTotals,
  updateRule,
} from "../core/recurring";
import { card, closeSheet, confirmBox, el, notify, section, select, sheet, toast } from "../ui/dom";
import { accSelect, catSelect } from "../ui/widgets";
import type { DueItem } from "./account-plans";
import { persist, save, storageBroken } from "../data/storage";
import { parseAmount } from "./goals";

provide({
  get paymentsScreen() {
    return paymentsScreen;
  },
  get upcomingBlock() {
    return upcomingBlock;
  },
  get syncReminders() {
    return syncReminders;
  },
});

/*
 * The payment calendar: expected payments of recurring rules (month, week, list), the rules, a
 * forecast of balances. Expected payments are never money: only "Pay" makes a record.
 * Data and rules: core/recurring.ts; dates: core/recurcalc.ts.
 */

const TYPE: Record<number, [string, string]> = {
  [INC]: ["↓", N("Доход")],
  [EXP]: ["↑", N("Расход")],
  [TRF]: ["⇄", N("Перевод")],
};
const STATUS: Record<string, [string, string]> = {
  upcoming: ["○", N("Ожидается")],
  due: ["●", N("Сегодня")],
  overdue: ["!", N("Просрочен")],
  completed: ["✓", N("Оплачен")],
  skipped: ["–", N("Пропущен")],
  cancelled: ["×", N("Не будет")],
  paused: ["⏸", N("На паузе")],
};
/* income is received, not paid */
const statusOf = (o: Occurrence): [string, string] =>
  o.type === INC && o.status === "completed" ? ["✓", N("Получен")] : STATUS[o.status];
const payWord = (o: Occurrence) => (o.type === INC ? T("Получить") : T("Оплатить"));
const typeClass = (t: number) => (t === INC ? "in" : t === EXP ? "out" : "");
const signed = (o: Occurrence) =>
  (o.type === INC ? "+" : o.type === EXP ? "−" : "") + money(o.pay.amount, o.cur);

/** Hands the reminders of the coming weeks to Android; the computer has none of its own. */
export function syncReminders() {
  const n = window.Store;
  if (!n?.remindersSet || isLocked() || !db || storageBroken) return;
  const why = n.remindersSet(JSON.stringify(reminders()));
  if (why) console.warn("reminders", why);
}
/* the user answered Android's question about notifications: only a refusal needs words */
window.onRemindersAnswer = granted => {
  if (!granted) notify(T("Разрешите уведомления, чтобы получать напоминания о платежах."));
  else syncReminders();
};

/* ---------- filters ---------- */
interface Filter {
  types: number[];
  acc: string;
  cat: string;
  rule: string;
  status: string;
  done: boolean;
}
const filter = (): Filter =>
  (S.payFilter ||= { types: [INC, EXP, TRF], acc: "", cat: "", rule: "", status: "", done: true });
const passes = (o: Occurrence, f = filter()) =>
  f.types.includes(o.type) &&
  (!f.acc || o.pay.acc === f.acc || o.pay.to === f.acc) &&
  (!f.cat || o.pay.cat === f.cat || C[o.pay.cat]?.parent === f.cat) &&
  (!f.rule || o.rule.id === f.rule) &&
  (!f.status || o.status === f.status) &&
  (f.done || !["completed", "skipped", "cancelled"].includes(o.status));

function filterSheet() {
  const f = filter();
  const box = (t: number) =>
    el(
      "label",
      { class: "row check" },
      el("input", {
        type: "checkbox",
        checked: f.types.includes(t),
        onchange: (e: Event) => {
          const on = (e.target as HTMLInputElement).checked;
          f.types = on ? [...f.types, t] : f.types.filter(x => x !== t);
          late.draw();
        },
      }),
      TYPE[t][0] + " " + T(TYPE[t][1])
    );
  sheet(
    T("Фильтр"),
    box(INC),
    box(EXP),
    box(TRF),
    el("small", {}, T("Счёт")),
    accSelect(f.acc, a => ((f.acc = a), late.draw()), { all: true }),
    el("small", {}, T("Категория")),
    catSelect(
      f.cat,
      [...catsOf(EXP), ...catsOf(INC)],
      T("Все категории"),
      c => ((f.cat = c), late.draw())
    ),
    el("small", {}, T("Правило")),
    select(
      f.rule,
      [["", T("Все правила")], ...rules().map(r => [r.id, r.name])],
      x => ((f.rule = x), late.draw())
    ),
    el("small", {}, T("Статус")),
    select(
      f.status,
      [["", T("Все статусы")], ...Object.entries(STATUS).map(([k, [, n]]) => [k, T(n)])],
      x => ((f.status = x), late.draw())
    ),
    el(
      "label",
      { class: "row check" },
      el("input", {
        type: "checkbox",
        checked: f.done,
        onchange: (e: Event) => ((f.done = (e.target as HTMLInputElement).checked), late.draw()),
      }),
      T("Показывать оплаченные и пропущенные")
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          S.payFilter = null;
          closeSheet();
          late.draw();
        },
      },
      T("Сбросить фильтр")
    )
  );
}

/* ---------- one occurrence ---------- */
function occRow(o: Occurrence, pick?: Set<string>) {
  const [sig, stName] = statusOf(o),
    acc = A[o.pay.acc];
  return el(
    "div",
    {
      class: "item tap pay-row st-" + o.status,
      onclick: (e: Event) => {
        // returning false from an onclick property would cancel the checkbox click
        if (!(e.target as HTMLElement).closest("input, label")) occSheet(o);
      },
    },
    pick && ["upcoming", "due", "overdue"].includes(o.status)
      ? el(
          "label",
          { class: "pay-tick" },
          el("input", {
            type: "checkbox",
            ariaLabel: T("Выбрать"),
            checked: pick.has(o.key),
            onchange: (e: Event) =>
              (e.target as HTMLInputElement).checked ? pick.add(o.key) : pick.delete(o.key),
          })
        )
      : null,
    el("span", { class: "pay-sig", title: T(stName), ariaLabel: T(stName) }, sig),
    el(
      "div",
      { class: "grow" },
      el(
        "div",
        { class: "row" },
        el("b", {}, TYPE[o.type][0] + " " + o.rule.name),
        el("b", { class: typeClass(o.type) }, signed(o))
      ),
      el(
        "small",
        {},
        ru(o.when) +
          " · " +
          T(stName) +
          " · " +
          (acc ? acc.name : "?") +
          (o.type === TRF && A[o.pay.to]
            ? " → " + A[o.pay.to].name
            : o.pay.cat && C[o.pay.cat]
              ? " · " + cname(o.pay.cat)
              : "") +
          (o.txMissing ? " · " + T("запись удалена") : "") +
          (o.when !== o.date ? " · " + T("перенесён с {date}", { date: ru(o.date) }) : "")
      )
    )
  );
}

export function occSheet(o: Occurrence) {
  const r = o.rule,
    open = ["upcoming", "due", "overdue"].includes(o.status) || o.txMissing,
    act = (name: string, f: () => string | void, cls = "sec") =>
      el(
        "button",
        {
          class: cls,
          onclick: () => {
            const why = f();
            if (why) return toast(T(why));
            save();
            syncReminders();
            closeSheet();
            late.draw();
          },
        },
        name
      );
  sheet(
    TYPE[o.type][0] + " " + r.name,
    el("span", { class: "plan-tag" }, statusOf(o)[0] + " " + T(statusOf(o)[1])),
    el(
      "table",
      { class: "kv" },
      ...(
        [
          [T("По расписанию"), ru(o.date)],
          ...(o.when !== o.date ? [[T("Перенесён на"), ru(o.when)]] : []),
          [T("Ожидаемая сумма"), signed(o)],
          [T("Счёт"), aname(o.pay.acc)],
          ...(o.type === TRF
            ? [
                [
                  T("На счёт"),
                  aname(o.pay.to) +
                    (o.pay.toAmount !== o.pay.amount
                      ? " · " + money(o.pay.toAmount, A[o.pay.to]?.cur)
                      : ""),
                ],
              ]
            : []),
          ...(o.pay.cat ? [[T("Категория"), cname(o.pay.cat)]] : []),
          ...(o.tx
            ? [[T("Запись"), ru(o.tx.date) + " · " + money(o.tx.amt, A[o.tx.acc]?.cur)]]
            : []),
        ] as [string, string][]
      ).map(([k, x]) => el("tr", {}, el("td", {}, k), el("td", {}, x)))
    ),
    ...(open
      ? lookAlikes(o)
          .slice(0, 3)
          .map((x, i) =>
            el("div", {}, i ? null : el("b", {}, T("Похожие операции")), pairLine(o, x, closeSheet))
          )
      : []),
    o.txMissing
      ? el(
          "p",
          { class: "out" },
          o.type === INC
            ? T("Доход отмечен полученным, но его запись удалена. Получите заново или пропустите.")
            : T("Платёж отмечен оплаченным, но его запись удалена. Оплатите заново или пропустите.")
        )
      : null,
    el(
      "small",
      { class: "plan-note" },
      o.type === INC
        ? T("Ожидаемый доход не меняет балансы, пока вы его не получите.")
        : T("Ожидаемый платёж не меняет балансы, пока вы его не оплатите.")
    ),
    el(
      "div",
      { class: "goal-actions" },
      open ? el("button", { class: "main", onclick: () => confirmForm(o) }, payWord(o)) : null,
      open ? act(T("Пропустить"), () => decide(o, "skipped")) : null,
      open ? act(T("Не будет"), () => decide(o, "cancelled")) : null,
      open && !o.rule.occ[o.date]?.status
        ? el("button", { class: "sec", onclick: () => changeForm(o) }, T("Изменить только этот"))
        : null,
      el(
        "button",
        {
          class: "sec",
          onclick: () => {
            closeSheet();
            ruleForm(r, o);
          },
        },
        T("Изменить правило")
      ),
      !open ? act(T("Вернуть в ожидание"), () => reopen(o)) : null,
      o.tx
        ? el(
            "button",
            {
              class: "sec",
              onclick: () => {
                closeSheet();
                late.openEntry(o.tx);
              },
            },
            T("Открыть запись")
          )
        : null,
      el(
        "button",
        {
          class: "sec",
          onclick: () => {
            closeSheet();
            ruleSheet(r);
          },
        },
        T("Правило")
      ),
      el("button", { class: "sec out", onclick: () => askDelete(r) }, T("Удалить правило"))
    )
  );
}

/** Deleting a rule: its records stay, the expected payments go. */
function askDelete(r: Rule) {
  confirmBox(
    T("Удалить правило «{name}»? Уже сделанные записи останутся.", { name: r.name }),
    () => {
      deleteRule(r);
      save();
      syncReminders();
      closeSheet();
      late.draw();
    }
  );
}

/** An expected payment next to a record that looks like it: link them or say no. */
function pairLine(o: Occurrence, x: Tx, done: () => void) {
  const go = (fn: () => string | void) => () => {
    const why = fn();
    if (why) return toast(T(why));
    save();
    syncReminders();
    done();
    late.draw();
  };
  return el(
    "div",
    { class: "pay-pair" },
    el(
      "div",
      { class: "row" },
      el(
        "div",
        { class: "grow" },
        el("b", {}, TYPE[o.type][0] + " " + o.rule.name),
        el("small", {}, T("ожидался") + " " + ru(o.when) + " · " + signed(o))
      )
    ),
    el(
      "div",
      { class: "row pay-pair-rec" },
      el(
        "div",
        { class: "grow" },
        el("span", {}, "≈ " + ru(x.date) + " · " + aname(x.acc)),
        el("small", {}, [x.cat ? cname(x.cat) : "", x.note || ""].filter(Boolean).join(" · "))
      ),
      el("b", {}, money(x.amt, A[x.acc]?.cur))
    ),
    el(
      "div",
      { class: "goal-actions" },
      el("button", { class: "main", onclick: go(() => link(o, x)) }, T("Связать")),
      el("button", { class: "sec", onclick: go(() => notThis(o, x)) }, T("Не то"))
    )
  );
}

/** Every suggested pair at once. */
function matchSheet() {
  const list = matchSuggestions();
  if (!list.length) return closeSheet();
  sheet(
    T("Сверка с операциями"),
    el(
      "small",
      { class: "plan-note" },
      T(
        "«Связать» отмечает платёж оплаченным этой записью — новая запись не создаётся. «Не то» больше не предлагает эту запись для этого платежа."
      )
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          let n = 0;
          for (const { o, x } of list) if (!link(o, x)) n++;
          save();
          syncReminders();
          closeSheet();
          toast(T("Связано: {n}", { n }));
          late.draw();
        },
      },
      T("Связать все ({n})", { n: list.length })
    ),
    ...list.map(({ o, x }) => pairLine(o, x, matchSheet))
  );
}

/** Paying: the record form's values, prefilled from the occurrence. */
function confirmForm(o: Occurrence) {
  const p = { ...o.pay, date: o.when > today ? today : o.when };
  let acc = p.acc,
    to = p.to,
    cat = p.cat;
  const amount = el("input", {
      inputMode: "decimal",
      value: String(p.amount / 100),
      ariaLabel: T("Сумма"),
      placeholder: T("Сумма"),
    }),
    toAmount = el("input", {
      inputMode: "decimal",
      value: String((p.toAmount ?? p.amount) / 100),
      ariaLabel: T("Сумма на счёт получателя"),
      placeholder: T("Сумма на счёт получателя"),
    }),
    date = el("input", { type: "date", value: p.date, ariaLabel: T("Дата") }),
    note = el("input", {
      value: p.note || "",
      placeholder: T("Комментарий"),
      ariaLabel: T("Комментарий"),
    }),
    error = el("p", { class: "out", hidden: true, role: "alert" }),
    linked = linkedSums({
      first: amount,
      second: toAmount,
      name: () => T("Зачислено"),
      curs: () => [A[acc]?.cur || "BYN", (o.type === TRF && A[to]?.cur) || A[acc]?.cur || "BYN"],
    });
  sheet(
    payWord(o) + " · " + o.rule.name,
    el("small", {}, T("Сумма")),
    amount,
    date,
    el("small", {}, T("Счёт")),
    accSelect(acc, a => ((acc = a), linked.refresh())),
    ...(o.type === TRF
      ? [el("small", {}, T("На счёт")), accSelect(to, a => ((to = a), linked.refresh())), linked]
      : [
          el("small", {}, T("Категория")),
          catSelect(cat, catsOf(o.type), T("Категория"), c => (cat = c)),
        ]),
    note,
    error,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const res = confirm(
            o,
            {
              amount: parseAmount(amount.value),
              toAmount: o.type === TRF ? linked.second() : undefined,
              date: date.value,
              acc,
              to: o.type === TRF ? to : undefined,
              cat: o.type === TRF ? undefined : cat,
              note: note.value,
            },
            persist
          );
          if (res.error) {
            error.textContent = T(res.error);
            error.hidden = false;
            return;
          }
          syncReminders();
          closeSheet();
          toast(T("Записано: ") + money(res.tx.amt, A[res.tx.acc].cur));
          late.draw();
        },
      },
      T("Записать платёж")
    )
  );
}

/** One date only: another amount, account or date. */
function changeForm(o: Occurrence) {
  let acc = o.pay.acc;
  const amount = el("input", {
      inputMode: "decimal",
      value: String(o.pay.amount / 100),
      ariaLabel: T("Сумма"),
      placeholder: T("Сумма"),
    }),
    date = el("input", { type: "date", value: o.when, ariaLabel: T("Дата") }),
    error = el("p", { class: "out", hidden: true, role: "alert" });
  sheet(
    T("Изменить только этот"),
    el(
      "small",
      { class: "plan-note" },
      T("Меняется только платёж {date}; правило и другие даты остаются.", { date: ru(o.date) })
    ),
    amount,
    date,
    accSelect(acc, a => (acc = a)),
    error,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const k = parseAmount(amount.value);
          const why = !(k > 0)
            ? N("Введите сумму больше нуля")
            : changeOne(o.rule, o.date, {
                amount: k,
                acc,
                date: date.value === o.date ? undefined : date.value,
              });
          if (why) {
            error.textContent = T(why);
            error.hidden = false;
            return;
          }
          save();
          syncReminders();
          closeSheet();
          late.draw();
        },
      },
      T("Сохранить")
    )
  );
}

/* ---------- rules ---------- */
export function ruleSheet(r: Rule) {
  const next = nextOf(r),
    run = (f: () => void) => () => {
      f();
      save();
      syncReminders();
      closeSheet();
      late.draw();
    };
  sheet(
    TYPE[r.type][0] + " " + r.name,
    el("p", {}, describe(r.repeat)),
    el(
      "table",
      { class: "kv" },
      ...(
        [
          [T("Сумма"), money(r.amount, A[r.acc]?.cur)],
          [T("Счёт"), aname(r.acc) + (r.type === TRF ? " → " + aname(r.to) : "")],
          ...(r.cat ? [[T("Категория"), cname(r.cat)]] : []),
          [T("Следующий"), next ? ru(next.when) : "—"],
          [
            T("Статус"),
            T(r.status === "active" ? "Активно" : r.status === "paused" ? "На паузе" : "В архиве"),
          ],
          [
            T("Напоминания"),
            r.remind.length
              ? r.remind.map(d => (d ? T("за {n} дн.", { n: d }) : T("в день платежа"))).join(", ")
              : T("нет"),
          ],
        ] as [string, string][]
      ).map(([k, x]) => el("tr", {}, el("td", {}, k), el("td", {}, x)))
    ),
    el(
      "div",
      { class: "goal-actions" },
      el("button", { class: "main", onclick: () => ruleForm(r) }, T("Изменить")),
      el(
        "button",
        {
          class: "sec",
          onclick: () => {
            S.payView = "agenda";
            filter().rule = r.id;
            closeSheet();
            late.draw();
          },
        },
        T("Платежи правила")
      ),
      r.status === "active"
        ? el("button", { class: "sec", onclick: run(() => pause(r)) }, T("Пауза"))
        : null,
      r.status === "paused"
        ? el("button", { class: "sec", onclick: run(() => resume(r)) }, T("Возобновить"))
        : null,
      r.status !== "archived"
        ? el("button", { class: "sec", onclick: run(() => stop(r)) }, T("Завершить"))
        : null,
      el(
        "button",
        { class: "sec", onclick: run(() => archive(r, r.status !== "archived")) },
        r.status === "archived" ? T("Из архива") : T("В архив")
      ),
      el(
        "button",
        {
          class: "sec out",
          onclick: () => askDelete(r),
        },
        T("Удалить")
      )
    )
  );
}

const FREQ: [string, string, Unit, number][] = [
  ["day", N("Каждый день"), "day", 1],
  ["week", N("Каждую неделю"), "week", 1],
  ["2week", N("Каждые две недели"), "week", 2],
  ["month", N("Каждый месяц"), "month", 1],
  ["2month", N("Каждые два месяца"), "month", 2],
  ["quarter", N("Каждый квартал"), "month", 3],
  ["half", N("Каждые полгода"), "month", 6],
  ["year", N("Каждый год"), "year", 1],
  ["custom", N("Свой интервал"), "month", 1],
];

/** Creating or changing a rule; with history, asks what the change applies to. */
export function ruleForm(r?: Rule, from?: Occurrence) {
  const base: Rule | undefined = r;
  let type = base?.type ?? EXP,
    acc = base?.acc ?? db.lastAcc ?? db.accounts[0]?.id,
    to = base?.to ?? "",
    cat = base?.cat ?? "",
    unit: Unit = base?.repeat.unit ?? "month",
    every = base?.repeat.every ?? 1,
    dayKind: DayRule["kind"] = base?.repeat.day?.kind ?? "date",
    remind = base?.remind ?? [];
  const preset = () =>
    FREQ.find(f => f[2] === unit && f[3] === every && f[0] !== "custom")?.[0] || "custom";
  let freq = base ? preset() : "month";
  const inp = (o: Record<string, unknown>) => el("input", o);
  const f = {
    name: inp({
      placeholder: T("Название"),
      value: base?.name || "",
      maxLength: 60,
      ariaLabel: T("Название"),
    }),
    amount: inp({
      placeholder: T("Сумма"),
      inputMode: "decimal",
      value: base ? String(base.amount / 100) : "",
      ariaLabel: T("Сумма"),
    }),
    toAmount: inp({
      placeholder: T("Сумма на счёт получателя"),
      inputMode: "decimal",
      value: base?.toAmount != null ? String(base.toAmount / 100) : "",
      ariaLabel: T("Сумма на счёт получателя"),
    }),
    note: inp({
      placeholder: T("Комментарий"),
      value: base?.note || "",
      ariaLabel: T("Комментарий"),
    }),
    every: inp({
      type: "number",
      min: 1,
      max: 1000,
      value: String(every),
      ariaLabel: T("Интервал"),
    }),
    start: inp({ type: "date", value: base?.repeat.start || today, ariaLabel: T("Начало") }),
    end: inp({ type: "date", value: base?.repeat.end || "", ariaLabel: T("Окончание") }),
    count: inp({
      type: "number",
      min: 1,
      placeholder: T("Число платежей (необязательно)"),
      value: base?.repeat.count ? String(base.repeat.count) : "",
      ariaLabel: T("Число платежей"),
    }),
    day: inp({
      type: "number",
      min: 1,
      max: 31,
      value: base?.repeat.day?.kind === "day" ? String(base.repeat.day.day) : "",
      placeholder: T("Число месяца"),
      ariaLabel: T("Число месяца"),
    }),
    remindDays: inp({
      type: "number",
      min: 0,
      max: 60,
      value: "",
      placeholder: T("Своё: за сколько дней"),
      ariaLabel: T("Своё: за сколько дней"),
    }),
  };
  let nth = base?.repeat.day?.kind === "weekday" ? base.repeat.day.nth : 1,
    wday =
      base?.repeat.day?.kind === "weekday"
        ? base.repeat.day.weekday
        : (base?.repeat.weekday ?? weekday(today));
  const summary = el("p", { class: "plan-note", ariaLive: "polite" }),
    error = el("p", { class: "out", hidden: true, role: "alert" }),
    body = el("div", {});
  const repeat = (): Repeat => {
    const start = f.start.value,
      rp: Repeat = { unit, every: freq === "custom" ? readNumber(f.every.value, 0) : every, start };
    if (unit === "week") rp.weekday = wday;
    if (unit === "month" || unit === "year")
      rp.day =
        dayKind === "day"
          ? { kind: "day", day: readNumber(f.day.value, 0) }
          : dayKind === "last"
            ? { kind: "last" }
            : dayKind === "weekday"
              ? { kind: "weekday", nth, weekday: wday }
              : { kind: "date" };
    if (f.end.value) rp.end = f.end.value;
    if (f.count.value.trim()) rp.count = readNumber(f.count.value, 0);
    return rp;
  };
  const input = (): RuleInput => ({
    name: f.name.value,
    type,
    amount: parseAmount(f.amount.value),
    acc,
    to: type === TRF ? to : undefined,
    toAmount:
      type === TRF && A[to] && A[acc] && A[to].cur !== A[acc].cur ? linked.second() : undefined,
    cat: type === TRF ? undefined : cat,
    note: f.note.value,
    repeat: repeat(),
    remind,
    tags: base?.tags,
    loan: base?.loan,
  });
  const showSummary = () => {
    const rp = repeat(),
      bad = checkRule({ ...input(), name: input().name || "-", amount: input().amount || 1 });
    summary.textContent = bad.some(b =>
      [N("Проверьте повторение"), N("Неверная дата"), N("Интервал от 1 до 1000")].includes(b)
    )
      ? ""
      : describe(rp);
  };
  const linked = linkedSums({
    first: f.amount,
    second: f.toAmount,
    name: () => T("Зачислено"),
    curs: () => {
      const cur = A[acc]?.cur || "BYN";
      return [cur, (type === TRF && A[to]?.cur) || cur];
    },
  });
  const render = () => {
    linked.refresh();
    const wds = WD.map((n, i) => [String(i), n]);
    const parts = [
      el(
        "div",
        { class: "seg" },
        ...[EXP, INC, TRF].map(t =>
          el(
            "button",
            {
              type: "button",
              class: type === t ? "on" : "",
              onclick: () => {
                if (type !== t) cat = "";
                type = t;
                render();
              },
            },
            TYPE[t][0] + " " + T(TYPE[t][1])
          )
        )
      ),
      f.name,
      f.amount,
      el("small", {}, type === TRF ? T("Со счёта") : T("Счёт")),
      accSelect(acc, a => ((acc = a), render())),
      ...(type === TRF
        ? [el("small", {}, T("На счёт")), accSelect(to, a => ((to = a), render())), linked]
        : [
            el("small", {}, T("Категория")),
            catSelect(cat, catsOf(type), T("Категория"), c => (cat = c)),
          ]),
      f.note,
      el("b", {}, T("Повторение")),
      select(
        freq,
        FREQ.map(([k, n]) => [k, T(n)]),
        x => {
          freq = x;
          const p = FREQ.find(q => q[0] === x);
          if (x !== "custom") [unit, every] = [p[2], p[3]];
          render();
        }
      ),
      freq === "custom"
        ? el(
            "div",
            { class: "pay-inline" },
            el("span", {}, T("Каждые")),
            f.every,
            select(
              unit,
              [
                ["day", T("дней")],
                ["week", T("недель")],
                ["month", T("месяцев")],
              ],
              x => ((unit = x as Unit), render())
            )
          )
        : null,
      unit === "week"
        ? el(
            "div",
            {},
            el("small", {}, T("День недели")),
            select(String(wday), wds, x => ((wday = +x), showSummary()))
          )
        : null,
      unit === "month" || unit === "year"
        ? el(
            "div",
            {},
            el("small", {}, T("День")),
            select(
              dayKind,
              [
                ["date", T("Как в дате начала")],
                ["day", T("Определённое число")],
                ["last", T("Последний день месяца")],
                ["weekday", T("День недели (например, первый понедельник)")],
              ],
              x => ((dayKind = x as DayRule["kind"]), render())
            ),
            dayKind === "day" ? f.day : null,
            dayKind === "weekday"
              ? el(
                  "div",
                  { class: "form-two" },
                  select(
                    String(nth),
                    [
                      ["1", T("первый")],
                      ["2", T("второй")],
                      ["3", T("третий")],
                      ["4", T("четвёртый")],
                      ["-1", T("последний")],
                    ],
                    x => ((nth = +x), showSummary())
                  ),
                  select(String(wday), wds, x => ((wday = +x), showSummary()))
                )
              : null
          )
        : null,
      el(
        "div",
        { class: "form-two" },
        el("label", {}, el("small", {}, T("Начало")), f.start),
        el("label", {}, el("small", {}, T("Окончание (необязательно)")), f.end)
      ),
      f.count,
      summary,
      el("b", {}, T("Напоминания")),
      el(
        "div",
        { class: "pay-chips" },
        ...[...new Set([0, 1, 3, 7, ...remind])]
          .sort((a, b) => a - b)
          .map(d =>
            el(
              "button",
              {
                type: "button",
                class: "chip" + (remind.includes(d) ? " on" : ""),
                ariaPressed: String(remind.includes(d)),
                onclick: () => {
                  remind = remind.includes(d) ? remind.filter(x => x !== d) : [...remind, d];
                  render();
                },
              },
              d === 0
                ? T("В день платежа")
                : d === 1
                  ? T("За 1 день")
                  : d === 3
                    ? T("За 3 дня")
                    : d === 7
                      ? T("За 7 дней")
                      : T("за {n} дн.", { n: d })
            )
          )
      ),
      el(
        "div",
        { class: "pay-add" },
        f.remindDays,
        el(
          "button",
          {
            type: "button",
            class: "sec",
            onclick: () => {
              const d = readNumber(f.remindDays.value, 0);
              if (Number.isInteger(d) && d >= 0 && d <= 60 && !remind.includes(d))
                remind = [...remind, d];
              f.remindDays.value = "";
              render();
            },
          },
          T("Добавить")
        )
      ),
      el(
        "small",
        { class: "plan-note" },
        window.PC
          ? T("На компьютере напоминания показываются, когда приложение открыто.")
          : T("Напоминание придёт уведомлением на телефон, если уведомления разрешены.")
      ),
    ];
    /* replaceChildren would turn the nulls of conditional parts into the text "null" */
    body.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
    showSummary();
  };
  for (const k of ["every", "start", "end", "count", "day"]) f[k].oninput = showSummary;
  render();
  const apply = (how: "new" | "all" | "future" | "one") => {
    const x = input(),
      problems = checkRule(x);
    if (problems.length) {
      error.textContent = problems.map(p => T(p)).join(". ");
      error.hidden = false;
      return;
    }
    if (how === "new") S.payRule = addRule(x).id;
    else if (how === "all") updateRule(base, x);
    else if (how === "future") splitRule(base, from ? from.date : today, x);
    else {
      const why = changeOne(base, from.date, {
        amount: x.amount,
        acc: x.acc,
        to: x.to,
        toAmount: x.toAmount,
        cat: x.cat,
        note: x.note,
      });
      if (why) return toast(T(why));
    }
    /* asks Android; the answer comes to onRemindersAnswer */
    if (x.remind.length) window.Store?.remindersAllowed?.(true);
    save();
    syncReminders();
    closeSheet();
    late.draw();
  };
  const history = base && Object.values(base.occ).some(d => d.status);
  sheet(
    base ? T("Изменить правило") : T("Новый регулярный платёж"),
    body,
    error,
    ...(!base
      ? [el("button", { class: "main", onclick: () => apply("new") }, T("Сохранить"))]
      : [
          from
            ? el("button", { class: "sec", onclick: () => apply("one") }, T("Только этот платёж"))
            : null,
          el(
            "button",
            { class: history || from ? "sec" : "main", onclick: () => apply("future") },
            from ? T("Этот и следующие") : T("Со сегодняшнего дня")
          ),
          el("button", { class: "main", onclick: () => apply("all") }, T("Всё правило")),
          el(
            "small",
            { class: "plan-note" },
            T(
              "Оплаченные платежи не меняются ни в каком случае: у них остаются свои суммы и записи."
            )
          ),
          el("button", { class: "sec out", onclick: () => askDelete(base) }, T("Удалить правило")),
        ])
  );
}

/* ---------- views ---------- */
function summaryCard() {
  const loans = loanDues(today, shiftDays(today, 30)),
    settled = settledByLoan(loans),
    planned = expectedDays(shiftDays(today, 30)),
    upTo = (d: string) => planned.filter(x => !x.late && x.date <= d).length,
    late_ = planned.filter(x => x.late).length,
    od = overdue().filter(o => passes(o)),
    in30 = occurrences(today, shiftDays(today, 30)).filter(
      o => passes(o) && !settled.has(o.key) && ["due", "upcoming"].includes(o.status)
    ),
    in7 = in30.filter(o => o.when <= shiftDays(today, 7)),
    now = in30.filter(o => o.when === today),
    t = expectedTotals(in30),
    cur = (m: Record<string, number>) =>
      Object.entries(m)
        .map(([c, k]) => money(k, c))
        .join(" + ") || "—",
    toByn = (m: Record<string, number>) =>
      Object.entries(m).reduce((s, [c, k]) => s + k * bynRate(c), 0),
    f = filter(),
    /* loan payments not made yet, unless an expense in the totals is that same payment */
    toLoans =
      f.types.includes(EXP) && !f.acc && !f.cat && !f.rule
        ? loans
            .filter(d => d.state !== "paid" && d.by?.type !== EXP)
            .reduce((s, d) => s + d.sum * bynRate(d.loan.cur), 0)
        : 0,
    net = toByn(t.income) - toByn(t.expense) - toLoans;
  const go = (status: string, range: number) => () => {
    S.payView = "agenda";
    S.payRange = range;
    filter().status = status;
    late.draw();
  };
  const tile = (n: number, name: string, f: () => void, cls = "") =>
    el(
      "button",
      { class: "pay-tile " + cls, onclick: f },
      el("b", {}, String(n)),
      el("small", {}, name)
    );
  return card(
    el(
      "div",
      { class: "pay-tiles" },
      tile(od.length + late_, T("Просрочено"), go("overdue", 30), od.length + late_ ? "out" : ""),
      tile(now.length + upTo(today), T("Сегодня"), go("due", 0)),
      tile(in7.length + upTo(shiftDays(today, 7)), T("7 дней"), go("", 7)),
      tile(in30.length + upTo(shiftDays(today, 30)), T("30 дней"), go("", 30))
    ),
    el(
      "table",
      { class: "kv" },
      ...(
        [
          [T("Ожидается доходов"), cur(t.income)],
          [T("Ожидается расходов"), cur(t.expense)],
          [T("Переводов"), cur(t.transfer)],
          [T("Итого по плану"), (net >= 0 ? "+" : "−") + money(Math.abs(net))],
          ...[false, true]
            .map(income => planned.filter(x => x.income === income))
            .filter(l => l.length)
            .map(l => [
              l[0].income
                ? T("Придёт по вкладам и долгам")
                : T("Внести по счетам, кредитам и долгам"),
              cur(l.reduce((m, x) => ({ ...m, [x.cur]: (m[x.cur] || 0) + x.sum }), {})),
            ]),
        ] as [string, string][]
      ).map(([k, x]) => el("tr", {}, el("td", {}, k), el("td", {}, x)))
    ),
    noRateNote(Object.keys({ ...t.income, ...t.expense })),
    el(
      "small",
      { class: "plan-note" },
      T(
        "На 30 дней вперёд. Это ожидания, а не деньги: балансы и статистика меняются, только когда платёж оплачен. Итог переведён в рубли по курсам приложения."
      )
    )
  );
}

/** A loan payment as a row. The records say which contract payments were made: a paid one is done, a
 *  short or missed one is overdue once its date has passed. */
function loanItem(d: LoanDue): DueItem {
  const l = d.loan,
    done = d.state === "paid";
  return {
    id: l.id,
    date: d.date,
    name: l.name,
    text: "−" + money(d.sum, l.cur),
    sum: d.sum,
    cur: l.cur,
    income: false,
    done,
    late: d.state === "missed" || (d.state === "short" && d.date < today),
    icon: done ? "✓" : "🏦",
    hint: done
      ? T("Внесён")
      : d.state === "short"
        ? T("Внесено частично, осталось")
        : d.state === "missed"
          ? T("Платежа нет в записях")
          : T("По графику кредита"),
    open: done
      ? () => ((S.tab = "loans"), (S.loan = l.id), late.draw())
      : () => payLoan({ id: l.id, date: d.date }),
  };
}

/** Payments by the schedules of loans, instalments, grace periods, deposits and debts in a period:
 *  shown in the calendar, but paid as records. A loan payment that a recurring payment stands for
 *  is shown as that one. */
export function plannedDays(from: string, to: string) {
  const out: DueItem[] = [
    ...late.dueItems(from, to),
    ...loanDues(from || "1900-01-01", to)
      .filter(d => !d.by)
      .map(loanItem),
  ];
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Still to be paid: overdue, or from today on. */
const expectedDays = (to: string) =>
  plannedDays("", to).filter(x => !x.done && (x.late || x.date >= today));

const plannedRow = (x: DueItem, when = false) =>
  el(
    "div",
    { class: "item pay-row tap" + (x.late ? " st-overdue" : ""), onclick: x.open },
    el("span", { class: "pay-sig" }, x.icon),
    el(
      "div",
      { class: "grow" },
      el(
        "div",
        { class: "row" },
        el("b", {}, x.name),
        el("b", { class: x.income ? "in" : "out" }, x.text)
      ),
      el(
        "small",
        {},
        (when ? ru(x.date) + " · " : "") +
          (x.late ? T("просрочен") + " · " : "") +
          x.hint +
          (when || x.done ? "" : " · " + T("нажмите, чтобы внести"))
      )
    )
  );

/** The window for paying an installment: dated today when it is still ahead. */
const payLoan = (x: { id: string; date: string }) =>
  late.loanPaySheet({ loan: x.id, due: x.date, date: x.date < today ? x.date : today });

function dayList(v: HTMLElement, d: string, list: Occurrence[]) {
  const mine = list.filter(o => o.when === d),
    planned = plannedDays(d, d);
  v.append(section(ru(d)));
  if (!mine.length && !planned.length) return v.append(card(el("small", {}, T("Платежей нет."))));
  v.append(card(...mine.map(o => occRow(o)), ...planned.map(x => plannedRow(x))));
}

function monthView(v: HTMLElement) {
  const m = S.payMonth || today.slice(0, 7),
    y = +m.slice(0, 4),
    mo = +m.slice(5, 7) - 1,
    first = m + "-01",
    last = m + "-" + String(daysIn(y, mo)).padStart(2, "0"),
    list = occurrences(first, last).filter(o => passes(o)),
    loanDates = new Set(plannedDays(first, last).map(x => x.date)),
    shift = (k: number) => () => {
      const t = new Date(Date.UTC(y, mo + k, 1));
      S.payMonth = t.toISOString().slice(0, 7);
      S.payDay = "";
      late.draw();
    };
  const grid = el("div", { class: "cal pay-cal" }, ...WD.map(w => el("div", { class: "h" }, w)));
  for (let i = 0; i < weekday(first); i++) grid.append(el("div", { class: "empty" }));
  for (let d = first; d <= last; d = shiftDays(d, 1)) {
    const here = list.filter(o => o.when === d),
      marks = [
        ...new Set(
          here.map(o =>
            o.status === "overdue" ? "!" : o.status === "completed" ? "✓" : TYPE[o.type][0]
          )
        ),
      ];
    grid.append(
      el(
        "div",
        {
          class:
            (S.payDay === d ? "sel " : "") +
            (d === today ? "now " : "") +
            (here.some(o => o.status === "overdue") ? "late" : ""),
          role: "button",
          ariaLabel: ru(d) + (here.length ? ", " + T("платежей: ") + here.length : ""),
          onclick: () => {
            S.payDay = d;
            late.draw();
          },
        },
        el("span", {}, String(+d.slice(8))),
        here.length || loanDates.has(d)
          ? el("small", { class: "pay-marks" }, marks.join("") + (loanDates.has(d) ? "🏦" : ""))
          : null
      )
    );
  }
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        el("button", { class: "link", ariaLabel: T("Назад"), onclick: shift(-1) }, "‹"),
        el("b", {}, MONTHS[mo] + " " + y),
        el("button", { class: "link", ariaLabel: T("Вперёд"), onclick: shift(1) }, "›")
      ),
      grid,
      el(
        "small",
        { class: "plan-note" },
        "↓ " +
          T("доход") +
          " · ↑ " +
          T("расход") +
          " · ⇄ " +
          T("перевод") +
          " · ✓ " +
          T("оплачен") +
          " · ! " +
          T("просрочен") +
          " · 🏦 " +
          T("кредит")
      )
    )
  );
  dayList(
    v,
    S.payDay && S.payDay >= first && S.payDay <= last
      ? S.payDay
      : today >= first && today <= last
        ? today
        : first,
    list
  );
}

function weekView(v: HTMLElement) {
  const anchor = S.payWeek || today,
    start = shiftDays(anchor, -weekday(anchor)),
    end = shiftDays(start, 6),
    list = occurrences(start, end).filter(o => passes(o)),
    loanList = plannedDays(start, end),
    shift = (k: number) => () => {
      S.payWeek = shiftDays(start, 7 * k);
      late.draw();
    };
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        el("button", { class: "link", ariaLabel: T("Назад"), onclick: shift(-1) }, "‹"),
        el("b", {}, ru(start) + " – " + ru(end)),
        el("button", { class: "link", ariaLabel: T("Вперёд"), onclick: shift(1) }, "›")
      )
    )
  );
  for (let d = start; d <= end; d = shiftDays(d, 1)) {
    const mine = list.filter(o => o.when === d),
      ls = loanList.filter(x => x.date === d);
    v.append(section(WD[weekday(d)] + " · " + ru(d) + (d === today ? " · " + T("сегодня") : "")));
    v.append(
      card(
        ...(mine.length || ls.length
          ? [...mine.map(o => occRow(o)), ...ls.map(x => plannedRow(x))]
          : [el("small", {}, T("Платежей нет."))])
      )
    );
  }
}

function agendaView(v: HTMLElement) {
  const range = S.payRange ?? 90,
    pick = new Set<string>(),
    list = [...overdue(), ...occurrences(today, shiftDays(today, range))].filter(o => passes(o));
  const keyed = new Map(list.map(o => [o.key, o]));
  const incomes = list.filter(o => o.type === INC).length,
    payAll = !incomes
      ? T("Оплатить отмеченные")
      : incomes === list.length
        ? T("Получить отмеченные")
        : T("Оплатить и получить отмеченные");
  const bulk = (how: "pay" | "skip") => () => {
    const chosen = [...pick].map(k => keyed.get(k)).filter(Boolean);
    if (!chosen.length) return toast(T("Отметьте платежи"));
    confirmBox(
      how === "pay"
        ? chosen.every(o => o.type === INC)
          ? T("Получить отмеченные ({n}) по ожидаемым суммам и датам?", { n: chosen.length })
          : T("Оплатить отмеченные ({n}) по ожидаемым суммам и датам?", { n: chosen.length })
        : T("Пропустить отмеченные ({n})?", { n: chosen.length }),
      () => {
        let done = 0,
          failed = "";
        for (const o of chosen) {
          if (how === "pay") {
            const p = o.pay,
              res = confirm(o, { ...p, date: o.when > today ? today : o.when }, persist);
            if (res.error) failed = failed || o.rule.name + ": " + T(res.error);
            else done++;
          } else if (!decide(o, "skipped")) done++;
        }
        if (how === "skip") save();
        syncReminders();
        if (failed) notify(failed);
        toast(T("Готово: {n}", { n: done }));
        late.draw();
      }
    );
  };
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        el("b", {}, T("Просроченные и следующие {n} дней", { n: range })),
        select(
          String(range),
          [
            ["0", T("сегодня")],
            ["7", "7"],
            ["30", "30"],
            ["90", "90"],
            ["365", "365"],
          ],
          x => ((S.payRange = +x), late.draw())
        )
      ),
      el(
        "div",
        { class: "goal-actions" },
        el("button", { class: "sec", onclick: bulk("pay") }, payAll),
        el("button", { class: "sec", onclick: bulk("skip") }, T("Пропустить отмеченные"))
      )
    )
  );
  const planned = expectedDays(shiftDays(today, range));
  if (planned.length)
    v.append(
      card(
        el("h2", {}, T("По счетам, кредитам и долгам")),
        ...planned.slice(0, S.payPlanned ? undefined : 10).map(x => plannedRow(x, true)),
        planned.length > 10 && !S.payPlanned
          ? el(
              "button",
              {
                class: "link",
                onclick: () => {
                  S.payPlanned = true;
                  late.draw();
                },
              },
              T("Показать все") + " · " + planned.length
            )
          : null
      )
    );
  if (!list.length)
    return planned.length ? undefined : v.append(card(el("small", {}, T("Платежей нет."))));
  let day = "";
  const rows: HTMLElement[] = [];
  for (const o of list) {
    if (o.when !== day) {
      day = o.when;
      rows.push(
        el(
          "div",
          { class: "pay-day" },
          ru(day) +
            (day === today ? " · " + T("сегодня") : day < today ? " · " + T("просрочен") : "")
        )
      );
    }
    rows.push(occRow(o, pick));
  }
  v.append(card(...rows));
}

function rulesView(v: HTMLElement) {
  const sort = S.paySort || "next",
    show = S.payShow || "live",
    list = rules()
      .filter(r => (show === "live" ? r.status !== "archived" : r.status === "archived"))
      .map(r => [r, nextOf(r)] as const)
      .sort(([a, na], [b, nb]) =>
        sort === "name"
          ? a.name.localeCompare(b.name)
          : sort === "amount"
            ? b.amount * bynRate(A[b.acc]?.cur) - a.amount * bynRate(A[a.acc]?.cur)
            : (na?.when || "9999").localeCompare(nb?.when || "9999")
      );
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        select(
          sort,
          [
            ["next", T("По дате")],
            ["name", T("По названию")],
            ["amount", T("По сумме")],
          ],
          x => ((S.paySort = x), late.draw())
        ),
        select(
          show,
          [
            ["live", T("Действующие")],
            ["archived", T("Архив")],
          ],
          x => ((S.payShow = x), late.draw())
        )
      ),
      el("button", { class: "main", onclick: () => ruleForm() }, T("＋ Регулярный платёж"))
    )
  );
  if (!list.length)
    return v.append(
      card(
        el(
          "p",
          {},
          T(
            "Зарплата, аренда, интернет, коммуналка, страховка: добавьте их один раз, и календарь будет показывать, что и когда ожидается."
          )
        )
      )
    );
  v.append(
    card(
      ...list.map(([r, n]) =>
        el(
          "div",
          {
            class: "item tap pay-row",
            onclick: (e: Event) => {
              if (!(e.target as HTMLElement).closest("button")) ruleSheet(r);
            },
          },
          el("span", { class: "pay-sig" }, TYPE[r.type][0]),
          el(
            "div",
            { class: "grow" },
            el(
              "div",
              { class: "row" },
              el("b", {}, r.name),
              el("b", { class: typeClass(r.type) }, money(r.amount, A[r.acc]?.cur))
            ),
            el("small", {}, describe(r.repeat)),
            el(
              "small",
              {},
              (n ? T("Следующий") + ": " + ru(n.when) : T("Платежей больше нет")) +
                " · " +
                aname(r.acc) +
                (r.status !== "active"
                  ? " · " + T(r.status === "paused" ? "На паузе" : "В архиве")
                  : "")
            )
          ),
          el(
            "button",
            {
              type: "button",
              class: "line-x",
              ariaLabel: T("Удалить правило") + ": " + r.name,
              onclick: () => askDelete(r),
            },
            "✕"
          )
        )
      )
    )
  );
}

let forecastChart: { destroy(): void } | null = null;
/** A table wider than its card (long sums, a narrow phone) puts the values of a row under each other. */
function fitTable(table: HTMLElement) {
  const fit = () => {
    const box = table.parentElement;
    if (!box) return;
    const room =
      box.getBoundingClientRect().right - parseFloat(getComputedStyle(box).paddingRight || "0");
    if (table.getBoundingClientRect().right > room + 1) table.classList.add("stacked");
  };
  /* the size of the text may arrive after the first drawing */
  if (window.ResizeObserver) new ResizeObserver(fit).observe(table);
  else setTimeout(fit);
  return table;
}
function forecastView(v: HTMLElement) {
  const days = S.payDays || 30,
    to = S.payTo && S.payDays === -1 ? S.payTo : shiftDays(today, days === -1 ? 30 : days),
    fc = forecast(to),
    accs = db.accounts.filter(a => !a.gone && !a.excluded),
    totalByn = fc.days.map((_, i) =>
      accs.reduce((s, a) => s + worthOf(a, fc.balance[a.id]?.[i]) * bynRate(a.cur), 0)
    );
  const custom = el("input", {
    type: "date",
    value: to,
    min: shiftDays(today, 1),
    ariaLabel: T("До даты"),
  });
  custom.onchange = () => {
    S.payDays = -1;
    S.payTo = custom.value;
    late.draw();
  };
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        el("h2", {}, T("Прогноз остатков")),
        el("span", { class: "plan-tag" }, T("Оценка"))
      ),
      el(
        "div",
        { class: "seg" },
        ...[7, 30, 90].map(n =>
          el(
            "button",
            { class: days === n ? "on" : "", onclick: () => ((S.payDays = n), late.draw()) },
            T("{n} дней", { n })
          )
        ),
        el(
          "button",
          {
            class: days === -1 ? "on" : "",
            onclick: () => ((S.payDays = -1), (S.payTo = to), late.draw()),
          },
          T("До даты")
        )
      ),
      days === -1 ? custom : null,
      noRateNote(accs.map(a => a.cur)),
      (() => {
        const c = el("canvas"),
          box = el("div", { class: "box", style: "height:220px" }, c);
        setTimeout(() => {
          if (!c.isConnected || !window.Chart) return;
          forecastChart?.destroy();
          forecastChart = new Chart(c, {
            type: "line",
            data: {
              labels: fc.days.map(d => d.slice(5).split("-").reverse().join(".")),
              datasets: [
                {
                  label: T("Все счета, Br"),
                  data: totalByn.map(x => x / 100),
                  borderColor: "#6c63d9",
                  pointRadius: 0,
                  tension: 0.1,
                },
              ],
            },
            options: {
              maintainAspectRatio: false,
              animation: false,
              plugins: { legend: { display: false } },
            },
          });
        });
        return box;
      })(),
      fitTable(
        el(
          "table",
          { class: "plan-table pay-fc" },
          el(
            "tr",
            {},
            el("th", {}, T("Счёт")),
            el("th", {}, T("Сейчас")),
            el("th", {}, ru(to)),
            el("th", {}, T("Минимум"))
          ),
          ...accs.map(a => {
            const l = (fc.balance[a.id] || [0]).map(v => shownBalance(a, v)),
              now = shownBalance(a, fc.now[a.id]),
              min = Math.min(...l),
              at = fc.days[l.indexOf(min)];
            /* the heading of its column, for the narrow form of the table */
            const cell = (heading: string, cls: string, ...inside: any[]) => {
              const td = el("td", { class: cls }, el("span", {}, ...inside));
              td.dataset.head = heading;
              return td;
            };
            return el(
              "tr",
              { class: fc.negative[a.id] ? "warn" : "" },
              el("td", {}, (fc.negative[a.id] ? "⚠ " : "") + a.name),
              cell(T("Сейчас"), "", money(now, a.cur)),
              cell(ru(to), "", money(l[l.length - 1], a.cur)),
              cell(
                T("Минимум"),
                min < 0 ? "out" : "",
                money(min, a.cur),
                el("br"),
                el("small", {}, ru(at))
              )
            );
          })
        )
      ),
      pendingNote(accs) ? el("p", { class: "plan-note" }, pendingNote(accs)) : null,
      ...Object.entries(fc.negative).map(([a, d]) =>
        el(
          "p",
          { class: "out" },
          "⚠ " + T("{acc}: может уйти в минус {date}", { acc: aname(a), date: ru(d) })
        )
      ),
      el(
        "small",
        { class: "plan-note" },
        T(
          "Оценка: сегодняшние остатки плюс записи на будущие даты и ожидаемые регулярные платежи (просроченные — сегодня). Переводы двигают деньги между счетами и не меняют общую сумму. Общий график — в рублях по курсам приложения. Ничего не записывается."
        ) +
          " " +
          T(
            "Рассрочки, льготный период и свои долги входят, если известно, с какого счёта вы платите. Платежи по кредитам берутся со счёта прошлого платежа."
          )
      )
    )
  );
}

/** The payments tab. */
export function paymentsScreen(v: HTMLElement) {
  forecastChart?.destroy();
  forecastChart = null;
  const view = S.payView || "month",
    f = filter(),
    filtered = f.types.length < 3 || f.acc || f.cat || f.rule || f.status || !f.done;
  v.append(
    el(
      "div",
      { class: "seg" },
      ...[
        ["month", T("Месяц")],
        ["week", T("Неделя")],
        ["agenda", T("Список")],
        ["rules", T("Правила")],
        ["forecast", T("Прогноз")],
      ].map(([k, n]) =>
        el(
          "button",
          { class: view === k ? "on" : "", onclick: () => ((S.payView = k), late.draw()) },
          n
        )
      )
    )
  );
  const found = view !== "forecast" ? matchSuggestions() : [];
  if (found.length)
    v.append(
      card(
        el(
          "div",
          { class: "row" },
          el(
            "div",
            { class: "grow" },
            el("b", {}, T("Похоже, уже оплачено: {n}", { n: found.length })),
            el(
              "small",
              { class: "plan-note" },
              T("Есть записи, похожие на ожидаемые платежи. Проверьте и свяжите их.")
            )
          ),
          el("button", { class: "sec pay-check", onclick: () => matchSheet() }, T("Проверить"))
        )
      )
    );
  if (view !== "rules" && view !== "forecast") {
    v.append(summaryCard());
    v.append(
      el(
        "div",
        { class: "row pay-bar" },
        el(
          "button",
          { class: "sec", onclick: filterSheet },
          "⚲ " + T("Фильтр") + (filtered ? " •" : "")
        ),
        el("button", { class: "sec", onclick: () => ruleForm() }, T("＋ Регулярный платёж"))
      )
    );
  }
  if (!rules().length && view !== "rules" && !late.dueItems("", shiftDays(today, 366)).length)
    v.append(
      card(
        el(
          "p",
          {},
          T(
            "Регулярных платежей пока нет. Добавьте зарплату, аренду или подписку — и здесь появится календарь."
          )
        )
      )
    );
  if (view === "month") monthView(v);
  else if (view === "week") weekView(v);
  else if (view === "agenda") agendaView(v);
  else if (view === "rules") rulesView(v);
  else forecastView(v);
}

/** Home block: overdue and the next payments. */
export function upcomingBlock() {
  const planned = late.dueItems("", shiftDays(today, 30)).slice(0, 5);
  if (!rules().length && !planned.length) return null;
  const od = overdue(),
    next = occurrences(today, shiftDays(today, 30))
      .filter(o => o.status === "due" || o.status === "upcoming")
      .slice(0, 5);
  const open = () => {
    S.tab = "payments";
    S.payView = "agenda";
    late.draw();
  };
  return card(
    el(
      "div",
      { class: "row" },
      el("h2", {}, T("Ближайшие платежи")),
      el("button", { class: "link", onclick: open }, T("Все"))
    ),
    od.length
      ? el(
          "button",
          { class: "sec out", onclick: open },
          "! " + T("Просрочено: {n}", { n: od.length })
        )
      : null,
    ...(next.length
      ? next.map(o => occRow(o))
      : planned.length
        ? []
        : [el("small", {}, T("В ближайшие 30 дней платежей нет."))]),
    ...planned.map(x => plannedRow(x, true)),
    el(
      "small",
      { class: "plan-note" },
      T("Ожидаемые платежи не входят в балансы, пока не оплачены.")
    )
  );
}

/** On the computer, which has no notifications: what is due today or late, once per opening. */
export function computerReminder() {
  const due = [...overdue(), ...occurrences(today, today).filter(o => o.status === "due")].filter(
    o => o.rule.remind.length
  );
  const n =
    due.length +
    late.dueItems("", today).length +
    loanDues(today, today).filter(d => !d.by && d.state !== "paid" && d.loan.remind !== -1).length;
  if (n) notify(T("Платежи на сегодня и просроченные: {n}. Откройте «Платежи».", { n }));
}
provide({
  get computerReminder() {
    return computerReminder;
  },
});
