import { late, provide } from "../late";
import { N, T } from "../i18n";
import { ru } from "../core/util";
import { A, S, aname, balances, db, money, today } from "../core/model";
import {
  type Goal,
  type GoalStatus,
  accountShare,
  addMove,
  canAdd,
  canTake,
  checkGoal,
  exchange,
  deleteGoal,
  dropMove,
  goalAccount,
  goalById,
  goalProgress,
  goals,
  moveGoal,
  saveGoal,
  setStatus,
} from "../core/goals";
import { movesTotal } from "../core/goalcalc";
import { card, closeSheet, confirmBox, el, section, select, sheet, toast } from "../ui/dom";
import { save } from "../data/storage";

provide({
  get goalsScreen() {
    return goalsScreen;
  },
  get goalsBlock() {
    return goalsBlock;
  },
  get goalName() {
    return goalName;
  },
});

/* Savings goals: the list, one goal, and the forms. Calculations: core/goalcalc.ts. */
export const goalName = (id: string): string => goalById(id)?.name || T("Цели");

const STATUS_NAME: Record<GoalStatus, string> = {
  active: N("Активна"),
  paused: N("На паузе"),
  completed: N("Выполнена"),
  archived: N("В архиве"),
};
/** Text typed as money, in minor units; NaN when it is not an amount. */
export const parseAmount = (s: string): number => {
  const n = Number(String(s).replace(/\s/g, "").replace(",", "."));
  return isFinite(n) && s.trim() !== "" ? Math.round(n * 100) : NaN;
};
const bar = (percent: number) => {
  const i = el("i", { class: percent >= 100 ? "done" : "" });
  i.style.width = Math.max(0, Math.min(100, percent)) + "%";
  return el(
    "div",
    { class: "progress", role: "progressbar", ariaValueNow: String(Math.round(percent)) },
    i
  );
};
const pct = (p: number) => (p > 0 && p < 1 ? "<1" : String(Math.floor(p))) + "%";
const when = (g: Goal, p: ReturnType<typeof goalProgress>) =>
  g.status === "completed"
    ? T("Выполнена") + (g.done ? " " + ru(g.done) : "")
    : p.overdue
      ? T("Срок прошёл ") + ru(g.date)
      : g.date
        ? T("До ") + ru(g.date) + " · " + T("дней: ") + p.daysLeft
        : T("Без срока");

function goalRow(g: Goal, bal: Record<string, number>) {
  const p = goalProgress(g, bal),
    a = goalAccount(g);
  return el(
    "div",
    {
      class: "item tap goal-row" + (g.status === "paused" ? " muted" : ""),
      onclick: () => {
        S.goal = g.id;
        late.draw();
      },
    },
    el("div", { class: "goal-icon" }, g.icon || "🎯"),
    el(
      "div",
      { class: "grow" },
      el("div", { class: "row" }, el("b", {}, g.name), el("small", {}, pct(p.percent))),
      bar(p.percent),
      el(
        "small",
        { class: p.overdue ? "out" : "" },
        money(p.saved, g.cur) +
          T(" из ") +
          money(p.target, g.cur) +
          " · " +
          when(g, p) +
          (g.status === "paused" ? " · " + T("На паузе") : "") +
          (g.acc ? " · " + (a ? a.name : T("счёт удалён")) : "")
      )
    )
  );
}

