import { late, provide } from "../late";
import { LOCALE, N, T } from "../i18n";
import { EXP, ru } from "../core/util";
import { A, C, S, aname, balances, db, full, money, today } from "../core/model";
import { catsOf } from "../core/categories";
import { type Installment, type Schedule } from "../core/loancalc";
import {
  type Loan,
  type LoanBook,
  type LoanInput,
  type LoanPayment,
  type LoanReport,
  type PaidInstallment,
  type Scenario,
  type ScenarioInput,
  actualIn,
  loanProblems,
  checkScenario,
  deleteScenario,
  closeLoan,
  deleteLoan,
  dropRecon,
  interestBook,
  interestIn,
  interestLoans,
  interestPaid,
  loanBook,
  loanById,
  loanComparison,
  loanReport,
  lastPaid,
  openLoans,
  reopenLoan,
  repaid,
  markPayment,
  paidIn,
  paidSchedule,
  setTxLoan,
  loanState,
  loans,
  rateOn,
  maturity,
  reconcile,
  saveLoan,
  saveScenario,
} from "../core/loans";
import { card, closeSheet, confirmBox, el, markBad, section, select, sheet } from "../ui/dom";
import { catSelect } from "../ui/widgets";
import { save } from "../data/storage";
import { parseAmount } from "./goals";

provide({
  get loansScreen() {
    return loansScreen;
  },
  get loansBlock() {
    return loansBlock;
  },
  get loanName() {
    return loanName;
  },
  get dropLoanCharts() {
    return dropLoanCharts;
  },
  get loanList() {
    return loans;
  },
});

/* The loan planner: loans, their schedules, extra-payment scenarios. Calculations: core/loancalc.ts. */
export const loanName = (id: string): string => loanById(id)?.name || T("Кредиты");

let charts: { destroy(): void }[] = [];
export const dropLoanCharts = () => {
  charts.forEach(c => c.destroy());
  charts = [];
};
/** An input with its name above it, so a filled form still says what each number is. */
const field = (name: string, input: HTMLElement) =>
  el("label", { class: "field" }, el("small", {}, name), input);
const kv = (rows: [string, string][]) =>
  el(
    "table",
    { class: "kv" },
    ...rows.map(([k, x]) => el("tr", {}, el("td", {}, k), el("td", {}, x)))
  );
const pct = (bp: number) => (bp / 100).toLocaleString(LOCALE, { maximumFractionDigits: 2 }) + " %";
const kindName = (k: string) => (k === "diff" ? T("Дифференцированный") : T("Аннуитетный"));
const strategyName = (s: string) =>
  s === "payment"
    ? T("Уменьшить платёж")
    : s === "ahead"
      ? T("В счёт следующих платежей")
      : T("Сократить срок");
const strategies: [string, string][] = [
  ["term", N("Сокращается срок, платёж прежний")],
  ["payment", N("Уменьшается платёж, срок прежний")],
  ["ahead", N("В счёт следующих платежей: их тело уже оплачено")],
];
const strategyOf = (x: string): "term" | "payment" | "ahead" =>
  x === "payment" || x === "ahead" ? x : "term";
const assumptions = () =>
  el(
    "small",
    { class: "plan-note" },
    T(
      "Это оценка, а не график банка. Проценты за месяц: остаток × ставка ÷ 12, округление до копейки; последний платёж закрывает долг. Доплата идёт в погашение тела в день платежа. Плавающая ставка: новая ставка действует с процентного периода, который начинается в день изменения или позже; аннуитетный платёж тогда пересчитывается на оставшийся срок, а после последнего известного изменения ставка считается неизменной. Банки считают по-разному (по дням, другие правила досрочного погашения): сверяйте с графиком банка."
    )
  );

/** Rows of rate changes: a date (or month) and a rate in percent; read() gives basis points (NaN when not a number). */
function rateLines(type: "date" | "month", list: { from: string; rateBp: number }[]) {
  const box = el("div", {});
  const add = (from: string, rateBp: number | null) => {
    const row = el(
      "div",
      { class: "row scenario-line rate-line" },
      el("input", { type, value: from, ariaLabel: type === "date" ? T("С даты") : T("С месяца") }),
      el("input", {
        placeholder: T("Ставка, %"),
        inputMode: "decimal",
        value: rateBp === null ? "" : String(rateBp / 100),
        ariaLabel: T("Ставка, %"),
      }),
      el(
        "button",
        { type: "button", class: "line-x", ariaLabel: T("Удалить"), onclick: () => row.remove() },
        "✕"
      )
    );
    box.append(row);
  };
  list.forEach(c => add(c.from, c.rateBp));
  const read = () =>
    [...box.querySelectorAll(".rate-line")].map(r => {
      const [d, p] = r.querySelectorAll("input"),
        v = Number(p.value.replace(/\s/g, "").replace(",", "."));
      return { from: d.value, rateBp: p.value.trim() && isFinite(v) ? Math.round(v * 100) : NaN };
    });
  return { box, add, read };
}

/** A bar chart of principal and interest per payment with the balance as a line. */
function scheduleChart(plan: Schedule, cur: string) {
  const c = el("canvas"),
    box = el("div", { class: "box", style: "height:260px" }, c);
  setTimeout(() => {
    if (!c.isConnected || !window.Chart) return;
    charts.push(
      new Chart(c, {
        data: {
          labels: plan.rows.map(r => r.date.slice(2, 7)),
          datasets: [
            {
              type: "bar",
              label: T("Тело долга"),
              data: plan.rows.map(r => (r.principal + r.extra) / 100),
              backgroundColor: "#6c63d9",
              stack: "p",
            },
            {
              type: "bar",
              label: T("Проценты"),
              data: plan.rows.map(r => r.interest / 100),
              backgroundColor: "#f08a6b",
              stack: "p",
            },
            {
              type: "line",
              label: T("Остаток долга"),
              data: plan.rows.map(r => r.end / 100),
              borderColor: "#2eb47d",
              pointRadius: 0,
              yAxisID: "y2",
            },
          ],
        },
        options: {
          maintainAspectRatio: false,
          animation: false,
          plugins: {
            legend: { labels: { boxWidth: 10 } },
            tooltip: { mode: "index", intersect: false },
          },
          scales: {
            x: { stacked: true },
            y: { stacked: true, title: { display: true, text: cur } },
            y2: { position: "right", grid: { drawOnChartArea: false } },
          },
        },
      })
    );
  });
  return box;
}

function loanRow(l: Loan, bal: Record<string, number>) {
  const st = loanState(l, bal);
  return el(
    "div",
    {
      class: "item tap goal-row",
      onclick: () => {
        S.loan = l.id;
        late.draw();
      },
    },
    el("div", { class: "goal-icon" }, "🏦"),
    el(
      "div",
      { class: "grow" },
      el(
        "div",
        { class: "row" },
        el("b", {}, l.name),
        el("small", {}, pct(rateOn(l, today)) + (l.rates.length ? " · " + T("плав.") : ""))
      ),
      el(
        "small",
        {},
        T("Долг: ") +
          money(st.owed, l.cur) +
          (st.next
            ? " · " + T("платёж ") + ru(st.next.date) + " · " + money(st.next.total, l.cur)
            : "") +
          (st.plan ? " · " + T("до ") + ru(st.plan.last) : " · " + T("погашен"))
      ),
      st.error ? el("small", { class: "out" }, T("Не удалось рассчитать график")) : null
    )
  );
}

