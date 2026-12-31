import { late, provide } from "../late";
import { N, T } from "../i18n";
import { $, ADJ, EXP, INC, TRF, ru, uid, readNumber } from "../core/util";
import {
  A,
  aname,
  balances,
  canHaveLimit,
  credit,
  db,
  bynRate,
  canExchange,
  full,
  gainThen,
  index,
  money,
  today,
  typeOf,
} from "../core/model";
import { shiftDays } from "../core/recurcalc";
import { currencySelect, currencySheet, sym } from "../core/currency";
import { exchange } from "../core/goals";
import { catsOf } from "../core/categories";
import { NO_RATE, makeRecord } from "../core/record";
import {
  type Deposit,
  type Grace,
  type Holding,
  type Instalment,
  addMonths,
  buyMore,
  dueOf,
  gainOf,
  instalmentFits,
  investedIn,
  monthly,
  plannedSum,
  sellPart,
  statements,
  valueOf,
} from "../core/accountcalc.ts";
import {
  type Due,
  type Owe,
  depositOf,
  depositPayouts,
  dues,
  graceNeeds,
  holdings,
  instalmentState,
  instalments,
  noteGain,
  moveOwe,
  oweAccount,
  usualOweAccount,
  oweBack,
  oweLeft,
  owes,
  paidBefore,
  payoutsMissed,
  payoutOn,
  writeRecord,
} from "../core/accountplans";
import { save } from "../data/storage";
import { linkedSums, rateNeed } from "../ui/rate-line";
import {
  card,
  closePop,
  closeSheet,
  confirmBox,
  dateField,
  el,
  notify,
  popup,
  select,
  sheet,
  toast,
} from "../ui/dom";
import { accSelect, askDelete, catSelect } from "../ui/widgets";
import { typedAmount } from "./entry";
import { typeInfo } from "./accounts-edit";

provide({
  get accountPlan() {
    return accountPlan;
  },
  get hasPlan() {
    return hasPlan;
  },
  get accountNotes() {
    return accountNotes;
  },
  get dueItems() {
    return dueItems;
  },
  get owesCard() {
    return owesCard;
  },
});

/*
 * The windows of what an account is for: instalment purchases and the grace period, a deposit,
 * investments, debts between people. Data and sums: core/accountplans.ts, core/accountcalc.ts.
 */

/* ---------- small parts ---------- */

const field = (name: string, input: HTMLElement) =>
  el("label", { class: "field" }, el("small", {}, name), input);
/* a list or a date opens a window of its own: a label around it would open it twice */
const pickField = (name: string, input: HTMLElement) =>
  el("div", { class: "field" }, el("small", {}, name), input);
const typing = (value: string, more: Record<string, any> = {}) =>
  el("input", { value, autocomplete: "off", ...more });
const amount = (cents: number | undefined, name: string) =>
  typing(cents ? String(cents / 100).replace(".", ",") : "", {
    inputMode: "decimal",
    ariaLabel: name,
  });
const pairs = (rows: (readonly [string, string])[]) =>
  el(
    "table",
    { class: "kv" },
    ...rows.map(([k, x]) => el("tr", {}, el("td", {}, k), el("td", {}, x)))
  );
const button = (cls: string, name: string, onclick: () => void) =>
  el("button", { type: "button", class: cls, onclick }, name);
const actions = (...l: (HTMLElement | null)[]) => el("div", { class: "goal-actions" }, ...l);
const bar = (part: number) => {
  const i = el("i", {});
  i.style.width = Math.max(0, Math.min(100, part * 100)) + "%";
  return el("div", { class: "progress" }, i);
};
/** A number with any fraction: quantities, prices, rates. */
export const typedNumber = (s: string): number => {
  const v = readNumber(s);
  return v > 0 ? v : NaN;
};
const plain = (v: number) => String(v).replace(".", ",");
const signed = (k: number, cur: string) => (k > 0 ? "+" : "") + money(k, cur);
const percent = (part: number, whole: number) =>
  whole > 0
    ? " (" + (part > 0 ? "+" : "") + plain(Math.round((part / whole) * 1000) / 10) + " %)"
    : "";
const WRONG_SUM = N("Введите сумму, например 12,50");

const remindSelect = (value: number | undefined) =>
  select(value === undefined ? "" : String(value), [
    ["", T("Не напоминать")],
    ["0", T("В тот же день")],
    ["1", T("За день")],
    ["3", T("За 3 дня")],
    ["7", T("За неделю")],
  ]);
const reminded = (s: { value: string }) => (s.value === "" ? undefined : readNumber(s.value, 0));
/** Everything that a change here can touch. */
function stored(remind?: number) {
  index();
  save();
  /* asks Android; the answer comes to onRemindersAnswer */
  if (remind !== undefined) window.Store?.remindersAllowed?.(true);
  late.syncReminders();
  late.draw();
}

/* ---------- one window for every payment ---------- */

interface PayWindow {
  title: string;
  /** what is asked for, minor units of `cur` */
  sum: number;
  cur: string;
  /** the sum is what it is */
  fixed?: boolean;
  acc?: string;
  accName: string;
  /** accounts that cannot be chosen */
  not?: string[];
  /** interest and other income: a category is needed */
  income?: boolean;
  cat?: string;
  note: string;
  /** the other account of the transfer, when it is not known yet */
  debt?: string;
  /** what will be left after this sum */
  after?: (sum: number) => string;
  back: () => void;
  /** writes it down; returns what is wrong, or "" */
  pay: (p: {
    sum: number;
    /** the same in the currency of `acc` */
    own: number;
    date: string;
    acc: string;
    cat: string;
    debt: string;
  }) => string;
}
function payWindow(o: PayWindow) {
  const sum = amount(o.sum, T("Сумма")),
    date = dateField(today),
    rest = el("b", { class: "pay-rest", role: "status" }),
    note = el("p", { class: "plan-note", role: "status" });
  if (o.fixed) sum.readOnly = true;
  let from = o.acc && A[o.acc] && !A[o.acc].gone ? o.acc : "",
    cat = o.cat || "",
    debt = o.debt || "";
  const other =
    o.debt === undefined
      ? null
      : pickField(
          T("Счёт долга"),
          accSelect(debt, (v: string) => (debt = v), {
            add: set => newDebtAccount(o.cur, set),
          })
        );
  const tell = () => {
    if (other) other.hidden = !from;
    note.textContent = !from ? T("Без записи: платёж отметится, балансы не изменятся.") : o.note;
    rest.textContent = o.after ? o.after(typedAmount(sum.value)) : "";
  };
  const linked = linkedSums({
    first: sum,
    second: amount(undefined, T("Сумма по счёту")),
    name: () => (o.accName === T("На счёт") ? T("Зачислено") : T("Списано со счёта")),
    curs: () => [o.cur, from ? A[from].cur : o.cur],
    fixRate: !o.fixed,
    changed: () => tell(),
  });
  const acc = accSelect(
    from,
    (v: string) => {
      from = v;
      linked.refresh();
      tell();
    },
    { all: true, empty: T("Без записи") }
  );
  tell();
  sheet(
    o.title,
    field(T("Сумма") + ", " + sym(o.cur), sum),
    rest,
    pickField(o.accName, acc),
    linked,
    other,
    o.income
      ? pickField(
          T("Категория"),
          catSelect(cat, catsOf(INC), T("Выберите категорию"), (v: string) => (cat = v))
        )
      : null,
    pickField(T("Дата"), date),
    note,
    button("main", T("Записать"), () => {
      const k = o.fixed ? o.sum : typedAmount(sum.value);
      if (!k) return toast(T(WRONG_SUM));
      if (from && (o.not || []).includes(from)) return toast(T("Выберите два разных счёта"));
      if (from && o.income && !cat) return toast(T("Выберите категорию"));
      if (from && other && !debt) return toast(T("Выберите счёт долга"));
      if (from && from === debt) return toast(T("Выберите два разных счёта"));
      const own = linked.second() ?? k;
      if (!own) return toast(T(WRONG_SUM));
      const why = o.pay({ sum: k, own, date: date.value || today, acc: from, cat, debt });
      if (why) return toast(why);
      stored();
      o.back();
    }),
    button("sec", T("Назад"), o.back)
  );
}
/** A transfer of a sum named in some currency, the two sides by the app's rates. */
const transfer = (
  from: string,
  to: string,
  sum: number,
  cur: string,
  date: string,
  note: string,
  /** what is known of one of the accounts: its sum in its own currency */
  known: { acc: string; own: number }
) => {
  if (!canExchange(cur, A[from].cur) || !canExchange(cur, A[to].cur)) return { error: T(NO_RATE) };
  const side = (id: string) =>
    A[id].cur === A[known.acc].cur ? known.own : exchange(sum, cur, A[id].cur);
  return writeRecord({ type: TRF, date, acc: from, to, amt: side(from), toAmt: side(to), note });
};