/** The goals screen: totals, then active, completed and archived goals. */
export function goalsScreen(v: HTMLElement) {
  if (S.goal) {
    const g = goalById(S.goal);
    if (g) return goalScreen(v, g);
    S.goal = "";
  }
  const list = goals(),
    bal = balances(),
    live = list.filter(g => g.status === "active" || g.status === "paused"),
    done = list.filter(g => g.status === "completed"),
    old = list.filter(g => g.status === "archived");
  const add = el("button", { class: "main", onclick: () => goalForm() }, T("＋ Новая цель"));
  if (!list.length) {
    v.append(
      card(
        el("h2", {}, T("Цели")),
        el(
          "p",
          {},
          T(
            "Отпуск, подушка безопасности, машина, ремонт: задайте сумму и срок, и приложение посчитает, сколько откладывать."
          )
        ),
        add
      )
    );
    return;
  }
  const sum = (l: Goal[], f: (g: Goal) => number) => l.reduce((s, g) => s + f(g), 0),
    inByn = (g: Goal, k: number) => exchange(k, g.cur, "BYN"),
    progressOf = new Map(live.map(g => [g, goalProgress(g, bal)])),
    target = sum(live, g => inByn(g, g.target)),
    saved = sum(live, g => inByn(g, Math.min(progressOf.get(g).saved, g.target))),
    overdue = live.filter(g => progressOf.get(g).overdue),
    soon = live.filter(g => {
      const p = progressOf.get(g);
      return (
        g.status === "active" && !p.overdue && !p.reached && p.daysLeft !== null && p.daysLeft <= 30
      );
    });
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        el("h2", {}, T("Все активные цели")),
        el("b", {}, pct(target ? (saved / target) * 100 : 0))
      ),
      bar(target ? (saved / target) * 100 : 0),
      el("small", {}, money(saved) + T(" из ") + money(target)),
      el(
        "div",
        { class: "goal-stats" },
        ...[
          [T("Активных"), live.filter(g => g.status === "active").length],
          [T("Выполнено"), done.length],
          [T("Просрочено"), overdue.length],
          [T("Скоро срок"), soon.length],
        ].map(([n, k]) => el("div", {}, el("b", {}, String(k)), el("small", {}, String(n))))
      ),
      el(
        "small",
        { class: "plan-note" },
        T(
          "Цели не добавляют денег к капиталу: они только показывают, на что отложена часть ваших денег."
        )
      ),
      add
    )
  );
  if (overdue.length)
    v.append(section(T("Срок прошёл")), card(...overdue.map(g => goalRow(g, bal))));
  if (soon.length)
    v.append(section(T("Срок в ближайшие 30 дней")), card(...soon.map(g => goalRow(g, bal))));
  const rest = live.filter(g => !overdue.includes(g) && !soon.includes(g));
  if (rest.length) v.append(section(T("Активные")), card(...rest.map(g => goalRow(g, bal))));
  if (done.length) v.append(section(T("Выполненные")), card(...done.map(g => goalRow(g, bal))));
  if (old.length)
    v.append(
      el(
        "details",
        { class: "card" },
        el("summary", {}, T("Архив") + " · " + old.length),
        ...old.map(g => goalRow(g, bal))
      )
    );
}