export function loansScreen(v: HTMLElement) {
  dropLoanCharts();
  if (S.loan) {
    const l = loanById(S.loan);
    if (l) return loanScreen(v, l);
    S.loan = "";
  }
  const list = openLoans(),
    bal = balances();
  const add = el("button", { class: "main", onclick: () => loanForm() }, T("＋ Новый кредит"));
  if (!list.length) {
    v.append(
      card(
        el("h2", {}, T("Кредиты")),
        el(
          "p",
          {},
          T(
            "Задайте сумму, ставку и срок: приложение построит график платежей и покажет, сколько сэкономят досрочные погашения."
          )
        ),
        add
      )
    );
    v.append(late.owesCard());
    const old = closedList();
    if (old) v.append(old);
    return;
  }
  const book = interestBook(),
    year = today.slice(0, 4),
    byCur = new Map<string, number>();
  for (const l of list)
    byCur.set(l.cur, (byCur.get(l.cur) || 0) + (interestPaid(l, year, book) || 0));
  v.append(
    card(
      ...list.map(l => loanRow(l, bal)),
      kv([
        [
          T("Проценты в {year}", { year }) + (list.length > 1 ? " · " + T("все кредиты") : ""),
          [...byCur].map(([c, k]) => money(k, c)).join(" + "),
        ],
      ]),
      el(
        "div",
        { class: "goal-actions" },
        el("button", { class: "main", onclick: () => late.loanPaySheet() }, T("Внести платёж")),
        el("button", { class: "sec", onclick: () => loanForm() }, T("＋ Новый кредит"))
      )
    )
  );
  v.append(late.owesCard());
  const loose = looseInterest(book);
  if (loose) v.append(loose);
  const old = closedList();
  if (old) v.append(old);
}

/** Closed loans, the last one first; null without any. */
export function closedList() {
  const list = loans()
    .filter(l => l.closed)
    .sort((a, b) => b.closed!.date.localeCompare(a.closed!.date));
  if (!list.length) return null;
  return card(
    el("h2", {}, T("Закрытые кредиты") + " · " + list.length),
    ...list.map(l => {
      const r = loanReport(l);
      return el(
        "div",
        {
          class: "item tap goal-row",
          onclick: () => {
            S.loan = l.id;
            late.draw();
          },
        },
        el("div", { class: "goal-icon" }, "✅"),
        el(
          "div",
          { class: "grow" },
          el("b", {}, l.name),
          el(
            "small",
            {},
            money(l.principal, l.cur) +
              " · " +
              T("закрыт {date}", { date: ru(l.closed!.date) }) +
              (r && r.spared.months > 0
                ? " · " + T("раньше срока на {n} мес.", { n: r.spared.months })
                : "") +
              (r && r.fact.fines
                ? " · " + T("штрафы {sum}", { sum: money(r.fact.fines, l.cur) })
                : "")
          )
        )
      );
    })
  );
}

/** Asks for the day the loan ended; warns when the records still show a debt. */
function closeForm(l: Loan) {
  const st = loanState(l),
    date = el("input", {
      type: "date",
      value: lastPaid(l),
      max: today,
      ariaLabel: T("Дата закрытия"),
    }),
    error = el("p", { class: "out", hidden: true, role: "alert" });
  sheet(
    T("Закрыть кредит") + " · " + l.name,
    el(
      "p",
      { class: "plan-note" },
      T(
        "Кредит уйдёт из активных, календаря и выбора в записях. График, платежи и итоги останутся; его можно вернуть."
      )
    ),
    repaid(l, st)
      ? null
      : el(
          "p",
          { class: "out" },
          st.owedFrom === "plan"
            ? T("По плану ещё осталось {sum}.", { sum: money(st.owed, l.cur) })
            : T("По записям ещё осталось {sum}. Проверьте, все ли платежи внесены.", {
                sum: money(st.owed, l.cur),
              })
        ),
    field(T("Дата закрытия"), date),
    error,
    el(
      "button",
      {
        type: "button",
        class: "main",
        onclick: () => {
          const why = closeLoan(l, date.value);
          if (why) {
            error.textContent = T(why);
            error.hidden = false;
            return;
          }
          save();
          closeSheet();
          late.draw();
          scrollTo(0, 0);
        },
      },
      T("Закрыть кредит")
    )
  );
}

/** A closed loan: what it cost against the contract, payment by payment. */
function closedScreen(v: HTMLElement, l: Loan) {
  const r = loanReport(l),
    sum = (n: number) => money(n, l.cur),
    diff = (n: number) => (n > 0 ? "+" : "") + sum(n);
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        el("h2", { class: "grow" }, l.name),
        el("span", { class: "plan-tag st-ok" }, "✓ " + T("Закрыт"))
      ),
      kv([
        [T("Сумма кредита"), sum(l.principal)],
        [T("Ставка"), pct(l.rateBp) + (l.rates.length ? " · " + T("плавающая") : "")],
        [T("Выдан"), ru(l.start)],
        [T("Закрыт"), ru(l.closed!.date)],
        [T("Срок по договору"), l.term + " " + T("мес.") + " · " + T("до ") + ru(maturity(l))],
      ]),
      el(
        "div",
        { class: "goal-actions" },
        el(
          "button",
          {
            class: "sec",
            onclick: () => {
              reopenLoan(l);
              save();
              late.draw();
            },
          },
          T("Вернуть в активные")
        ),
        el("button", { class: "sec", onclick: () => closeForm(l) }, T("Дата закрытия")),
        el("button", { class: "sec", onclick: () => loanForm(l) }, T("Условия")),
        deleteButton(l)
      )
    )
  );
  if (!r) return;
  const full_ = r.covered === r.due && r.due > 0,
    rows: [string, string, string, string][] = [
      [
        T("Тело"),
        sum(r.contract.principal),
        sum(r.fact.principal),
        diff(r.fact.principal - r.contract.principal),
      ],
      [
        l.fee || l.initialFee ? T("Проценты и комиссии") : T("Проценты"),
        sum(r.contract.interest),
        sum(r.fact.interest),
        diff(r.fact.interest - r.contract.interest),
      ],
      [T("Штрафы"), "—", sum(r.fact.fines), diff(r.fact.fines)],
      [T("Всего"), sum(r.contract.total), sum(r.fact.total), diff(r.fact.total - r.contract.total)],
      [
        T("Платежей"),
        String(r.contract.months),
        String(r.fact.months),
        String(r.fact.months - r.contract.months).replace("-", "−"),
      ],
      [T("Последний платёж"), ru(r.contract.last), ru(r.fact.last), ""],
    ];
  const facts: [string, string][] = [];
  if (r.spared.months > 0)
    facts.push([T("Закрыт раньше срока"), T("на {n} мес.", { n: r.spared.months })]);
  if (r.early)
    facts.push([T("Досрочные погашения"), sum(r.early) + " · " + T("раз: ") + r.earlyTimes]);
  facts.push([
    l.fee
      ? T("Сэкономлено на процентах и комиссиях, расчёт")
      : T("Сэкономлено на процентах, расчёт"),
    r.saved ? sum(r.saved) : "—",
  ]);
  if (full_)
    facts.push([
      T("Проценты по записям против договора"),
      r.fact.interest <= r.contract.interest
        ? T("меньше на {sum}", { sum: sum(r.contract.interest - r.fact.interest) })
        : T("больше на {sum}", { sum: sum(r.fact.interest - r.contract.interest) }),
    ]);
  facts.push(
    [T("Штрафы и пени"), r.fact.fines ? sum(r.fact.fines) : T("не отмечены")],
    [
      T("Позже даты платежа"),
      r.late
        ? T("платежей: {n}, самое большее на {d} дн.", { n: r.late, d: r.lateMost })
        : T("не было"),
    ]
  );
  if (r.missed) facts.push([T("Без записи о платеже"), String(r.missed)]);
  v.append(
    section(T("Итоги")),
    card(
      kv(facts),
      el(
        "div",
        { class: "table-scroll" },
        el(
          "table",
          { class: "plan-table report-sum" },
          el(
            "tr",
            {},
            ...["", T("По договору"), T("Оплачено"), T("Разница")].map(h => el("th", {}, h))
          ),
          ...rows.map(c =>
            el("tr", { class: c[0] === T("Всего") ? "sum" : "" }, ...c.map(x => el("td", {}, x)))
          )
        )
      ),
      ...[
        r.whole
          ? null
          : T(
              "Переводов на счёт долга в записях {fact} из {plan}: часть платежей могла быть не внесена, поэтому разница не полная.",
              { fact: sum(r.fact.principal), plan: sum(l.principal) }
            ),
        full_
          ? null
          : T(
              "Проценты записаны для {n} платежей из {m}. Экономия посчитана по графику, а не по записям.",
              { n: r.covered, m: r.due }
            ),
        T(
          "Расчёт экономии: график договора с вашими досрочными погашениями, до даты закрытия. Штраф отмечается при внесении платежа или в записи процентов."
        ),
      ]
        .filter(x => !!x)
        .map(x => el("small", { class: "plan-note" }, x))
    ),
    section(T("План и факт")),
    card(reportTable(l, r))
  );
  if (l.acc) paidSection(v, l, loanBook());
  interestSection(v, l, interestBook());
}
function reportTable(l: Loan, r: LoanReport) {
  const sum = (n: number) => (n ? money(n, l.cur) : "—"),
    total = (f: (x: LoanReport["rows"][0]) => number) => r.rows.reduce((s, x) => s + f(x), 0),
    fines = r.fact.fines > 0,
    line = (cls: string, ...c: string[]) =>
      el("tr", { class: cls }, ...c.map(x => el("td", {}, x)));
  return el(
    "div",
    { class: "table-scroll" },
    el(
      "table",
      { class: "plan-table report-table" },
      el(
        "tr",
        {},
        ...[
          T("№"),
          T("Дата"),
          T("Тело, план"),
          T("Тело, факт"),
          T("Проценты, план"),
          T("Проценты, факт"),
          ...(fines ? [T("Штраф")] : []),
          T("Оплачено"),
        ].map(h => el("th", {}, h))
      ),
      ...r.rows.map(x =>
        line(
          x.missed ? "st-missed" : x.late || x.fact.fine ? "st-less" : "",
          String(x.n),
          ru(x.date),
          sum(x.plan.principal),
          sum(x.fact.principal),
          sum(x.plan.interest),
          sum(x.fact.interest),
          ...(fines ? [sum(x.fact.fine)] : []),
          x.paidOn
            ? ru(x.paidOn) + (x.late ? " · " + T("+{d} дн.", { d: x.late }) : "")
            : x.missed
              ? T("нет записи")
              : "—"
        )
      ),
      line(
        "sum",
        "",
        T("Итого"),
        sum(total(x => x.plan.principal)),
        sum(total(x => x.fact.principal)),
        sum(total(x => x.plan.interest)),
        sum(total(x => x.fact.interest)),
        ...(fines ? [sum(r.fact.fines)] : []),
        ""
      ),
      r.spared.months
        ? line(
            "past",
            "+" + r.spared.months,
            T("не понадобились"),
            sum(r.spared.principal),
            "—",
            sum(r.spared.interest),
            "—",
            ...(fines ? ["—"] : []),
            ""
          )
        : ""
    )
  );
}
const deleteButton = (l: Loan) =>
  el(
    "button",
    {
      class: "sec out",
      onclick: () =>
        confirmBox(
          T("Удалить кредит «{name}» со сценариями? Записи и счета не изменятся.", {
            name: l.name,
          }),
          () => {
            deleteLoan(l);
            S.loan = "";
            save();
            late.draw();
          }
        ),
    },
    T("Удалить")
  );