/* ---------- instalments and the grace period ---------- */

/* payments without a record keep the money they were made with, whatever the plan becomes */
function noted(p: Instalment): Record<string, number> {
  const sums = { ...p.sums };
  for (const [k, mark] of Object.entries(p.paid || {}))
    if (mark === "") sums[k] ??= plannedSum(p, +k);
  return sums;
}

function payPart(a: Account, p: Instalment, k: number, back: () => void) {
  const r = instalmentState(p).rows.find(x => x.k === k)!;
  payWindow({
    title: p.name + " · " + k + "/" + instalmentState(p).rows.length,
    sum: r.sum,
    cur: a.cur,
    fixed: true,
    acc: a.payFrom,
    accName: T("Со счёта"),
    not: [a.id],
    note: T("Запишется перевод на счёт «{name}».", { name: a.name }),
    back,
    pay: x => {
      if (x.acc) {
        const w = transfer(x.acc, a.id, x.sum, a.cur, x.date, p.name, x);
        if (w.error) return w.error;
        p.paid[k] = w.id!;
        a.payFrom = x.acc;
      } else {
        p.paid[k] = "";
        (p.sums ??= {})[k] = x.sum;
      }
      return "";
    },
  });
}
function partSheet(a: Account, p: Instalment) {
  const st = instalmentState(p),
    again = () => partSheet(a, p);
  sheet(
    p.name,
    pairs([
      [T("Сумма покупки"), money(p.sum, a.cur)],
      [T("Платёж в месяц"), money(st.next?.sum ?? monthly(p), a.cur)],
      [T("Оплачено платежей"), st.paidCount + " / " + st.rows.length],
      [T("Осталось выплатить"), money(st.left, a.cur)],
    ]),
    st.next
      ? button("main", T("Внести платёж") + " · " + money(st.next.sum, a.cur), () =>
          payPart(a, p, st.next!.k, again)
        )
      : null,
    el(
      "div",
      { class: "part-rows" },
      ...st.rows.map(r =>
        el(
          "div",
          { class: "row item" },
          el(
            "div",
            { class: "grow" },
            r.k + ". " + ru(r.date),
            el(
              "small",
              { class: !r.paid && r.date < today ? "out" : "" },
              r.paid ? "✓ " + T("Оплачен") : r.date < today ? "! " + T("Просрочен") : T("Ожидается")
            )
          ),
          el("span", { class: "sum" }, money(r.sum, a.cur)),
          r.paid && !(r.k in p.paid)
            ? null
            : r.paid
              ? button("link", T("Отменить оплату"), () => {
                  const x = db.tx.find(t => t.id === p.paid[r.k]),
                    undo = () => {
                      const mark = p.paid[r.k],
                        sum = p.sums?.[r.k];
                      delete p.paid[r.k];
                      delete p.sums?.[r.k];
                      stored();
                      again();
                      return () => {
                        p.paid[r.k] = mark;
                        if (sum !== undefined) (p.sums ||= {})[r.k] = sum;
                        stored();
                        if (!$("shade").hidden) again();
                      };
                    };
                  x ? askDelete(x, undo) : undo();
                })
              : button("link", T("Внести"), () => payPart(a, p, r.k, again))
        )
      )
    ),
    actions(
      button("sec", T("Изменить"), () => partForm(a, p)),
      button("sec out", T("Удалить"), () =>
        confirmBox(
          T("Удалить рассрочку «{name}»? Записи о платежах останутся.", { name: p.name }),
          () => {
            a.parts = instalments(a).filter(x => x !== p);
            stored();
            accountPlan(a);
          }
        )
      )
    ),
    button("sec", T("Назад"), () => accountPlan(a))
  );
}
export function partForm(a: Account, p?: Instalment) {
  const name = typing(p?.name || "", { maxLength: 60, placeholder: T("Например, холодильник") }),
    sum = amount(p?.sum, T("Сумма покупки")),
    months = typing(p ? String(p.months) : "", {
      inputMode: "numeric",
      placeholder: "12",
      ariaLabel: T("Платежей всего"),
    }),
    pay = amount(p?.pay, T("Платёж в месяц")),
    before = typing("", { inputMode: "numeric", placeholder: "0", ariaLabel: T("Уже оплачено") }),
    remind = remindSelect(p ? p.remind : 1),
    result = el("p", { class: "plan-note", role: "status" });
  let touched = false,
    tx = "";
  const date = dateField(p?.date || today, (v: string) => {
      if (!p) setFirst(addMonths(v || today, 1));
    }),
    first = dateField(p?.first || addMonths(today, 1), () => tell()),
    setFirst = (v: string) => {
      first.value = v;
      first.firstChild!.textContent = ru(v);
      tell();
    };
  const read = () => ({
    sum: typedAmount(sum.value),
    months: /^\d{1,3}$/.test(months.value.trim()) ? +months.value : 0,
    pay: pay.value.trim() ? typedAmount(pay.value) || -1 : undefined,
    first: first.value || addMonths(date.value || today, 1),
  });
  const tell = () => {
    const x = read(),
      ok = instalmentFits(x.sum, x.months, x.pay);
    pay.placeholder = x.sum && x.months ? plain(Math.floor(x.sum / x.months) / 100) : "";
    if (!touched) before.value = ok && !p ? String(paidBefore(x) || "") : "";
    const last = ok ? addMonths(x.first, x.months - 1) : "";
    /* a plan with payments made: what is left is divided over the others */
    const st = ok && p ? instalmentState({ ...p, ...x, sums: noted(p) }) : null;
    result.textContent = ok
      ? T("{sum} в месяц, последний платёж {date}", {
          sum: money(st?.next?.sum ?? monthly(x), a.cur),
          date: ru(st ? st.rows.at(-1)!.date : last),
        })
      : x.sum && x.months
        ? T("Платёж не сходится с суммой и сроком")
        : T("Введите сумму и число платежей");
  };
  sum.oninput = months.oninput = pay.oninput = tell;
  before.oninput = () => (touched = true);
  /* the purchase is often recorded already */
  const used = new Set(instalments(a).map((x: any) => x.tx)),
    bought = db.tx
      .filter(x => x.type === EXP && x.acc === a.id && !used.has(x.id))
      .slice(-15)
      .reverse();
  tell();
  sheet(
    p ? T("Изменить рассрочку") : T("Покупка в рассрочку"),
    !p && bought.length
      ? pickField(
          T("Взять из записей"),
          select(
            "",
            [
              ["", T("Ввести самому")],
              ...bought.map(
                x =>
                  [
                    x.id,
                    ru(x.date) + " · " + (x.note || full(x.cat)) + " · " + money(x.amt, a.cur),
                  ] as [string, string]
              ),
            ],
            (id: string) => {
              const x = db.tx.find(t => t.id === id);
              tx = id;
              if (!x) return;
              name.value = x.note || full(x.cat);
              sum.value = plain(x.amt / 100);
              date.value = x.date;
              date.firstChild!.textContent = ru(x.date);
              setFirst(addMonths(x.date, 1));
            }
          )
        )
      : null,
    field(T("Что куплено"), name),
    field(T("Сумма покупки") + ", " + sym(a.cur), sum),
    field(T("Платежей всего"), months),
    field(T("Платёж в месяц, если банк назвал свой"), pay),
    pickField(T("Дата покупки"), date),
    pickField(T("Первый платёж"), first),
    p ? null : field(T("Уже оплачено платежей"), before),
    pickField(T("Напомнить"), remind),
    result,
    button("main", T("Сохранить"), () => {
      const x = read(),
        done = before.value.trim() ? readNumber(before.value, 0) : 0;
      if (!name.value.trim()) return toast(T("Введите название"));
      if (!instalmentFits(x.sum, x.months, x.pay))
        return toast(
          T(
            x.sum && x.months
              ? N("Платёж не сходится с суммой и сроком")
              : N("Введите сумму и число платежей")
          )
        );
      if (!Number.isInteger(done) || done < 0 || done > x.months)
        return toast(T("Оплаченных платежей не может быть больше, чем всего"));
      const made: any = {
        id: p?.id || uid(),
        name: name.value.trim(),
        sum: x.sum,
        months: x.months,
        date: date.value || today,
        first: x.first,
        paid: p?.paid || {},
      };
      if (x.pay) made.pay = x.pay;
      const r = reminded(remind);
      if (r !== undefined) made.remind = r;
      if (tx || (p as any)?.tx) made.tx = tx || (p as any).tx;
      if (p) made.sums = noted(p);
      for (let k = 1; k <= done; k++) {
        made.paid[k] = "";
        (made.sums ??= {})[k] = plannedSum(made, k);
      }
      const l = instalments(a);
      a.parts = p ? l.map(q => (q === p ? made : q)) : [...l, made];
      stored(r);
      partSheet(a, made);
    }),
    button("sec", T("Назад"), () => (p ? partSheet(a, p) : accountPlan(a)))
  );
}
function graceForm(a: Account) {
  const g: Grace = a.grace || { day: 31, due: { kind: "day", n: 25 }, remind: 3 },
    day = typing(String(g.day), { inputMode: "numeric", ariaLabel: T("День выписки") }),
    n = typing(String(g.due.n), { inputMode: "numeric", ariaLabel: T("Срок оплаты") }),
    remind = remindSelect(g.remind),
    result = el("p", { class: "plan-note", role: "status" });
  let kind = g.due.kind;
  const read = (): Grace | null => {
    const d = readNumber(day.value, 0),
      k = readNumber(n.value, 0);
    return Number.isInteger(d) &&
      d >= 1 &&
      d <= 31 &&
      Number.isInteger(k) &&
      k >= 1 &&
      k <= (kind === "day" ? 31 : 120)
      ? { day: d, due: { kind, n: k } }
      : null;
  };
  const tell = () => {
    const x = read(),
      st = x && statements(x, today, 1)[0];
    result.textContent = x
      ? T("Покупки по {statement} включительно нужно оплатить до {due}.", {
          statement: ru(st!),
          due: ru(dueOf(x, st!)),
        })
      : T("Введите день от 1 до 31");
  };
  day.oninput = n.oninput = tell;
  tell();
  sheet(
    T("Льготный период"),
    el(
      "p",
      { class: "plan-note" },
      T(
        "Условия написаны в договоре карты: когда закрывается расчётный период и сколько дней даётся на оплату."
      )
    ),
    field(T("Период закрывается, число месяца (31 — последний день)"), day),
    pickField(
      T("Оплатить"),
      select(
        kind,
        [
          ["day", T("до числа месяца")],
          ["days", T("в течение дней после закрытия")],
        ],
        (v: "day" | "days") => {
          kind = v;
          tell();
        }
      )
    ),
    field(T("Число месяца или дней"), n),
    pickField(T("Напомнить"), remind),
    result,
    button("main", T("Сохранить"), () => {
      const x = read();
      if (!x) return toast(T("Введите день от 1 до 31"));
      const r = reminded(remind);
      a.grace = r === undefined ? x : { ...x, remind: r };
      stored(r);
      accountPlan(a);
    }),
    a.grace
      ? button("sec out", T("Убрать льготный период"), () => {
          delete a.grace;
          stored();
          accountPlan(a);
        })
      : null,
    button("sec", T("Назад"), () => accountPlan(a))
  );
}
function payGrace(a: Account, sum: number, back: () => void) {
  payWindow({
    title: T("Льготный период") + " · " + a.name,
    sum,
    cur: a.cur,
    acc: a.payFrom,
    accName: T("Со счёта"),
    not: [a.id],
    note: T("Запишется перевод на счёт «{name}».", { name: a.name }),
    back,
    pay: x => {
      if (!x.acc) return T("Выберите счёт");
      const w = transfer(x.acc, a.id, x.sum, a.cur, x.date, "", x);
      if (w.error) return w.error;
      a.payFrom = x.acc;
      return "";
    },
  });
}
function limitPlan(a: Account): (HTMLElement | null)[] {
  const list = instalments(a),
    needs = graceNeeds(a),
    lim = !!credit(a, 0),
    left = list.reduce((s, p) => s + instalmentState(p).left, 0);
  return [
    el("h3", {}, T("Рассрочки")),
    list.length
      ? el("small", { class: "plan-note" }, T("Осталось выплатить") + ": " + money(left, a.cur))
      : el(
          "p",
          { class: "plan-note" },
          T("Добавьте покупку: приложение разложит её по месяцам и напомнит о каждом платеже.")
        ),
    ...list.map(p => {
      const st = instalmentState(p);
      return el(
        "div",
        { class: "item tap", onclick: () => partSheet(a, p) },
        el(
          "div",
          { class: "row" },
          el("b", { class: "grow" }, p.name),
          el("b", {}, money(st.left, a.cur))
        ),
        bar(st.paidCount / p.months),
        el(
          "small",
          { class: st.next && st.next.date < today ? "out" : "" },
          st.next
            ? T("{n} из {all} · следующий {date}, {sum}", {
                n: st.paidCount,
                all: p.months,
                date: ru(st.next.date),
                sum: money(st.next.sum, a.cur),
              })
            : T("Выплачена")
        )
      );
    }),
    button("sec", T("＋ Покупка в рассрочку"), () => partForm(a)),
    el("h3", {}, T("Льготный период")),
    ...(!lim
      ? [el("p", { class: "plan-note" }, T("Сначала укажите лимит в настройках счёта."))]
      : !a.grace
        ? [
            el(
              "p",
              { class: "plan-note" },
              T("Покажет, до какого числа и сколько внести, чтобы не платить проценты.")
            ),
            button("sec", T("Настроить льготный период"), () => graceForm(a)),
          ]
        : [
            ...(needs.length
              ? needs.map(x =>
                  el(
                    "div",
                    { class: "row item" },
                    el(
                      "div",
                      { class: "grow" },
                      T("до {date}", { date: ru(x.due) }),
                      el(
                        "small",
                        { class: x.due < today ? "out" : "" },
                        (x.due < today ? "! " + T("Просрочен") + " · " : "") +
                          T("долг на {date}", { date: ru(x.statement) })
                      )
                    ),
                    el("b", {}, money(x.sum, a.cur))
                  )
                )
              : [el("p", { class: "plan-note" }, "✓ " + T("По закрытым периодам всё оплачено."))]),
            el(
              "small",
              { class: "plan-note" },
              T(
                "Платежи по рассрочкам сюда не входят. Сверяйтесь с банком: он может считать иначе."
              )
            ),
            actions(
              needs.length
                ? button("main", T("Внести"), () => payGrace(a, needs[0].sum, () => accountPlan(a)))
                : null,
              button("sec", T("Изменить условия"), () => graceForm(a))
            ),
          ]),
  ];
}