/** One goal: numbers, account share, actions and history. */
function goalScreen(v: HTMLElement, g: Goal) {
  const bal = balances(),
    p = goalProgress(g, bal),
    a = goalAccount(g),
    rows: [string, string][] = [
      [T("Цель"), money(p.target, g.cur)],
      [g.acc ? T("Выделено со счёта") : T("Отложено"), money(p.saved, g.cur)],
      [T("Осталось"), money(p.remaining, g.cur)],
      [T("Выполнено"), pct(p.percent)],
      [
        T("Срок"),
        g.date
          ? ru(g.date) + (p.overdue ? " · " + T("прошёл") : " · " + T("дней: ") + p.daysLeft)
          : T("Без срока"),
      ],
    ];
  if (g.status === "active" && !p.reached && !p.overdue) {
    if (p.perMonth !== null)
      rows.push(
        p.allByDate
          ? [T("Нужно до срока"), money(p.remaining, g.cur)]
          : [T("Откладывать в месяц"), money(p.perMonth, g.cur)],
        [T("Или в неделю"), money(p.perWeek, g.cur)]
      );
    rows.push([
      T("Прогноз"),
      p.forecast
        ? ru(p.forecast) +
          (p.onTrack === false ? " · " + T("позже срока") : p.onTrack ? " · " + T("успеваете") : "")
        : T("пока мало истории"),
    ]);
  }
  if (p.reached && g.status !== "completed") rows.push([T("Цель достигнута"), "✓"]);
  const actions = el(
    "div",
    { class: "goal-actions" },
    g.status !== "archived" && g.status !== "completed"
      ? el(
          "button",
          { class: "main", onclick: () => moveForm(g, 1) },
          g.acc ? T("Выделить") : T("Пополнить")
        )
      : null,
    canTake(g) > 0
      ? el(
          "button",
          { class: "sec", onclick: () => moveForm(g, -1) },
          g.acc ? T("Освободить") : T("Снять")
        )
      : null
  );
  const status = (s: GoalStatus, name: string) =>
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          setStatus(g, s);
          save();
          late.draw();
        },
      },
      name
    );
  v.append(
    card(
      el(
        "div",
        { class: "row" },
        el("div", { class: "goal-icon big" }, g.icon || "🎯"),
        el("h2", { class: "grow" }, g.name),
        el("small", {}, T(STATUS_NAME[g.status]))
      ),
      g.desc ? el("p", {}, g.desc) : null,
      bar(p.percent),
      el(
        "table",
        { class: "kv" },
        ...rows.map(([k, x]) => el("tr", {}, el("td", {}, k), el("td", {}, x)))
      ),
      el(
        "small",
        { class: "plan-note" },
        T(
          "Прогноз — по тому, сколько вы откладывали в последние полгода; нужна история хотя бы за месяц."
        )
      ),
      actions
    )
  );
  if (g.acc) {
    if (!a)
      v.append(
        card(
          el(
            "p",
            { class: "out" },
            T("Счёт этой цели удалён. Выберите другой счёт или отвяжите цель в настройках цели.")
          )
        )
      );
    else {
      const sh = accountShare(a.id, bal);
      v.append(
        section(T("Счёт")),
        card(
          el(
            "table",
            { class: "kv" },
            ...[
              [aname(a.id), money(sh.balance, a.cur)],
              [T("Выделено всем целям"), money(sh.allocated, a.cur)],
              [T("Свободно"), money(sh.free, a.cur)],
            ].map(([k, x]) => el("tr", {}, el("td", {}, k), el("td", {}, x)))
          ),
          sh.short
            ? el(
                "p",
                { class: "out" },
                T(
                  "На счёте меньше, чем выделено целям: каждая цель показывает свою долю того, что есть."
                )
              )
            : null,
          a.cur !== g.cur
            ? el("p", { class: "out" }, T("Валюта счёта изменилась: проверьте сумму цели."))
            : null,
          el(
            "small",
            { class: "plan-note" },
            T("Переводы и расходы по счёту не считаются взносами: выделяйте деньги цели сами.")
          )
        )
      );
    }
  }
  v.append(
    section(T("Управление")),
    card(
      el(
        "div",
        { class: "goal-actions" },
        el("button", { class: "sec", onclick: () => goalForm(g) }, T("Изменить")),
        g.status === "active" ? status("paused", T("Пауза")) : null,
        g.status === "paused" ? status("active", T("Возобновить")) : null,
        g.status === "active" || g.status === "paused" ? status("completed", T("Выполнена")) : null,
        g.status === "completed" ? status("active", T("Вернуть в работу")) : null,
        g.status !== "archived"
          ? status("archived", T("В архив"))
          : status("active", T("Из архива")),
        el(
          "button",
          {
            class: "sec",
            onclick: () => {
              moveGoal(g, -1);
              save();
              late.draw();
            },
          },
          T("Выше в списке")
        ),
        el(
          "button",
          {
            class: "sec",
            onclick: () => {
              moveGoal(g, 1);
              save();
              late.draw();
            },
          },
          T("Ниже в списке")
        ),
        el(
          "button",
          {
            class: "sec out",
            onclick: () =>
              confirmBox(
                T("Удалить цель «{name}» вместе с историей? Записи и счета не изменятся.", {
                  name: g.name,
                }),
                () => {
                  deleteGoal(g);
                  S.goal = "";
                  save();
                  late.draw();
                }
              ),
          },
          T("Удалить")
        )
      )
    )
  );
  v.append(section(T("История")));
  if (!g.moves.length) v.append(card(el("small", {}, T("Пока ничего не отложено."))));
  else
    v.append(
      card(
        ...[...g.moves].reverse().map(m =>
          el(
            "div",
            { class: "row item" },
            el(
              "div",
              { class: "grow" },
              el("div", {}, ru(m.date)),
              m.note ? el("small", {}, m.note) : null
            ),
            el(
              "b",
              { class: m.amount > 0 ? "in" : "out" },
              (m.amount > 0 ? "+" : "−") + money(Math.abs(m.amount), g.cur)
            ),
            el(
              "button",
              {
                class: "link",
                ariaLabel: T("Удалить"),
                onclick: () =>
                  confirmBox(T("Удалить эту запись из истории цели?"), () => {
                    const why = dropMove(g, m.id);
                    if (why) return toast(T(why));
                    save();
                    late.draw();
                  }),
              },
              "✕"
            )
          )
        )
      )
    );
}

/** Money put aside (sign 1) or taken out (−1). */
function moveForm(g: Goal, sign: 1 | -1) {
  const limit = sign > 0 ? canAdd(g) : canTake(g),
    amount = el("input", {
      placeholder: T("Сумма") + ", " + g.cur,
      inputMode: "decimal",
      ariaLabel: T("Сумма"),
    }),
    date = el("input", { type: "date", value: today, max: today, ariaLabel: T("Дата") }),
    note = el("input", {
      placeholder: T("Комментарий"),
      maxLength: 80,
      ariaLabel: T("Комментарий"),
    }),
    error = el("p", { class: "out", hidden: true, role: "alert" });
  sheet(
    sign > 0
      ? g.acc
        ? T("Выделить со счёта")
        : T("Пополнить цель")
      : g.acc
        ? T("Освободить")
        : T("Снять с цели"),
    isFinite(limit)
      ? el(
          "small",
          {},
          (sign > 0 ? T("Свободно на счёте: ") : T("Можно снять: ")) + money(limit, g.cur)
        )
      : null,
    amount,
    date,
    note,
    error,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const k = parseAmount(amount.value),
            why = !(k > 0)
              ? N("Введите сумму больше нуля")
              : addMove(g, sign * k, date.value, note.value);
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
    )
  );
}