function loanScreen(v: HTMLElement, l: Loan) {
  if (l.closed) return closedScreen(v, l);
  const bal = balances(),
    book = loanBook(),
    st = loanState(l, bal, book),
    plan = st.plan,
    year = today.slice(0, 4),
    ints = interestBook(),
    paid = interestPaid(l, year, ints);
  const rows: [string, string][] = [
    [T("Сумма кредита"), money(l.principal, l.cur)],
    [
      T("Ставка"),
      (l.rates.length
        ? T("сейчас ") + pct(rateOn(l, today)) + " · " + T("плавающая")
        : pct(l.rateBp)) +
        " · " +
        kindName(l.kind),
    ],
    [T("Срок по договору"), l.term + " " + T("мес.") + " · " + T("до ") + ru(maturity(l))],
    [
      st.owedFrom === "account"
        ? T("Долг по счёту сейчас")
        : st.owedFrom === "records"
          ? T("Долг по записям сейчас")
          : T("Долг по плану сейчас"),
      money(st.owed, l.cur),
    ],
  ];
  if (st.next)
    rows.push([T("Следующий платёж"), ru(st.next.date) + " · " + money(st.next.total, l.cur)]);
  if (plan) {
    const ahead = plan.rows.filter(r => r.date >= today);
    rows.push(
      [T("Погашение по плану"), ru(plan.last)],
      [T("Проценты по плану, всего"), money(plan.interest, l.cur)],
      [
        T("Проценты впереди"),
        money(
          ahead.reduce((s, r) => s + r.interest, 0),
          l.cur
        ),
      ],
      [T("Всего выплатить"), money(plan.total, l.cur)],
      [T("Средний платёж"), money(plan.average, l.cur)]
    );
    if (l.fee || l.initialFee) rows.push([T("Комиссии"), money(plan.fees, l.cur)]);
  }
  if (paid !== null) rows.push([T("Уплачено процентов в {year}", { year }), money(paid, l.cur)]);
  const last = l.recon[l.recon.length - 1],
    done = repaid(l, st);
  if (done)
    v.append(
      card(
        el("b", {}, "✓ " + T("Похоже, кредит выплачен")),
        el(
          "p",
          { class: "plan-note" },
          T("Закройте его: появятся итоги, сколько вышло на самом деле и что удалось сэкономить.")
        ),
        el("button", { class: "main", onclick: () => closeForm(l) }, T("Закрыть кредит"))
      )
    );
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        el("h2", { class: "grow" }, l.name),
        el("span", { class: "plan-tag" }, T("Оценка"))
      ),
      kv(rows),
      st.error
        ? el("p", { class: "out" }, T("Не удалось рассчитать график: проверьте условия."))
        : null,
      !plan && !st.error ? el("p", {}, T("По последней сверке кредит погашен.")) : null,
      last
        ? el(
            "small",
            { class: "plan-note" },
            T("График пересчитан от остатка {sum} на {date}.", {
              sum: money(last.balance, l.cur),
              date: ru(last.date),
            })
          )
        : null,
      assumptions(),
      el(
        "button",
        { class: "main", onclick: () => late.loanPaySheet({ loan: l.id }) },
        T("Внести платёж")
      ),
      el(
        "div",
        { class: "goal-actions" },
        el("button", { class: "sec", onclick: () => loanForm(l) }, T("Изменить")),
        el(
          "button",
          {
            class: "sec",
            onclick: () => reconcileForm(l, st.owedFrom === "account" ? st.owed : null),
          },
          T("Сверить с фактом")
        ),
        done
          ? null
          : el("button", { class: "sec", onclick: () => closeForm(l) }, T("Закрыть кредит")),
        deleteButton(l)
      )
    )
  );
  if (l.acc) paidSection(v, l, book);
  interestSection(v, l, ints);
  if (!plan) {
    /* repaid or impossible to work out: the scenarios can still be deleted */
    if (l.scenarios.length) v.append(section(T("Сценарии")), card(...scenarioList(l)));
    return;
  }
  v.append(section(T("График платежей")), card(scheduleChart(plan, l.cur), scheduleTable(l, plan)));
  scenariosSection(v, l);
}

const PAID_SIGN: Record<PaidInstallment["status"], [string, string]> = {
  ok: ["✓", N("По графику")],
  less: ["↓", N("Меньше графика")],
  more: ["↑", N("Больше графика")],
  missed: ["!", N("Платежа нет")],
  ahead: ["○", N("Впереди")],
};