/* ---------- a deposit ---------- */

function payDeposit(a: Account, day: string, sum: number, back: () => void) {
  const d = depositOf(a)!;
  payWindow({
    title: T("Проценты по вкладу") + " · " + ru(day),
    sum,
    cur: a.cur,
    acc: d.pay === "out" ? d.to : a.id,
    accName: T("На счёт"),
    income: true,
    cat: a.deposit.cat,
    note: T("Запишется доход. Поправьте сумму, если банк начислил другую."),
    back,
    pay: x => {
      let id = "";
      if (x.acc) {
        const w = writeRecord({
          type: INC,
          date: x.date === today && day < today ? day : x.date,
          acc: x.acc,
          amt: x.own,
          cat: x.cat,
          note: a.name,
        });
        if (w.error) return w.error;
        id = w.id!;
        a.deposit.cat = x.cat;
      }
      a.deposit.got = { ...a.deposit.got, [day]: id };
      return "";
    },
  });
}
function depositPlan(a: Account): (HTMLElement | null)[] {
  const d: Partial<Deposit> = a.deposit || {},
    rate = typing(d.rate ? plain(d.rate / 100) : "", {
      inputMode: "decimal",
      placeholder: "12,5",
      ariaLabel: T("Ставка, % годовых"),
    }),
    start = dateField(d.start || today, () => tell()),
    end = dateField(d.end || "", () => tell()),
    remind = remindSelect(d.remind),
    result = el("div", { role: "status" });
  let pay = d.pay || "cap",
    to = d.to || "";
  const read = (): Deposit | null => {
    const r = typedNumber(rate.value),
      from = start.value || today;
    if (!(r > 0 && r <= 1000) || (end.value && end.value <= from) || (pay === "end" && !end.value))
      return null;
    const x: Deposit = { rate: Math.round(r * 100), start: from, pay };
    if (end.value) x.end = end.value;
    if (pay === "out" && to) x.to = to;
    const m = reminded(remind);
    if (m !== undefined) x.remind = m;
    if (d.got) x.got = d.got;
    if ((d as any).cat) (x as any).cat = (d as any).cat;
    return x;
  };
  const tell = () => {
    const x = read(),
      list = x ? depositPayouts({ ...a, deposit: x }) : [],
      whole = list.reduce((s, p) => s + p.sum, 0),
      last = list[list.length - 1];
    result.replaceChildren(
      ...(!rate.value.trim()
        ? [el("p", { class: "plan-note" }, T("Введите ставку, и приложение посчитает доход."))]
        : !x
          ? [
              el(
                "p",
                { class: "plan-note out" },
                pay === "end" && !end.value
                  ? T("Для процентов в конце срока нужна дата окончания")
                  : T("Проверьте ставку и даты")
              ),
            ]
          : !last
            ? [el("p", { class: "plan-note" }, T("Срок вклада закончился."))]
            : [
                pairs([
                  [T("Ближайшие проценты") + ", " + ru(list[0].date), signed(list[0].sum, a.cur)],
                  [
                    x.end ? T("Доход до {date}", { date: ru(x.end) }) : T("Доход за год"),
                    signed(whole, a.cur),
                  ],
                  [T("Станет на вкладе"), money(last.balance, a.cur)],
                ]),
                el(
                  "small",
                  { class: "plan-note" },
                  T("По нынешнему остатку, без налога и будущих пополнений.")
                ),
              ])
    );
  };
  rate.oninput = tell;
  const out = pickField(
    T("Куда приходят проценты"),
    accSelect(to, (v: string) => (to = v), { empty: T("Выберите счёт") })
  );
  out.hidden = pay !== "out";
  tell();
  /* every day without a record, the oldest first: each adds to the balance the next one counts */
  const missed = payoutsMissed(a)
    .map(day => ({ day, sum: payoutOn(a, day) }))
    .filter(x => x.sum > 0);
  return [
    ...missed.map(x =>
      el(
        "div",
        { class: "entry-loan" },
        el(
          "small",
          {},
          T("Проценты за {date} ещё не записаны: {sum}", {
            date: ru(x.day),
            sum: money(x.sum, a.cur),
          })
        ),
        button("sec", T("Записать проценты"), () =>
          payDeposit(a, x.day, x.sum, () => accountPlan(a))
        )
      )
    ),
    field(T("Ставка, % годовых"), rate),
    pickField(T("Открыт"), start),
    pickField(T("Окончание, если есть"), end),
    pickField(
      T("Проценты"),
      select(
        pay,
        [
          ["cap", T("каждый месяц, прибавляются к вкладу")],
          ["out", T("каждый месяц на другой счёт")],
          ["end", T("все в конце срока")],
        ],
        (v: Deposit["pay"]) => {
          pay = v;
          out.hidden = v !== "out";
          tell();
        }
      )
    ),
    out,
    pickField(T("Напомнить"), remind),
    result,
    button("main", T("Сохранить"), () => {
      const x = read();
      if (!x) return toast(T("Проверьте ставку и даты"));
      a.deposit = x;
      stored(x.remind);
      closeSheet();
      toast(T("Сохранено"));
    }),
    d.rate
      ? button("sec out", T("Убрать условия вклада"), () => {
          delete a.deposit;
          stored();
          closeSheet();
        })
      : null,
  ];
}