/** Creating or changing a goal. */
export function goalForm(g?: Goal) {
  const name = el("input", {
      placeholder: T("Название"),
      value: g?.name || "",
      maxLength: 60,
      ariaLabel: T("Название"),
    }),
    emoji = el("input", {
      placeholder: "🎯",
      value: g?.icon || "",
      maxLength: 4,
      ariaLabel: T("Значок"),
      class: "goal-emoji",
    }),
    desc = el("input", {
      placeholder: T("Описание (необязательно)"),
      value: g?.desc || "",
      maxLength: 200,
    }),
    target = el("input", {
      placeholder: T("Сумма цели"),
      inputMode: "decimal",
      value: g ? String(g.target / 100) : "",
      ariaLabel: T("Сумма цели"),
    }),
    date = el("input", {
      type: "date",
      value: g?.date || "",
      min: g ? "" : today,
      ariaLabel: T("Срок"),
    }),
    first = g
      ? null
      : el("input", { placeholder: T("Уже отложено (необязательно)"), inputMode: "decimal" }),
    error = el("p", { class: "out", hidden: true, role: "alert" });
  let cur = g?.cur || "BYN",
    acc = g?.acc || "";
  const curs = Object.keys(db.cur || { BYN: 1 }).map(c => [c, c]);
  const accounts = [
    ["", T("Без счёта: веду сам")],
    ...db.accounts
      .filter(a => !a.gone || a.id === acc)
      .map(a => [a.id, aname(a.id) + " · " + a.cur]),
  ];
  const curBox = el(
    "div",
    { hidden: !!acc },
    el("small", {}, T("Валюта")),
    select(cur, curs, x => (cur = x))
  );
  sheet(
    g ? T("Изменить цель") : T("Новая цель"),
    el("div", { class: "row" }, emoji, name),
    desc,
    el(
      "div",
      { class: "form-two" },
      el("label", { class: "field" }, el("small", {}, T("Сумма цели")), target),
      el("label", { class: "field" }, el("small", {}, T("Срок (необязательно)")), date)
    ),
    el("small", {}, T("Где лежат деньги")),
    select(acc, accounts, x => {
      acc = x;
      curBox.hidden = !!x;
    }),
    el(
      "small",
      { class: "plan-note" },
      T(
        "Со счётом: цель занимает часть его остатка, несколько целей не могут занять одни и те же деньги. Без счёта: вы сами записываете, сколько отложили; это не добавляет денег к капиталу."
      )
    ),
    curBox,
    first,
    error,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const input = {
              name: name.value,
              desc: desc.value,
              icon: emoji.value,
              target: parseAmount(target.value),
              cur: acc && A[acc] ? A[acc].cur : cur,
              date: date.value,
              acc,
            },
            start = first && first.value.trim() ? parseAmount(first.value) : 0,
            problems = checkGoal(input);
          if (first && first.value.trim() && !(start > 0))
            problems.push(N("Введите сумму больше нуля"));
          if (g && g.acc !== acc && movesTotal(g) > 0)
            problems.push(N("Сначала освободите выделенные деньги, потом меняйте счёт"));
          if (problems.length) {
            error.textContent = problems.map(x => T(x)).join(". ");
            error.hidden = false;
            return;
          }
          const made = saveGoal(input, g?.id);
          if (start > 0) {
            const why = addMove(made, start, today, "");
            if (why) {
              if (!g) deleteGoal(made);
              error.textContent = T(why);
              error.hidden = false;
              return;
            }
          }
          save();
          closeSheet();
          S.goal = made.id;
          late.draw();
        },
      },
      T("Сохранить")
    )
  );
}

/** Home screen block: the active goals, closest date first. */
export function goalsBlock() {
  const bal = balances(),
    l = goals().filter(g => g.status === "active");
  if (!l.length) return null;
  const sorted = [...l]
    .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"))
    .slice(0, 4);
  return card(
    el(
      "div",
      { class: "row" },
      el("h2", {}, T("Цели")),
      el(
        "button",
        {
          class: "link",
          onclick: () => {
            S.tab = "goals";
            S.goal = "";
            late.draw();
          },
        },
        T("Все")
      )
    ),
    ...sorted.map(g => goalRow(g, bal))
  );
}