/** Transfers to the loan account next to the schedule: what was paid, what is missing, what repaid early. */
function paidSection(v: HTMLElement, l: Loan, book: LoanBook) {
  const rows = paidSchedule(l, book),
    shared = loans().filter(x => x.acc === l.acc).length > 1,
    loose = book.loose.filter(x => x.to === l.acc),
    all = !!S.loanPaidAll,
    shown = all ? rows : rows.slice(-8),
    count = (st: PaidInstallment["status"]) => rows.filter(r => r.status === st).length,
    early = rows.reduce((a, r) => a + r.early, 0);
  v.append(section(T("Платежи по записям")));
  const box = card(
    el(
      "small",
      { class: "plan-note" },
      T(
        "Переводы на счёт «{acc}» сверяются с графиком: тело долга по плану и что пришло. Проценты — ниже, отдельно.",
        { acc: aname(l.acc!) }
      ) +
        (shared
          ? " " +
            T(
              "На этом счёте несколько кредитов: перевод относится к тому, чей платёж ближе по дате и сумме; это можно поменять."
            )
          : "")
    )
  );
  if (!rows.length) {
    box.append(el("small", {}, T("Переводов на этот счёт после выдачи кредита нет.")));
  } else {
    box.append(
      ...[
        el(
          "div",
          { class: "paid-sum" },
          ...(
            [
              ["ok", count("ok")],
              ["less", count("less")],
              ["more", count("more")],
              ["missed", count("missed")],
            ] as const
          ).map(([st, n]) =>
            el(
              "div",
              { class: "paid-tile st-" + st },
              el("b", {}, PAID_SIGN[st][0] + " " + n),
              el("small", {}, T(PAID_SIGN[st][1]))
            )
          )
        ),
        early
          ? el(
              "p",
              { class: "paid-early" },
              "⚡ " + T("Досрочно погашено: {sum}", { sum: money(early, l.cur) })
            )
          : null,
        el(
          "div",
          { class: "table-scroll" },
          el(
            "table",
            { class: "plan-table paid-table" },
            el(
              "tr",
              {},
              ...[
                T("№"),
                l.due === "by" ? T("Оплатить до") : T("Дата"),
                T("План"),
                T("Факт"),
                "",
              ].map(h => el("th", {}, h))
            ),
            ...shown.map(r =>
              el(
                "tr",
                { class: "tap st-" + r.status, onclick: () => paidSheet(l, r) },
                el("td", {}, String(r.n)),
                el("td", {}, ru(r.date)),
                el("td", {}, money(r.planned, l.cur)),
                el(
                  "td",
                  {},
                  r.payments.length ? money(r.paid, l.cur) : "—",
                  r.early ? el("small", { class: "paid-x" }, "⚡ +" + money(r.early, l.cur)) : null
                ),
                el(
                  "td",
                  {
                    class: "paid-sig",
                    title: T(PAID_SIGN[r.status][1]),
                    ariaLabel: T(PAID_SIGN[r.status][1]),
                  },
                  PAID_SIGN[r.status][0]
                )
              )
            )
          )
        ),
        rows.length > 8
          ? el(
              "button",
              {
                class: "sec",
                onclick: () => {
                  S.loanPaidAll = !all;
                  late.draw();
                },
              },
              all ? T("Последние 8") : T("Все платежи") + " · " + rows.length
            )
          : null,
      ].filter((x): x is HTMLElement => !!x)
    );
  }
  if (loose.length)
    box.append(
      el("b", {}, T("Переводы без кредита")),
      el(
        "small",
        { class: "plan-note" },
        T(
          "Переводы на счёт кредита, которые приложение не смогло отнести к платежу. Примените их к кредиту или отклоните."
        )
      ),
      ...loose.map(x => looseLine(l, x))
    );
  const rejected = book.rejected.filter(x => x.to === l.acc);
  if (rejected.length)
    box.append(
      el(
        "details",
        {},
        el("summary", {}, T("Отклонённые переводы") + " · " + rejected.length),
        ...rejected.map(x => looseLine(l, x, true))
      )
    );
  v.append(box);
}

/** Interest expenses of this loan, by the records; what cannot be told apart waits for the user. */
function interestSection(v: HTMLElement, l: Loan, book: LoanBook) {
  const mine = [...(book.by.get(l.id) || [])].sort((a, b) => b.tx.date.localeCompare(a.tx.date)),
    shared = interestLoans(l.cat).length > 1,
    all = !!S.loanIntAll;
  if (!l.cat && !mine.length) return;
  v.append(section(T("Проценты по записям")));
  const box = card(
    el(
      "small",
      { class: "plan-note" },
      (l.cat && C[l.cat] ? T("Расходы в категории «{cat}».", { cat: full(l.cat) }) : "") +
        (shared
          ? " " +
            T(
              "Она общая для нескольких кредитов: запись относится к отмеченному в ней кредиту, без отметки — к тому, чьи проценты по графику ближе. Нажмите запись, чтобы поменять."
            )
          : "")
    )
  );
  const of = (fine: boolean) =>
    mine.filter(p => !!p.fine === fine).reduce((s, p) => s + p.amount, 0);
  if (!mine.length) box.append(el("small", {}, T("Записей пока нет.")));
  else
    box.append(
      kv([
        [T("За всё время"), money(of(false), l.cur)],
        ...(of(true) ? ([[T("Штрафы и пени"), money(of(true), l.cur)]] as [string, string][]) : []),
        [T("Записей"), String(mine.length)],
      ]),
      ...(all ? mine : mine.slice(0, 6)).map(p =>
        el(
          "div",
          { class: "item tap row int-row", onclick: () => interestSheet(l, p) },
          el(
            "div",
            { class: "grow" },
            el("b", {}, ru(p.tx.date)),
            el(
              "small",
              {},
              aname(p.tx.acc) +
                (p.tx.note ? " · " + p.tx.note : "") +
                (p.fine ? " · " + T("штраф") : "") +
                (p.how === "auto" ? " · " + T("определено по графику") : "")
            )
          ),
          el("b", {}, money(p.amount, l.cur))
        )
      )
    );
  if (mine.length > 6)
    box.append(
      el(
        "button",
        {
          class: "sec",
          onclick: () => {
            S.loanIntAll = !all;
            late.draw();
          },
        },
        all ? T("Последние 6") : T("Все записи") + " · " + mine.length
      )
    );
  const theirs = (x: Tx) => interestLoans(x.cat).includes(l),
    rejected = book.rejected.filter(theirs);
  if (rejected.length)
    box.append(
      el(
        "details",
        {},
        el("summary", {}, T("Не относятся к кредитам") + " · " + rejected.length),
        ...rejected
          .slice(-30)
          .reverse()
          .map(x => looseLine(l, x, true))
      )
    );
  v.append(box);
  const loose = looseInterest(book, theirs);
  if (loose) v.append(loose);
}
/** Interest that could be of several loans. */
export function looseInterest(book: LoanBook, only: (x: Tx) => boolean = () => true) {
  const l = book.loose.filter(only).reverse();
  if (!l.length) return null;
  return card(
    el("h2", {}, T("Проценты без кредита") + " · " + l.length),
    el(
      "small",
      { class: "plan-note" },
      T("Сумма не похожа на график ни одного кредита или похожа на несколько. Выберите кредит.")
    ),
    ...l.slice(0, 20).map(x => looseLine(interestLoans(x.cat)[0], x))
  );
}
/** One interest record: whose it is. */
function interestSheet(l: Loan, p: LoanPayment) {
  sheet(T("Проценты") + " · " + l.name, txLine(l, p.tx, p));
}

/** The loans a record could belong to: of the same debt account or the same interest category. */
const rivals = (l: Loan, x: Tx) =>
  x.type === EXP ? interestLoans(x.cat) : loans().filter(o => o.acc === l.acc);