/* ---------- investments ---------- */

const priced = (v: number, cur: string) =>
  v.toLocaleString("ru-RU", { maximumFractionDigits: 8 }) + " " + sym(cur);
const gainText = (h: Holding, cur: string) =>
  signed(gainOf(h), cur) + percent(gainOf(h), investedIn(h));
const changedHold = (a: Account) => {
  noteGain(a);
  stored();
};
function holdForm(a: Account, h?: Holding) {
  const name = typing(h?.name || "", {
      maxLength: 60,
      placeholder: T("Например, акции или биткоин"),
    }),
    num_ = (v: number | undefined, label: string) =>
      typing(v ? plain(v) : "", { inputMode: "decimal", ariaLabel: label }),
    qty = num_(h?.qty, T("Количество")),
    cost = num_(h?.cost, T("Цена покупки")),
    price = num_(h?.price, T("Цена сейчас"));
  sheet(
    h ? T("Изменить") + " · " + h.name : T("Новое вложение"),
    field(T("Название"), name),
    field(T("Количество"), qty),
    field(T("Цена покупки за одну") + ", " + sym(a.cur), cost),
    field(T("Цена сейчас") + ", " + sym(a.cur), price),
    el("p", { class: "plan-note" }, T("Без цены сейчас прибыль считается от цены покупки.")),
    button("main", T("Сохранить"), () => {
      const q = typedNumber(qty.value),
        c = typedNumber(cost.value),
        now = price.value.trim() ? typedNumber(price.value) : c;
      if (!name.value.trim()) return toast(T("Введите название"));
      if (![q, c, now].every(v => v > 0)) return toast(T("Введите количество и цену"));
      const made: Holding = {
        id: h?.id || uid(),
        name: name.value.trim(),
        qty: q,
        cost: c,
        price: now,
        date: h && h.price === now ? h.date : today,
      };
      const l = holdings(a);
      a.hold = h ? l.map(x => (x === h ? made : x)) : [...l, made];
      changedHold(a);
      accountPlan(a);
    }),
    h
      ? button("sec out", T("Удалить"), () =>
          confirmBox(T("Удалить «{name}»? Записи счёта останутся.", { name: h.name }), () => {
            a.hold = holdings(a).filter(x => x !== h);
            changedHold(a);
            accountPlan(a);
          })
        )
      : null,
    button("sec", T("Назад"), () => (h ? holdSheet(a, h) : accountPlan(a)))
  );
}
function dealSheet(a: Account, h: Holding, sell: boolean) {
  const qty = typing("", { inputMode: "decimal", ariaLabel: T("Количество") }),
    price = typing(plain(h.price), { inputMode: "decimal", ariaLabel: T("Цена за одну") }),
    result = el("p", { class: "plan-note", role: "status" });
  const tell = () => {
    const q = typedNumber(qty.value),
      c = typedNumber(price.value);
    result.textContent = !(q > 0 && c > 0)
      ? T("Введите количество и цену")
      : sell
        ? q > h.qty
          ? T("Столько нет: есть {n}", { n: plain(h.qty) })
          : T("Прибыль от продажи: {sum}. Она прибавится к счёту корректировкой.", {
              sum: signed(sellPart({ ...h }, q, c), a.cur),
            })
        : T("Потратите {sum}. Средняя цена станет {price}.", {
            sum: money(Math.round(q * c * 100), a.cur),
            price: priced(Math.round(((h.qty * h.cost + q * c) / (h.qty + q)) * 1e4) / 1e4, a.cur),
          });
  };
  qty.oninput = price.oninput = tell;
  tell();
  sheet(
    (sell ? T("Продать") : T("Докупить")) + " · " + h.name,
    field(T("Количество"), qty),
    field(T("Цена за одну") + ", " + sym(a.cur), price),
    result,
    button("main", T("Записать"), () => {
      const q = typedNumber(qty.value),
        c = typedNumber(price.value);
      if (!(q > 0 && c > 0)) return toast(T("Введите количество и цену"));
      if (sell && q > h.qty) return toast(T("Столько нет: есть {n}", { n: plain(h.qty) }));
      if (sell && !bynRate(a.cur)) return toast(T(NO_RATE));
      if (sell) {
        const got = sellPart(h, q, c);
        if (got)
          db.tx.push(
            makeRecord({
              type: ADJ,
              date: today,
              acc: a.id,
              amt: got,
              note: T("Продажа") + ": " + h.name,
            })
          );
        if (!h.qty) a.hold = holdings(a).filter(x => x !== h);
      } else buyMore(h, q, c);
      h.price = c;
      h.date = today;
      changedHold(a);
      h.qty ? holdSheet(a, h) : accountPlan(a);
    }),
    button("sec", T("Назад"), () => holdSheet(a, h))
  );
}
function holdSheet(a: Account, h: Holding) {
  sheet(
    h.name,
    pairs([
      [T("Количество"), plain(h.qty)],
      [T("Цена покупки"), priced(h.cost, a.cur)],
      [T("Цена сейчас") + ", " + ru(h.date), priced(h.price, a.cur)],
      [T("Вложено"), money(investedIn(h), a.cur)],
      [T("Стоит сейчас"), money(valueOf(h), a.cur)],
      [T("Прибыль"), gainText(h, a.cur)],
    ]),
    actions(
      button("sec", T("Докупить"), () => dealSheet(a, h, false)),
      button("sec", T("Продать"), () => dealSheet(a, h, true))
    ),
    button("sec", T("Изменить"), () => holdForm(a, h)),
    button("sec", T("Назад"), () => accountPlan(a))
  );
}
function pricesSheet(a: Account) {
  const list = holdings(a).map(
    h => [h, typing(plain(h.price), { inputMode: "decimal", ariaLabel: h.name })] as const
  );
  sheet(
    T("Цены сейчас") + ", " + sym(a.cur),
    ...list.map(([h, i]) => field(h.name, i)),
    button("main", T("Сохранить"), () => {
      if (!list.every(([, i]) => typedNumber(i.value) > 0)) return toast(T("Введите цену"));
      for (const [h, i] of list) {
        h.price = typedNumber(i.value);
        h.date = today;
      }
      changedHold(a);
      accountPlan(a);
    }),
    button("sec", T("Назад"), () => accountPlan(a))
  );
}
function investPlan(a: Account): (HTMLElement | null)[] {
  const list = holdings(a),
    raw = balances()[a.id] || 0,
    put = list.reduce((s, h) => s + investedIn(h), 0),
    worth = list.reduce((s, h) => s + valueOf(h), 0),
    free = raw - put;
  return [
    list.length
      ? pairs([
          [T("Вложено"), money(put, a.cur)],
          [T("Стоит сейчас"), money(worth, a.cur)],
          [T("Прибыль"), signed(worth - put, a.cur) + percent(worth - put, put)],
          [T("Свободные деньги на счёте"), money(free, a.cur)],
        ])
      : el(
          "p",
          { class: "plan-note" },
          T(
            "Добавьте, что куплено на деньги этого счёта: количество и цену. Прибыль войдёт в остаток и капитал."
          )
        ),
    list.length && free < 0
      ? el(
          "p",
          { class: "plan-note out" },
          T(
            "Вложено больше, чем внесено на счёт. Запишите перевод на этот счёт или исправьте количество и цену."
          )
        )
      : null,
    ...list.map(h =>
      el(
        "div",
        { class: "row item tap", onclick: () => holdSheet(a, h) },
        el(
          "div",
          { class: "grow" },
          h.name,
          el("small", {}, plain(h.qty) + " × " + priced(h.price, a.cur))
        ),
        el(
          "div",
          { class: "sum" },
          money(valueOf(h), a.cur),
          el("small", { class: gainOf(h) < 0 ? "out" : "in" }, gainText(h, a.cur))
        )
      )
    ),
    button(list.length ? "sec" : "main", T("＋ Добавить вложение"), () => holdForm(a)),
    list.length ? button("main", T("Обновить цены"), () => pricesSheet(a)) : null,
  ];
}

/* ---------- debts between people ---------- */

/** A new account to keep debts on, asked for over the window so that nothing typed there is lost. */
function newDebtAccount(cur: string, chosen: (id: string) => void) {
  const name = typing(T("Долги"), { maxLength: 40, ariaLabel: T("Название счёта") }),
    need = rateNeed();
  need.show(cur);
  popup(
    el("small", {}, T("Название счёта")),
    name,
    el("p", { class: "plan-note" }, typeInfo("Loan")),
    need.box,
    button("main", T("Добавить счёт"), () => {
      const n = name.value.trim();
      if (!n) return toast(T("Введите название"));
      if (!need.keep()) return;
      const made: Account = { id: uid(), name: n, group: "Loan", cur };
      db.accounts.push(made);
      index();
      if (!save()) return;
      chosen(made.id);
    }),
    button("sec", T("Отмена"), closePop)
  );
}

function payOwe(o: Owe, back: () => void) {
  const kept = oweAccount(o);
  payWindow({
    title: (o.mine ? T("Вернуть долг") : T("Мне вернули")) + " · " + o.who,
    sum: oweLeft(o),
    cur: o.cur,
    acc: kept ? o.from : "",
    debt: kept ? undefined : usualOweAccount(),
    accName: o.mine ? T("Со счёта") : T("На счёт"),
    not: kept ? [kept] : [],
    note: T("Запишется перевод между счётом и долгом."),
    after: k => {
      const rest = oweLeft(o) - k;
      return !k
        ? ""
        : rest > 0
          ? T("Останется вернуть: {sum}", { sum: money(rest, o.cur) })
          : rest < 0
            ? T("Больше, чем осталось вернуть")
            : T("Долг будет возвращён полностью");
    },
    back,
    pay: x => {
      if (x.sum > oweLeft(o)) return T("Больше, чем осталось вернуть");
      let tx: string | undefined;
      if (x.acc) {
        const debt = kept || x.debt,
          w = o.mine
            ? transfer(x.acc, debt, x.sum, o.cur, x.date, o.who, x)
            : transfer(debt, x.acc, x.sum, o.cur, x.date, o.who, x);
        if (w.error) return w.error;
        o.acc = debt;
        tx = w.id;
      }
      o.back.push({ id: uid(), date: x.date, sum: x.sum, ...(tx ? { tx } : {}) });
      /* notes what the record holds, for a later correction of it */
      owes();
      return "";
    },
  });
}
const returned = (o: Owe) => oweBack(o).reduce((s, b) => s + b.sum, 0);
const historyRow = (date: string, name: string, sum: number, cur: string) =>
  el(
    "div",
    { class: "row item" },
    el("div", { class: "grow" }, ru(date), el("small", {}, name)),
    el("span", { class: "sum" }, money(sum, cur))
  );