/** A transfer or interest no loan took: apply it to a loan of the account or turn it down (and back). */
function looseLine(l: Loan, x: Tx, rejected = false) {
  const mine = rivals(l, x),
    go = (fn: () => void) => () => {
      fn();
      save();
      late.draw();
    };
  return el(
    "div",
    { class: "paid-tx" },
    el(
      "div",
      { class: "row" },
      el(
        "div",
        { class: "grow" },
        el("b", {}, ru(x.date)),
        el("small", {}, T("со счёта ") + aname(x.acc) + (x.note ? " · " + x.note : ""))
      ),
      el("b", {}, x.type === EXP ? money(interestIn(l, x), l.cur) : money(paidIn(l, x), l.cur))
    ),
    el(
      "div",
      { class: "goal-actions" },
      ...mine.map(o =>
        el(
          "button",
          { class: "main", onclick: go(() => markPayment(o, x.id, "own")) },
          mine.length > 1 ? T("Применить: «{name}»", { name: o.name }) : T("Применить")
        )
      ),
      rejected
        ? null
        : el(
            "button",
            {
              class: "sec out",
              onclick: go(() => mine.forEach(o => markPayment(o, x.id, "not"))),
            },
            T("Отклонить")
          )
    )
  );
}

/** One transfer with what can be said about it. */
function txLine(l: Loan, x: Tx, p: LoanPayment | null, done?: () => void) {
  const others = rivals(l, x).filter(o => o !== l),
    redo = () => {
      save();
      done ? done() : closeSheet();
      late.draw();
    },
    act = (name: string, fn: () => void, cls = "sec") =>
      el("button", { type: "button", class: cls, onclick: fn }, name);
  return el(
    "div",
    { class: "paid-tx" },
    el(
      "div",
      { class: "row" },
      el(
        "div",
        { class: "grow" },
        el("b", {}, ru(x.date)),
        el("small", {}, T("со счёта ") + aname(x.acc) + (x.note ? " · " + x.note : ""))
      ),
      el("b", {}, money(p ? p.amount : (x.toAmt ?? x.amt), l.cur))
    ),
    p?.early
      ? el(
          "small",
          { class: "paid-x" },
          "⚡ " + T("досрочное погашение: {sum}", { sum: money(p.early, l.cur) })
        )
      : null,
    el(
      "div",
      { class: "goal-actions" },
      !p
        ? act(T("Это платёж «{name}»", { name: l.name }), () => {
            markPayment(l, x.id, "own");
            redo();
          })
        : x.type === EXP
          ? act(p.fine ? T("Это проценты") : T("Это штраф или пеня"), () => {
              delete l.marks[x.id];
              markPayment(l, x.id, p.fine ? "own" : "fine");
              redo();
            })
          : l.earlyStrategy === "ahead"
            ? null
            : p.early
              ? act(T("Обычный платёж"), () => {
                  markPayment(l, x.id, "own");
                  redo();
                })
              : act(T("Всё — досрочно"), () => {
                  markPayment(l, x.id, "early");
                  redo();
                }),
      p && !p.fine
        ? act(T("Разделить: тело, досрочно, проценты"), () => late.loanPaySheet({ record: x }))
        : null,
      ...others.map(o =>
        act(T("Это «{name}»", { name: o.name }), () => {
          markPayment(o, x.id, "own");
          markPayment(l, x.id, "not");
          redo();
        })
      ),
      p
        ? act(
            x.type === EXP
              ? T("Не проценты по кредиту")
              : others.length
                ? T("Не этот кредит")
                : T("Не платёж по кредиту"),
            () => {
              /* interest is turned down for every loan of the category: another one has its own button */
              if (x.type === EXP) setTxLoan(x, "", false);
              markPayment(l, x.id, "not");
              redo();
            },
            "sec out"
          )
        : null,
      act(
        T("Открыть запись"),
        () => {
          closeSheet();
          late.openEntry(x);
        },
        "sec"
      )
    )
  );
}

/** One payment of the schedule: the transfers that made it and what to do about a difference. */
function paidSheet(l: Loan, r: PaidInstallment) {
  const excess = r.paid - r.planned,
    biggest = [...r.payments].sort((a, b) => b.amount - a.amount)[0];
  sheet(
    T("Платёж №{n}", { n: r.n }) + " · " + ru(r.date),
    el(
      "span",
      { class: "plan-tag st-" + r.status },
      PAID_SIGN[r.status][0] + " " + T(PAID_SIGN[r.status][1])
    ),
    kv([
      [T("Тело долга по графику"), money(r.planned, l.cur)],
      [T("Пришло на счёт"), money(r.paid + r.early, l.cur)],
      ...(r.early ? ([[T("Из них досрочно"), money(r.early, l.cur)]] as [string, string][]) : []),
      [T("Разница с графиком"), (excess > 0 ? "+" : "") + money(excess, l.cur)],
    ]),
    r.status === "more" && biggest
      ? el(
          "button",
          {
            class: "main",
            onclick: () => {
              markPayment(
                l,
                biggest.tx.id,
                "early",
                Math.min(biggest.amount, biggest.early + excess)
              );
              save();
              closeSheet();
              late.draw();
            },
          },
          T("Отметить {sum} как досрочное погашение", { sum: money(excess, l.cur) })
        )
      : null,
    r.status === "more"
      ? el(
          "small",
          { class: "plan-note" },
          T(
            "Досрочное погашение уменьшает долг сверх графика; график дальше пересчитывается: {how}.",
            {
              how: l.earlyStrategy === "payment" ? T("уменьшается платёж") : T("сокращается срок"),
            }
          )
        )
      : null,
    r.status === "missed"
      ? el(
          "small",
          { class: "plan-note" },
          T(
            "Перевода около этой даты нет. Если платёж был, но записан на другой счёт или ещё не внесён, добавьте запись."
          )
        )
      : null,
    ...r.payments.map(p => txLine(l, p.tx, p))
  );
}

function scheduleTable(l: Loan, plan: Schedule) {
  const all = !!S.loanAll,
    from = Math.max(
      0,
      plan.rows.findIndex(r => r.date >= today)
    ),
    shown = all ? plan.rows : plan.rows.slice(Math.max(0, from - 1), from + 12),
    floating = l.rates.length > 0,
    head = [
      T("№"),
      T("Дата"),
      ...(floating ? [T("Ставка")] : []),
      T("Платёж"),
      T("Тело"),
      T("Проценты"),
      T("Остаток"),
    ];
  return el(
    "div",
    {},
    el(
      "div",
      { class: "table-scroll" },
      el(
        "table",
        { class: "plan-table" },
        el("tr", {}, ...head.map(h => el("th", {}, h))),
        ...shown.map(r =>
          el(
            "tr",
            {
              class: "tap" + (r.date < today ? " past" : ""),
              onclick: () => installmentSheet(l, r),
            },
            el("td", {}, String(r.n)),
            el("td", {}, ru(r.date)),
            floating ? el("td", {}, pct(r.rateBp)) : null,
            el("td", {}, money(r.total, l.cur)),
            el("td", {}, money(r.principal + r.extra, l.cur)),
            el("td", {}, money(r.interest, l.cur)),
            el("td", {}, money(r.end, l.cur))
          )
        )
      )
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          S.loanAll = !all;
          late.draw();
        },
      },
      all ? T("Ближайшие 12 платежей") : T("Весь график") + " · " + plan.rows.length
    )
  );
}