export function oweSheet(o: Owe) {
  const left = oweLeft(o),
    again = () => oweSheet(o),
    back = oweBack(o).sort((a, b) => a.date.localeCompare(b.date)),
    restAfter = (id: string) =>
      o.sum - back.slice(0, back.findIndex(b => b.id === id) + 1).reduce((s, b) => s + b.sum, 0);
  sheet(
    o.who,
    pairs(
      (
        [
          [o.mine ? T("Я должен") : T("Мне должны"), money(left, o.cur)],
          [T("Сумма долга"), money(o.sum, o.cur)],
          [T("Возвращено"), back.length ? money(returned(o), o.cur) : ""],
          [T("Дата"), ru(o.date)],
          [T("Счёт долга"), oweAccount(o) ? aname(oweAccount(o)) : ""],
          [T("Вернуть до"), o.due ? ru(o.due) : ""],
          [T("Комментарий"), o.note || ""],
        ] as [string, string][]
      ).filter(r => r[1])
    ),
    left
      ? button("main", o.mine ? T("Вернуть долг") : T("Мне вернули"), () => payOwe(o, again))
      : el("p", { class: "plan-note" }, o.closed ? T("Долг прощён") : "✓ " + T("Возвращён")),
    ...(back.length
      ? [
          el("h3", {}, T("История")),
          historyRow(o.date, o.mine ? T("Взято в долг") : T("Дано в долг"), o.sum, o.cur),
          ...back.map(b =>
            el(
              "div",
              { class: "row item" },
              el(
                "div",
                { class: "grow" },
                ru(b.date),
                el(
                  "small",
                  {},
                  T("осталось {sum}", { sum: money(restAfter(b.id), o.cur) }) +
                    (b.tx ? "" : " · " + T("Без записи"))
                )
              ),
              el("span", { class: "sum" }, "−" + money(b.sum, o.cur)),
              button("link", T("Отменить возврат"), () => {
                const x = b.tx && db.tx.find(t => t.id === b.tx),
                  undo = () => {
                    o.back = o.back.filter(q => q.id !== b.id);
                    stored();
                    again();
                    return () => {
                      if (!o.back.some(q => q.id === b.id)) o.back.push(b);
                      stored();
                      if (!$("shade").hidden) again();
                    };
                  };
                x ? askDelete(x, undo) : undo();
              })
            )
          ),
        ]
      : []),
    actions(
      button("sec", T("Изменить"), () => oweForm(o)),
      left
        ? button("sec", o.mine ? T("Мне простили") : T("Простить"), () =>
            confirmBox(T("Закрыть долг без возврата: {sum}?", { sum: money(left, o.cur) }), () => {
              const acc = o.acc && A[o.acc];
              if (acc && (!canExchange(o.cur, acc.cur) || !bynRate(acc.cur)))
                return toast(T(NO_RATE));
              /* what stays on the debt account goes away with a correction */
              if (o.acc && A[o.acc] && o.tx && db.tx.some(x => x.id === o.tx)) {
                const rest = exchange(left, o.cur, A[o.acc].cur),
                  x = makeRecord({
                    type: ADJ,
                    date: today,
                    acc: o.acc,
                    amt: o.mine ? rest : -rest,
                    note: T("Долг прощён") + ": " + o.who,
                  });
                db.tx.push(x);
                o.closedTx = x.id;
              }
              o.closed = today;
              stored();
              again();
            })
          )
        : button("sec", o.archived ? T("Вернуть из архива") : T("В архив"), () => {
            o.archived ? delete o.archived : (o.archived = today);
            stored();
            again();
          })
    ),
    o.closed
      ? button("sec", T("Отменить прощение"), () =>
          confirmBox(T("Вернуть прощённый долг?"), () => {
            db.tx = db.tx.filter(x => x.id !== o.closedTx);
            delete o.closed;
            delete o.closedTx;
            delete o.archived;
            stored();
            again();
          })
        )
      : null,
    button("sec out", T("Удалить"), () =>
      confirmBox(T("Удалить долг «{name}» из списка? Записи останутся.", { name: o.who }), () => {
        db.owes = owes().filter(x => x !== o);
        stored();
        closeSheet();
      })
    )
  );
}
export function oweForm(o?: Owe) {
  const who = typing(o?.who || "", { maxLength: 60, placeholder: T("Имя") }),
    sum = amount(o?.sum, T("Сумма")),
    note = typing(o?.note || "", { maxLength: 200 }),
    date = dateField(o?.date || today),
    due = dateField(o?.due || ""),
    remind = remindSelect(o ? o.remind : 1),
    /* a debt that began with a record keeps its sum */
    set = !!o?.tx,
    hint = el("p", { class: "plan-note", role: "status" });
  let mine = o ? o.mine : false,
    from: string = db.lastAcc && A[db.lastAcc] && !A[db.lastAcc].gone ? db.lastAcc : "",
    debt = o ? oweAccount(o) : usualOweAccount(),
    curChosen = false;
  /* the debt is in the currency of the money given, until another one is chosen */
  const cur: any = currencySelect((from && A[from].cur) || "BYN", () => {
    curChosen = true;
    linked.refresh();
  });
  const linked = linkedSums({
    first: sum,
    second: amount(undefined, T("Сумма по счёту")),
    name: () => (mine ? T("Деньги пришли на счёт") : T("Деньги ушли со счёта")),
    curs: () => [cur.cur, !o && from ? A[from].cur : cur.cur],
  });
  const debtField = pickField(
    T("Счёт долга"),
    accSelect(
      debt,
      (v: string) => {
        debt = v;
        tell();
      },
      { add: set => newDebtAccount(o ? o.cur : cur.cur || "BYN", set) }
    )
  );
  const accName = el("small", {}),
    tell = () => {
      accName.textContent = mine ? T("Деньги пришли на счёт") : T("Деньги ушли со счёта");
      /* a debt without records has no account to choose */
      debtField.hidden = o ? !oweAccount(o) : !from;
      hint.textContent = from
        ? debt
          ? T("Запишется перевод между счетами «{a}» и «{b}»: это не расход и не доход.", {
              a: A[mine ? debt : from].name,
              b: A[mine ? from : debt].name,
            })
          : T("Выберите счёт, на котором будет числиться долг. Новый счёт можно создать там же.")
        : T("Без записи: балансы не изменятся, долг будет только в списке.");
    };
  tell();
  sheet(
    o ? T("Изменить долг") : T("Новый долг"),
    set
      ? null
      : select(
          mine ? "me" : "they",
          [
            ["they", T("Мне должны")],
            ["me", T("Я должен")],
          ],
          (v: string) => {
            mine = v === "me";
            tell();
          }
        ),
    field(T("Кто"), who),
    set ? null : field(T("Сумма"), sum),
    o ? null : pickField(T("Валюта"), cur),
    set ? null : pickField(T("Дата"), date),
    pickField(T("Вернуть до"), due),
    pickField(T("Напомнить"), remind),
    field(T("Комментарий"), note),
    o
      ? null
      : el(
          "div",
          { class: "field" },
          accName,
          accSelect(
            from,
            (v: string) => {
              from = v;
              if (v && !curChosen) cur.set(A[v].cur);
              linked.refresh();
              tell();
            },
            { all: true, empty: T("Без записи") }
          )
        ),
    o ? null : linked,
    debtField,
    o ? null : hint,
    button("main", T("Сохранить"), () => {
      const k = set ? o!.sum : typedAmount(sum.value),
        r = reminded(remind);
      if (!who.value.trim()) return toast(T("Введите имя"));
      if (!k) return toast(T(WRONG_SUM));
      if (!o && from && !debt) return toast(T("Выберите счёт долга"));
      if (!o && from && debt === from) return toast(T("Выберите два разных счёта"));
      if (o && debt) {
        const why = moveOwe(o, debt);
        if (why) return toast(why);
      }
      const made: Owe = o || {
        id: uid(),
        who: "",
        mine,
        sum: k,
        cur: cur.cur || "BYN",
        date: today,
        back: [],
      };
      made.who = who.value.trim();
      made.mine = set ? made.mine : mine;
      made.sum = k;
      if (!set) made.date = date.value || today;
      due.value ? (made.due = due.value) : delete made.due;
      r === undefined ? delete made.remind : (made.remind = r);
      note.value.trim() ? (made.note = note.value.trim()) : delete made.note;
      if (!o) {
        if (from) {
          const known = { acc: from, own: linked.second() ?? k },
            w = mine
              ? transfer(debt, from, k, made.cur, made.date, made.who, known)
              : transfer(from, debt, k, made.cur, made.date, made.who, known);
          if (w.error) return toast(w.error);
          Object.assign(made, { acc: debt, from, tx: w.id });
        }
        owes().push(made);
      }
      stored(made.due ? r : undefined);
      oweSheet(made);
    }),
    o ? button("sec", T("Назад"), () => oweSheet(o)) : null
  );
}
/** A debt in a list: what is left, and how much of it has come back. */
const oweLine = (o: Owe) => {
  const left = oweLeft(o),
    back = returned(o);
  return el(
    "div",
    { class: "row item tap", onclick: () => oweSheet(o) },
    el(
      "div",
      { class: "grow" },
      o.who,
      el(
        "small",
        { class: o.due && o.due < today && left ? "out" : "" },
        (o.mine ? T("Я должен") : T("Мне должны")) +
          (o.due && left ? " · " + T("до {date}", { date: ru(o.due) }) : "")
      ),
      left && back
        ? el(
            "small",
            {},
            T("возвращено {back} из {sum}", { back: money(back, o.cur), sum: money(o.sum, o.cur) })
          )
        : null,
      left ? null : el("small", {}, "✓ " + (o.closed ? T("Долг прощён") : T("Возвращён")))
    ),
    el(
      "div",
      { class: "sum " + (left ? (o.mine ? "out" : "in") : "") },
      money(left || o.sum, o.cur)
    )
  );
};
/** Paid debts that were put away. A debt with something left is never here. */
const archived = () =>
  owes()
    .filter(o => o.archived && !oweLeft(o))
    .sort((a, b) => b.date.localeCompare(a.date));