function installmentSheet(l: Loan, r: Installment) {
  const actual = r.date <= today ? actualIn(l, r.date.slice(0, 7)) : null;
  sheet(
    T("Платёж №{n}", { n: r.n }) + " · " + ru(r.date),
    el("span", { class: "plan-tag" }, r.date < today ? T("Плановый, прошёл") : T("Плановый")),
    kv([
      [T("Долг до платежа"), money(r.begin, l.cur)],
      [T("Ставка периода"), pct(r.rateBp)],
      [T("Тело"), money(r.principal, l.cur)],
      [T("Проценты"), money(r.interest, l.cur)],
      ...(r.extra ? ([[T("Доплата"), money(r.extra, l.cur)]] as [string, string][]) : []),
      ...(r.fee ? ([[T("Комиссия"), money(r.fee, l.cur)]] as [string, string][]) : []),
      [T("Всего"), money(r.total, l.cur)],
      [T("Долг после"), money(r.end, l.cur)],
    ]),
    actual
      ? el(
          "div",
          {},
          el("b", {}, T("По записям за этот месяц")),
          kv([
            [T("Переводы на счёт долга"), money(actual.principal, l.cur)],
            [T("Расходы на проценты"), l.cat ? money(actual.interest, l.cur) : "—"],
          ]),
          el(
            "small",
            { class: "plan-note" },
            T(
              "Записи не меняются. Если остаток долга разошёлся с планом, нажмите «Сверить с фактом»."
            )
          )
        )
      : l.acc
        ? null
        : el(
            "small",
            { class: "plan-note" },
            T("Привяжите счёт долга, чтобы видеть фактические платежи.")
          )
  );
}

/** Sets the real principal owed; the plan from then on starts from it. */
function reconcileForm(l: Loan, fromAccount: number | null) {
  const owed = el("input", {
      placeholder: T("Остаток долга"),
      inputMode: "decimal",
      value: fromAccount !== null ? String(fromAccount / 100) : "",
      ariaLabel: T("Остаток долга"),
    }),
    date = el("input", { type: "date", value: today, max: today, ariaLabel: T("Дата") }),
    error = el("p", { class: "out", hidden: true, role: "alert" });
  const st = loanState(l);
  sheet(
    T("Сверить с фактом"),
    el(
      "small",
      { class: "plan-note" },
      T(
        "Укажите, сколько тела долга осталось на дату (по выписке банка). График дальше пойдёт от этой суммы; прежние сверки сохраняются, записи не меняются."
      )
    ),
    fromAccount !== null
      ? el("small", {}, T("По счёту долга сейчас: ") + money(fromAccount, l.cur))
      : null,
    st.owedFrom === "plan" ? el("small", {}, T("По плану сейчас: ") + money(st.owed, l.cur)) : null,
    st.owedFrom === "records"
      ? el("small", {}, T("По записям сейчас: ") + money(st.owed, l.cur))
      : null,
    owed,
    date,
    error,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const k = parseAmount(owed.value),
            why = isNaN(k)
              ? N("Введите сумму")
              : reconcile(
                  l,
                  k,
                  date.value,
                  fromAccount !== null && k === fromAccount ? "account" : "typed"
                );
          if (why) {
            error.textContent = T(why);
            error.hidden = false;
            return;
          }
          save();
          closeSheet();
          late.draw();
        },
      },
      T("Сохранить")
    ),
    l.recon.length
      ? el(
          "details",
          { open: true },
          el("summary", {}, T("Сверки") + " · " + l.recon.length),
          el(
            "small",
            { class: "plan-note" },
            T(
              "Удалите ошибочную сверку — график пересчитается от предыдущей, а без сверок пойдёт по договору (долг — по счёту кредита)."
            )
          ),
          ...[...l.recon].reverse().map((r, i) =>
            el(
              "div",
              { class: "row item" },
              el(
                "div",
                { class: "grow" },
                ru(r.date),
                el(
                  "small",
                  {},
                  (i === 0 ? T("действует") + " · " : "") +
                    (r.from === "account" ? T("по счёту") : T("введено вручную"))
                )
              ),
              el("b", {}, money(r.balance, l.cur)),
              el(
                "button",
                {
                  type: "button",
                  class: "line-x",
                  ariaLabel: T("Удалить сверку") + " " + ru(r.date),
                  onclick: () =>
                    confirmBox(T("Удалить сверку от {date}?", { date: ru(r.date) }), () => {
                      dropRecon(l, r);
                      save();
                      late.draw();
                      const st2 = loanState(l);
                      reconcileForm(l, st2.owedFrom === "account" ? st2.owed : null);
                    }),
                },
                "✕"
              )
            )
          )
        )
      : null
  );
}

/** The scenarios by name, each with a way to change and to delete it. */
const scenarioList = (l: Loan) =>
  l.scenarios.map(s =>
    el(
      "div",
      { class: "row item scen-row" },
      el("div", { class: "grow" }, s.name, el("small", {}, " " + strategyName(s.strategy))),
      el(
        "button",
        {
          type: "button",
          class: "link",
          ariaLabel: T("Изменить") + ": " + s.name,
          onclick: () => scenarioForm(l, s),
        },
        T("Изменить")
      ),
      el(
        "button",
        {
          type: "button",
          class: "link out",
          ariaLabel: T("Удалить сценарий") + ": " + s.name,
          onclick: () => askDeleteScenario(l, s),
        },
        T("Удалить")
      )
    )
  );
const askDeleteScenario = (l: Loan, s: Scenario) =>
  confirmBox(T("Удалить сценарий «{name}»?", { name: s.name }), () => {
    deleteScenario(l, s.id);
    save();
    closeSheet();
    late.draw();
  });
function scenariosSection(v: HTMLElement, l: Loan) {
  v.append(section(T("Досрочное погашение")));
  let cmp;
  try {
    cmp = loanComparison(l);
  } catch {
    return v.append(
      card(
        el("p", { class: "out" }, T("Не удалось рассчитать сценарии: проверьте доплаты.")),
        ...scenarioList(l)
      )
    );
  }
  const base = cmp[0].schedule,
    add = el("button", { class: "main", onclick: () => scenarioForm(l) }, T("＋ Сценарий"));
  if (!l.scenarios.length) {
    v.append(
      card(
        el(
          "p",
          {},
          T(
            "Сравните варианты: доплата каждый месяц, разовые взносы, уменьшение платежа или срока."
          )
        ),
        el(
          "div",
          { class: "goal-actions" },
          ...[10000, 30000, 50000].map(k =>
            el(
              "button",
              {
                class: "sec",
                onclick: () => {
                  saveScenario(l, {
                    name: "+" + money(k, l.cur) + " " + T("в месяц"),
                    strategy: "term",
                    regular: [{ from: today.slice(0, 7), amount: k }],
                    once: [],
                    rates: [],
                  });
                  save();
                  late.draw();
                },
              },
              "+" + money(k, l.cur) + " " + T("в месяц")
            )
          ),
          el(
            "button",
            {
              class: "sec",
              onclick: () => {
                const next = new Date(+today.slice(0, 4), +today.slice(5, 7), 1),
                  month = next.getFullYear() + "-" + String(next.getMonth() + 1).padStart(2, "0");
                saveScenario(l, {
                  name: T("Ставка +2 п.п."),
                  strategy: "payment",
                  regular: [],
                  once: [],
                  rates: [{ from: month, rateBp: rateOn(l, today) + 200 }],
                });
                save();
                late.draw();
              },
            },
            T("Если ставка вырастет на 2 п.п.")
          )
        ),
        add
      )
    );
    return;
  }
  const extraOf = (s: Schedule) => s.extra,
    head = [
      T("Сценарий"),
      T("Платёж"),
      T("Проценты"),
      T("Сэкономлено"),
      T("Погашение"),
      T("Платежей меньше"),
      T("На 1 доплаты"),
    ];
  const rows = cmp.map((c, i) => {
    const s: Scenario | undefined = l.scenarios[i - 1],
      firstWithExtra = c.schedule.rows.find(r => r.extra > 0),
      after = firstWithExtra
        ? c.schedule.rows[firstWithExtra.n] || firstWithExtra
        : c.schedule.rows.find(r => r.date >= today) || c.schedule.rows[0];
    return el(
      "tr",
      { class: s ? "tap" : "", onclick: s ? () => scenarioForm(l, s) : null },
      el("td", {}, s ? s.name + " · " + strategyName(s.strategy) : T("Без доплат")),
      el("td", {}, money(after.payment + after.fee, l.cur)),
      el("td", {}, money(c.schedule.interest, l.cur)),
      el("td", {}, s ? money(c.interestSaved, l.cur) : "—"),
      el("td", {}, ru(c.schedule.last)),
      el("td", {}, s ? String(c.saved) : "—"),
      el(
        "td",
        {},
        s && extraOf(c.schedule) ? (c.interestSaved / extraOf(c.schedule)).toFixed(2) : "—"
      )
    );
  });
  const c = el("canvas"),
    box = el("div", { class: "box", style: "height:220px" }, c);
  setTimeout(() => {
    if (!c.isConnected || !window.Chart) return;
    charts.push(
      new Chart(c, {
        type: "bar",
        data: {
          labels: cmp.map((x, i) => (i ? l.scenarios[i - 1].name : T("Без доплат"))),
          datasets: [
            {
              label: T("Проценты"),
              data: cmp.map(x => x.schedule.interest / 100),
              backgroundColor: "#f08a6b",
            },
            {
              label: T("Сэкономлено"),
              data: cmp.map(x => x.interestSaved / 100),
              backgroundColor: "#2eb47d",
            },
          ],
        },
        options: {
          maintainAspectRatio: false,
          animation: false,
          plugins: { legend: { labels: { boxWidth: 10 } } },
        },
      })
    );
  });
  v.append(
    card(
      el(
        "div",
        { class: "table-scroll" },
        el(
          "table",
          { class: "plan-table" },
          el("tr", {}, ...head.map(h => el("th", {}, h))),
          ...rows
        )
      ),
      ...scenarioList(l),
      box,
      el(
        "small",
        { class: "plan-note" },
        T(
          "«На 1 доплаты» — сколько процентов экономит каждая единица доплаты: так видно, где отдача от доплаты падает. Платёж — первый после начала доплат. Это моделирование, а не предложение банка."
        )
      ),
      el(
        "small",
        { class: "plan-note" },
        T("Без доплат: проценты {sum}, погашение {date}.", {
          sum: money(base.interest, l.cur),
          date: ru(base.last),
        })
      ),
      add
    )
  );
}