function archiveSheet() {
  sheet(
    T("Архив долгов"),
    archived().length
      ? el("div", {}, ...archived().map(oweLine))
      : el("p", { class: "plan-note" }, T("Архив пуст.")),
    button("sec", T("Закрыть"), closeSheet)
  );
}
/** Debts between people, on the loans screen. Paid ones stay until the user puts them away. */
export function owesCard() {
  const all = owes(),
    open = all
      .filter(o => oweLeft(o) > 0)
      .sort((a, b) => (a.due || "9").localeCompare(b.due || "9")),
    done = all.filter(o => !oweLeft(o) && !o.archived),
    old = archived().length;
  return card(
    el("h2", {}, T("Долги людям")),
    open.length || done.length
      ? null
      : el("p", { class: "plan-note" }, T("Кто кому должен, сколько и до какого числа.")),
    ...open.map(oweLine),
    ...done.map(oweLine),
    done.length
      ? button("link", T("Убрать возвращённые в архив"), () => {
          for (const o of done) o.archived = today;
          stored();
        })
      : null,
    button("sec", T("＋ Новый долг"), () => oweForm()),
    old ? button("sec", T("Архив") + " · " + old, archiveSheet) : null
  );
}

/* ---------- an account's window, notes in lists, what is due ---------- */