/** Creating or changing a scenario: strategy, regular extra payments (with changes), one-off ones. */
function scenarioForm(l: Loan, s?: Scenario) {
  let strategy = s?.strategy || "term";
  const name = el("input", {
      placeholder: T("Название"),
      value: s?.name || "",
      maxLength: 60,
      ariaLabel: T("Название"),
    }),
    error = el("p", { class: "out", hidden: true, role: "alert" }),
    regular = el("div", {}),
    once = el("div", {}),
    rates = rateLines("month", s?.rates || []);
  const line = (box: HTMLElement, month: string, amount: number | null) => {
    const m = el("input", { type: "month", value: month, ariaLabel: T("С месяца") }),
      a = el("input", {
        placeholder: T("Сумма"),
        inputMode: "decimal",
        value: amount === null ? "" : String(amount / 100),
        ariaLabel: T("Сумма"),
      });
    const row = el(
      "div",
      { class: "row scenario-line" },
      m,
      a,
      el(
        "button",
        { type: "button", class: "line-x", ariaLabel: T("Удалить"), onclick: () => row.remove() },
        "✕"
      )
    );
    box.append(row);
  };
  (s?.regular || []).forEach(r => line(regular, r.from, r.amount));
  (s?.once || []).forEach(o => line(once, o.month, o.amount));
  if (!s) line(regular, today.slice(0, 7), null);
  const read = (box: HTMLElement) =>
    [...box.querySelectorAll(".scenario-line")].map(r => {
      const [m, a] = r.querySelectorAll("input");
      return { month: m.value, amount: parseAmount(a.value) };
    });
  sheet(
    s ? T("Сценарий") : T("Новый сценарий"),
    name,
    el("small", {}, T("После доплаты")),
    select(
      strategy,
      [
        ["term", T("Сократить срок: платёж прежний, кредит закончится раньше")],
        ["payment", T("Уменьшить платёж: срок прежний, платёж меньше")],
        ["ahead", T("В счёт следующих платежей: их тело уже оплачено")],
      ],
      x => (strategy = strategyOf(x))
    ),
    el("b", {}, T("Каждый месяц")),
    el(
      "small",
      { class: "plan-note" },
      T(
        "Доплата с выбранного месяца. Новая строка меняет сумму с её месяца, 0 — прекращает доплаты."
      )
    ),
    regular,
    el(
      "button",
      { type: "button", class: "sec", onclick: () => line(regular, today.slice(0, 7), null) },
      T("＋ Изменение доплаты")
    ),
    el("b", {}, T("Если изменится ставка")),
    el(
      "small",
      { class: "plan-note" },
      T(
        "Что будет, если ставка станет другой с выбранного месяца: известные изменения после него не учитываются."
      )
    ),
    rates.box,
    el(
      "button",
      { type: "button", class: "sec", onclick: () => rates.add(today.slice(0, 7), null) },
      T("＋ Изменение ставки")
    ),
    el("b", {}, T("Разовые доплаты")),
    once,
    el(
      "button",
      { type: "button", class: "sec", onclick: () => line(once, today.slice(0, 7), null) },
      T("＋ Разовая доплата")
    ),
    error,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const input: ScenarioInput = {
              name: name.value,
              strategy,
              regular: read(regular).map(x => ({ from: x.month, amount: x.amount })),
              once: read(once),
              rates: rates.read(),
            },
            problems = checkScenario(input);
          if (problems.length) {
            error.textContent = problems.map(x => T(x)).join(". ");
            error.hidden = false;
            return;
          }
          saveScenario(loanById(l.id) || l, input, s?.id);
          save();
          closeSheet();
          late.draw();
        },
      },
      T("Сохранить")
    ),
    s
      ? el(
          "button",
          {
            class: "sec out",
            onclick: () => askDeleteScenario(l, s),
          },
          T("Удалить сценарий")
        )
      : null
  );
}