const PLAN: Record<string, string> = {
  Overdrafts: N("Рассрочки и льготный период"),
  Savings: N("Условия вклада"),
  Investments: N("Вложения и прибыль"),
};
/** The name of the window for this type of account, "" when it has none. */
export const hasPlan = (a: Account): string => {
  const n = PLAN[typeOf(a.group)];
  return n ? T(n) : "";
};
export function accountPlan(a: Account) {
  const body = canHaveLimit(a)
    ? limitPlan(a)
    : typeOf(a.group) === "Savings"
      ? depositPlan(a)
      : typeOf(a.group) === "Investments"
        ? investPlan(a)
        : [];
  sheet(a.name + " · " + hasPlan(a), ...body);
}
/** One line about each account that has something set up: what is due next, interest, profit. */
export function accountNotes(): (a: Account) => HTMLElement | null {
  const list = dues(shiftDays(today, 366)),
    bal = balances();
  return a => {
    /* its money is in no total until there is a rate */
    if (!bynRate(a.cur))
      return el(
        "button",
        {
          type: "button",
          class: "acc-note out",
          onclick: (e: Event) => {
            e.stopPropagation();
            currencySheet(a.cur);
          },
        },
        T("без курса — задайте его")
      );
    let text = "",
      bad = false;
    if (typeOf(a.group) === "Investments" && holdings(a).length) {
      const g = gainThen(a),
        put = holdings(a).reduce((s, h) => s + investedIn(h), 0);
      text =
        T("вложено {sum}", { sum: money(put, a.cur) }) + " · " + signed(g, a.cur) + percent(g, put);
      bad = g < 0 || (bal[a.id] || 0) < put;
    } else {
      const mine = list.filter(x => x.ref === a.id),
        gone = mine.filter(x => x.date < today && x.kind !== "deposit"),
        day = mine.find(x => x.date >= today)?.date,
        sum = (l: Due[]) =>
          money(
            l.reduce((s, x) => s + x.sum, 0),
            a.cur
          );
      if (gone.length) {
        text = T("просрочено {sum}", { sum: sum(gone) });
        bad = true;
      } else if (day) {
        const next = mine.filter(x => x.date === day);
        text = next[0].income
          ? T("проценты {date}: +{sum}", { date: ru(day), sum: sum(next) })
          : T("до {date} внести {sum}", { date: ru(day), sum: sum(next) });
      }
    }
    return text
      ? el(
          "button",
          {
            type: "button",
            class: "acc-note" + (bad ? " out" : ""),
            title: hasPlan(a),
            onclick: (e: Event) => {
              e.stopPropagation();
              accountPlan(a);
            },
          },
          text
        )
      : credit(a, 0)
        ? /* the way to the first purchase */
          el(
            "button",
            {
              type: "button",
              class: "acc-note",
              title: hasPlan(a),
              onclick: (e: Event) => {
                e.stopPropagation();
                accountPlan(a);
              },
            },
            T("Рассрочки")
          )
        : null;
  };
}

export interface DueItem {
  id: string;
  date: string;
  name: string;
  /** with its sign, in the item's currency */
  text: string;
  sum: number;
  cur: string;
  income: boolean;
  late: boolean;
  /** already in the records: shown, but no longer expected */
  done?: boolean;
  icon: string;
  hint: string;
  open: () => void;
}
const LOOK: Record<Due["kind"], [string, string]> = {
  part: ["🛍", N("Рассрочка")],
  grace: ["💳", N("Льготный период")],
  deposit: ["💰", N("Проценты по вкладу")],
  owe: ["🤝", N("Долг")],
};
/** Payments of accounts and debts from `from` to `to` for the calendar and lists. */
export function dueItems(from: string, to: string): DueItem[] {
  const back = () => closeSheet();
  return dues(to)
    .filter(x => x.date >= from)
    .map(x => {
      const a = A[x.ref];
      return {
        id: x.id,
        date: x.date,
        name: x.name,
        text: (x.income ? "+" : "−") + money(x.sum, x.cur),
        sum: x.sum,
        cur: x.cur,
        income: x.income,
        late: x.date < today,
        icon: LOOK[x.kind][0],
        hint: T(LOOK[x.kind][1]) + (x.kind === "part" ? " · " + x.k + " · " + aname(x.ref) : ""),
        open: () => {
          if (x.kind === "part") {
            const p = instalments(a).find(q => q.id === x.part);
            if (p) payPart(a, p, x.k!, back);
          } else if (x.kind === "grace") payGrace(a, x.sum, back);
          else if (x.kind === "deposit") {
            x.date <= today ? payDeposit(a, x.date, x.sum, back) : accountPlan(a);
          } else {
            const o = owes().find(q => q.id === x.ref);
            if (o) oweSheet(o);
          }
        },
      };
    });
}