/** Creating or changing a loan. */
export function loanForm(l?: Loan) {
  const debt = db.loan || {};
  const f = {
    name: el("input", {
      placeholder: T("Название"),
      value: l?.name || "",
      maxLength: 60,
      ariaLabel: T("Название"),
    }),
    principal: el("input", {
      placeholder: T("Сумма кредита"),
      inputMode: "decimal",
      value: l ? String(l.principal / 100) : "",
      ariaLabel: T("Сумма кредита"),
    }),
    rate: el("input", {
      placeholder: T("Ставка, % годовых"),
      inputMode: "decimal",
      value: l ? String(l.rateBp / 100) : "",
      ariaLabel: T("Ставка, % годовых"),
    }),
    term: el("input", {
      placeholder: T("Срок, месяцев"),
      inputMode: "numeric",
      value: l ? String(l.term) : "",
      ariaLabel: T("Срок, месяцев"),
    }),
    start: el("input", { type: "date", value: l?.start || today, ariaLabel: T("Дата выдачи") }),
    first: el("input", { type: "date", value: l?.first || "", ariaLabel: T("Первый платёж") }),
    day: el("input", {
      placeholder: T("День платежа"),
      inputMode: "numeric",
      value: l ? String(l.day) : "",
      ariaLabel: T("День платежа"),
    }),
    fee: el("input", {
      placeholder: "0",
      inputMode: "decimal",
      value: l?.fee ? String(l.fee / 100) : "",
      ariaLabel: T("Комиссия с каждого платежа"),
    }),
    initialFee: el("input", {
      placeholder: "0",
      inputMode: "decimal",
      value: l?.initialFee ? String(l.initialFee / 100) : "",
      ariaLabel: T("Разовая комиссия при выдаче"),
    }),
  };
  const end = el("small", { class: "plan-note" }),
    changes = rateLines("date", l?.rates || []);
  let early = strategyOf(l?.earlyStrategy || "");
  let due: "day" | "by" = l?.due === "by" ? "by" : "day",
    remind = l?.remind ?? 1;
  let kind = l?.kind || "annuity",
    cur = l?.cur || "BYN",
    acc = l?.acc ?? (debt.accs && debt.accs[0]) ?? "",
    cat = l?.cat ?? (debt.cat && C[debt.cat] ? debt.cat : "");
  const showEnd = () => {
    const n = +f.term.value,
      first = f.first.value;
    end.textContent =
      n > 0 && n <= 600 && first
        ? T("Последний платёж: ") +
          ru(maturity({ first, term: n, day: +f.day.value || +first.slice(8) }))
        : "";
  };
  f.term.oninput = f.first.oninput = f.day.oninput = showEnd;
  showEnd();
  const accountPick = select(
    acc,
    [
      ["", T("Не привязан")],
      ...db.accounts
        .filter(a => !a.gone || a.id === acc)
        .map(a => [a.id, aname(a.id) + " · " + a.cur]),
    ],
    x => (acc = x)
  );
  const error = el("p", { class: "out", hidden: true, role: "alert" });
  sheet(
    l ? T("Изменить кредит") : T("Новый кредит"),
    field(T("Название"), f.name),
    el(
      "div",
      { class: "form-two" },
      field(T("Сумма кредита"), f.principal),
      field(T("Ставка, % годовых"), f.rate)
    ),
    el("small", {}, T("Вид платежа")),
    select(
      kind,
      [
        ["annuity", T("Аннуитетный: платёж одинаковый")],
        ["diff", T("Дифференцированный: платёж уменьшается")],
      ],
      x => (kind = x === "diff" ? "diff" : "annuity")
    ),
    el(
      "div",
      { class: "form-two" },
      field(T("Срок, месяцев"), f.term),
      field(T("День платежа"), f.day)
    ),
    el("small", {}, T("Когда платить")),
    select(
      due,
      [
        ["day", T("В день платежа")],
        ["by", T("До дня платежа: в любой день периода")],
      ],
      x => (due = x === "by" ? "by" : "day")
    ),
    el(
      "div",
      { class: "form-two" },
      field(T("Дата выдачи"), f.start),
      field(T("Первый платёж"), f.first)
    ),
    end,
    el("small", {}, T("Валюта")),
    select(
      cur,
      Object.keys(db.cur || { BYN: 1 }).map(c => [c, c]),
      x => (cur = x)
    ),
    el(
      "div",
      { class: "form-two" },
      field(T("Комиссия с платежа"), f.fee),
      field(T("Комиссия при выдаче"), f.initialFee)
    ),
    el("b", {}, T("Плавающая ставка")),
    el(
      "small",
      { class: "plan-note" },
      T(
        "Если ставка меняется (например, ставка рефинансирования плюс маржа), добавьте известные изменения: с какой даты и какая ставка. Будущие изменения можно проверить в сценариях."
      )
    ),
    changes.box,
    el(
      "button",
      { type: "button", class: "sec", onclick: () => changes.add(today, null) },
      T("＋ Изменение ставки")
    ),
    el("small", {}, T("Счёт долга (для фактических платежей)")),
    accountPick,
    el("small", {}, T("Категория процентов")),
    catSelect(cat, catsOf(EXP), T("Категория процентов"), x => (cat = x)),
    el(
      "small",
      { class: "plan-note" },
      T("Можно одну на все кредиты: проценты каждого считаются отдельно.")
    ),
    el("small", {}, T("Напомнить")),
    select(
      String(remind),
      [
        ["-1", T("Не напоминать")],
        ["0", T("В тот же день")],
        ["1", T("За день")],
        ["3", T("За 3 дня")],
        ["7", T("За неделю")],
      ],
      x => (remind = +x)
    ),
    el("small", {}, T("После досрочного погашения")),
    select(
      early,
      strategies.map(([k, name]) => [k, T(name)]),
      x => (early = strategyOf(x))
    ),
    el(
      "small",
      { class: "plan-note" },
      T(
        "«В счёт следующих платежей»: заплатили тело за два месяца — в следующем платеже только проценты, срок и дальнейшие платежи прежние. Проценты считаются с фактического остатка долга."
      )
    ),
    el(
      "small",
      { class: "plan-note" },
      T("Льготный период и кредитные каникулы пока не моделируются.")
    ),
    error,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
          const input: LoanInput = {
              name: f.name.value,
              cur: acc && A[acc] ? A[acc].cur : cur,
              principal: parseAmount(f.principal.value),
              rateBp: Math.round(num(f.rate.value) * 100),
              rates: changes.read(),
              kind,
              start: f.start.value,
              first: f.first.value,
              term: num(f.term.value),
              day: f.day.value.trim() ? num(f.day.value) : +f.first.value.slice(8, 10),
              fee: f.fee.value.trim() ? parseAmount(f.fee.value) : 0,
              initialFee: f.initialFee.value.trim() ? parseAmount(f.initialFee.value) : 0,
              acc,
              cat,
              earlyStrategy: early,
              due,
              remind,
            },
            problems = loanProblems(input);
          if (!f.rate.value.trim()) problems.unshift(["rate", N("Введите ставку")]);
          if (problems.length) {
            error.textContent = [...new Set(problems.map(p => T(p[1])))].join(". ");
            error.hidden = false;
            const rows = changes.box.querySelectorAll(".rate-line");
            markBad(
              problems.map(([k, text]) => [
                k.startsWith("rates")
                  ? rows[+k.slice(5)]
                  : k === "acc"
                    ? accountPick
                    : f[k as keyof typeof f].closest(".field"),
                T(text),
              ])
            );
            return;
          }
          const made = saveLoan(input, l?.id);
          if (!save()) return;
          closeSheet();
          S.loan = made.id;
          late.draw();
        },
      },
      T("Сохранить")
    )
  );
}

/** Home screen block: debt, next payment, payoff, interest this year, a scenario's saving. */
export function loansBlock() {
  const list = openLoans();
  if (!list.length) return null;
  const bal = balances(),
    year = today.slice(0, 4),
    states = list.map(l => [l, loanState(l, bal)] as const),
    byCur = new Map<string, number>();
  for (const [l, st] of states) byCur.set(l.cur, (byCur.get(l.cur) || 0) + st.owed);
  const next = states
    .filter(([, st]) => st.next)
    .sort((a, b) => a[1].next!.date.localeCompare(b[1].next!.date))[0];
  const rows: [string, string][] = [
    [T("Долг сейчас"), [...byCur].map(([c, k]) => money(k, c)).join(" + ")],
  ];
  if (next)
    rows.push([
      T("Следующий платёж"),
      ru(next[1].next!.date) +
        " · " +
        money(next[1].next!.total, next[0].cur) +
        " · " +
        next[0].name,
    ]);
  const ends = states
    .filter(([, st]) => st.plan)
    .map(([, st]) => st.plan!.last)
    .sort();
  if (ends.length) rows.push([T("Погашение по плану"), ru(ends[ends.length - 1])]);
  const ints = interestBook();
  for (const [l] of states) {
    const p = interestPaid(l, year, ints);
    if (p !== null) rows.push([T("Проценты в {year}", { year }) + " · " + l.name, money(p, l.cur)]);
  }
  let best: [Loan, number, string] | null = null;
  for (const [l] of states) {
    try {
      for (const c of loanComparison(l).slice(1))
        if (!best || c.interestSaved > best[1]) best = [l, c.interestSaved, c.name];
    } catch {
      // a scenario that cannot be worked out shows on the loan's screen
    }
  }
  if (best && best[1] > 0)
    rows.push([T("Можно сэкономить ({name})", { name: best[2] }), money(best[1], best[0].cur)]);
  return card(
    el(
      "div",
      { class: "row" },
      el("h2", {}, T("Кредиты")),
      el(
        "button",
        {
          class: "link",
          onclick: () => {
            S.tab = "loans";
            S.loan = "";
            late.draw();
          },
        },
        T("Все")
      )
    ),
    kv(rows)
  );
}
