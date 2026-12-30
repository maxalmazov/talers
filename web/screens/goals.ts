import { late, provide } from "../late";
import { LOCALE, N, T } from "../i18n";
import { ru } from "../core/util";
import { A, S, aname, balances, bynRate, canExchange, db, money, today } from "../core/model";
import {
  type Goal,
  type GoalMove,
  type GoalStatus,
  accountShare,
  addMove,
  canAdd,
  canTake,
  checkGoal,
  exchange,
  deleteGoal,
  dropMove,
  editMove,
  goalAccs,
  goalById,
  goalProgress,
  goals,
  liveAccs,
  moveGoal,
  moveValue,
  saveGoal,
  setStatus,
} from "../core/goals";
import { heldOn, movesTotal } from "../core/goalcalc";
import { card, closeSheet, confirmBox, el, section, select, sheet, toast } from "../ui/dom";
import { noRateNote } from "../ui/rate-line";
import { accSelect } from "../ui/widgets";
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

/** Where the money of a goal is, in a few words. */
const places = (g: Goal) => {
  const l = goalAccs(g),
    name = (id: string) => (A[id] && !A[id].gone ? aname(id) : T("счёт удалён"));
  return l.length > 2 ? T("Счетов: ") + l.length : l.map(name).join(", ");
};

function goalRow(g: Goal, bal: Record<string, number>) {
  const p = goalProgress(g, bal);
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
          (goalAccs(g).length ? " · " + places(g) : "")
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

/** What the goal holds on each of its accounts, and what of it the accounts really have. */
function accountsCard(g: Goal, accs: string[], bal: Record<string, number>) {
  const gone = accs.filter(id => !A[id] || A[id].gone),
    here = accs.filter(id => !gone.includes(id)),
    other = [...new Set(here.map(id => A[id].cur))].filter(c => c !== g.cur),
    shares = here.map(id => [id, accountShare(id, bal)] as const);
  return card(
    ...shares.map(([id, sh]) => {
      const cur = A[id].cur,
        mine = sh.covered[g.id] || 0;
      return el(
        "div",
        { class: "goal-acc" },
        el(
          "div",
          { class: "row" },
          el("b", { class: "grow" }, aname(id)),
          el(
            "b",
            {},
            money(mine, cur),
            cur === g.cur
              ? null
              : el(
                  "small",
                  {},
                  canExchange(cur, g.cur)
                    ? " ≈ " + money(exchange(mine, cur, g.cur), g.cur)
                    : " · " + T("без курса")
                )
          )
        ),
        el(
          "small",
          {},
          T("на счёте {sum}, свободно {free}", {
            sum: money(sh.balance, cur),
            free: money(sh.free, cur),
          }) +
            (sh.allocated > heldOn(g, id)
              ? " · " + T("другим целям {sum}", { sum: money(sh.allocated - heldOn(g, id), cur) })
              : "")
        ),
        sh.short
          ? el(
              "small",
              { class: "out" },
              T(
                "На счёте меньше, чем выделено целям: каждая цель показывает свою долю того, что есть."
              )
            )
          : null
      );
    }),
    gone.length
      ? el(
          "p",
          { class: "out" },
          accs.length > 1
            ? T("Удалённых счетов: {n}. Уберите их в настройках цели.", { n: gone.length })
            : T("Счёт этой цели удалён. Выберите другой счёт или отвяжите цель в настройках цели.")
        )
      : null,
    noRateNote(other.length ? [g.cur, ...other] : []),
    other.some(c => canExchange(c, g.cur))
      ? el(
          "small",
          { class: "plan-note" },
          T("Пересчитано по текущему курсу: {rates}. Когда курс меняется, меняется и сумма цели.", {
            rates: other
              .filter(c => canExchange(c, g.cur))
              .map(c => {
                /* the dearer currency first: "1 USD = 3", not "1 BYN = 0.33" */
                const r = bynRate(c) / bynRate(g.cur),
                  [a, b] = r < 1 ? [g.cur, c] : [c, g.cur];
                return (
                  "1 " +
                  a +
                  " = " +
                  Math.max(r, 1 / r).toLocaleString(LOCALE, { maximumFractionDigits: 4 }) +
                  " " +
                  b
                );
              })
              .join(", "),
          })
        )
      : null,
    el(
      "small",
      { class: "plan-note" },
      T("Переводы и расходы по счёту не считаются взносами: выделяйте деньги цели сами.")
    )
  );
}

/** One goal: numbers, account shares, actions and history. */
function goalScreen(v: HTMLElement, g: Goal) {
  const bal = balances(),
    p = goalProgress(g, bal),
    accs = goalAccs(g),
    linked = accs.length > 0,
    several = accs.length > 1,
    rows: [string, string][] = [
      [T("Цель"), money(p.target, g.cur)],
      [
        several ? T("Выделено со счетов") : linked ? T("Выделено со счёта") : T("Отложено"),
        money(p.saved, g.cur),
      ],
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
          linked ? T("Выделить") : T("Пополнить")
        )
      : null,
    (linked ? liveAccs(g).some(id => heldOn(g, id) > 0) : canTake(g) > 0)
      ? el(
          "button",
          { class: "sec", onclick: () => moveForm(g, -1) },
          linked ? T("Освободить") : T("Снять")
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
  if (linked) v.append(section(several ? T("Счета") : T("Счёт")), accountsCard(g, accs, bal));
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
        el(
          "small",
          { class: "plan-note" },
          T("Нажмите запись, чтобы изменить дату, сумму или комментарий.")
        ),
        ...[...g.moves].reverse().map(m =>
          el(
            "div",
            { class: "row item tap", onclick: () => moveForm(g, m.amount > 0 ? 1 : -1, m) },
            el(
              "div",
              { class: "grow" },
              el("div", {}, ru(m.date)),
              m.note || (several && m.acc)
                ? el(
                    "small",
                    {},
                    [several && m.acc ? aname(m.acc) : "", m.note].filter(Boolean).join(" · ")
                  )
                : null
            ),
            el(
              "b",
              { class: m.amount > 0 ? "in" : "out" },
              (m.amount > 0 ? "+" : "−") +
                money(Math.abs(m.amount), (m.acc && A[m.acc]?.cur) || g.cur),
              m.acc && A[m.acc] && A[m.acc].cur !== g.cur
                ? el("small", {}, " ≈ " + money(Math.abs(moveValue(g, m)), g.cur))
                : null
            ),
            el(
              "button",
              {
                class: "link",
                ariaLabel: T("Удалить"),
                onclick: e => {
                  e.stopPropagation();
                  confirmBox(T("Удалить эту запись из истории цели?"), () => {
                    const why = dropMove(g, m.id);
                    if (why) return toast(T(why));
                    save();
                    late.draw();
                  });
                },
              },
              "✕"
            )
          )
        )
      )
    );
}

/** Money put aside (sign 1) or taken out (−1), on one of the goal's accounts; or a change of `old`. */
function moveForm(g: Goal, sign: 1 | -1, old?: GoalMove) {
  const accs = liveAccs(g),
    limitOf = (id?: string) =>
      (sign > 0 ? canAdd(g, id) : canTake(g, id)) + (old ? Math.abs(old.amount) : 0),
    worth = (id: string) => exchange(limitOf(id), A[id].cur, "BYN"),
    linked = accs.length > 0;
  /* the account with the most to give */
  let acc: string | undefined = old ? old.acc : [...accs].sort((a, b) => worth(b) - worth(a))[0];
  const curOf = () => (acc && A[acc] ? A[acc].cur : g.cur),
    amount = el("input", {
      inputMode: "decimal",
      ariaLabel: T("Сумма"),
      value: old ? String(Math.abs(old.amount) / 100).replace(".", ",") : "",
    }),
    date = el("input", {
      type: "date",
      value: old?.date || today,
      max: today,
      ariaLabel: T("Дата"),
    }),
    note = el("input", {
      placeholder: T("Комментарий"),
      maxLength: 80,
      ariaLabel: T("Комментарий"),
      value: old?.note || "",
    }),
    limit = el("small", { class: "grow" }),
    whole = el(
      "button",
      {
        type: "button",
        class: "link",
        onclick: () => {
          amount.value = String(limitOf(acc) / 100).replace(".", ",");
          tell();
        },
      },
      T("Всё")
    ),
    same = el("small", { class: "plan-note" }),
    error = el("p", { class: "out", hidden: true, role: "alert" });
  const tell = () => {
    const cur = curOf(),
      max = limitOf(acc),
      k = parseAmount(amount.value);
    amount.placeholder = T("Сумма") + ", " + cur;
    limit.textContent = isFinite(max)
      ? (sign > 0 ? T("Свободно на счёте: ") : T("Можно снять: ")) + money(max, cur)
      : "";
    whole.hidden = !(isFinite(max) && max > 0);
    same.textContent =
      cur !== g.cur && k > 0
        ? canExchange(cur, g.cur)
          ? "≈ " + money(exchange(k, cur, g.cur), g.cur) + " " + T("в цели")
          : T("без курса — в цель не входит")
        : "";
  };
  amount.oninput = tell;
  tell();
  sheet(
    old
      ? T("Изменить запись") + (acc ? " · " + aname(acc) : "")
      : sign > 0
        ? linked
          ? T("Выделить со счёта")
          : T("Пополнить цель")
        : linked
          ? T("Освободить")
          : T("Снять с цели"),
    accs.length > 1 && !old
      ? select(
          acc,
          accs.map(id => [id, aname(id) + " · " + money(limitOf(id), A[id].cur)]),
          id => {
            acc = id;
            tell();
          }
        )
      : null,
    el("div", { class: "row" }, limit, whole),
    amount,
    same,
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
              : old
                ? editMove(g, old.id, sign * k, date.value, note.value)
                : addMove(g, sign * k, date.value, note.value, acc);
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
    /* a goal's currency follows its first account until it is chosen */
    curSet = !!g,
    accs: string[] = g ? goalAccs(g) : [];
  const curs = Object.keys(db.cur || { BYN: 1 }).map(c => [c, c]);
  const curPick = select(cur, curs, x => {
      cur = x;
      curSet = true;
      about();
    }),
    note = el("small", { class: "plan-note" }),
    all = el("input", { type: "checkbox" }),
    allBox = el("label", { class: "check" }, all, T("Сразу выделить всё свободное на этих счетах"));
  const about = () => {
    const other = [...new Set(accs.filter(id => A[id]).map(id => A[id].cur))].filter(
      c => c !== cur
    );
    note.textContent = other.length
      ? T("Счета в {list} пересчитываются в {cur} по текущему курсу.", {
          list: other.join(", "),
          cur,
        })
      : "";
    if (g) allBox.hidden = true;
    else {
      allBox.hidden = !accs.length;
      /* with several accounts one sum would not say which of them it is on */
      first.hidden = accs.length > 1 || (accs.length === 1 && all.checked);
      first.placeholder =
        T("Уже отложено (необязательно)") + (accs.length === 1 ? ", " + A[accs[0]].cur : "");
    }
  };
  all.onchange = about;
  about();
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
    accSelect(
      accs,
      x => {
        accs = [].concat(x || []);
        if (!curSet && accs.length) {
          cur = curPick.value = A[accs[0]].cur;
          curPick.firstChild.textContent = cur;
        }
        about();
      },
      { multi: true, empty: T("Без счёта: веду сам") }
    ),
    el(
      "small",
      { class: "plan-note" },
      T(
        "Можно выбрать несколько счетов в любых валютах. Цель занимает часть их остатка, несколько целей не могут занять одни и те же деньги. Без счёта: вы сами записываете, сколько отложили; это не добавляет денег к капиталу."
      )
    ),
    el("small", {}, T("Валюта цели")),
    curPick,
    note,
    allBox,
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
              cur,
              date: date.value,
              accs,
            },
            start = first && !first.hidden && first.value.trim() ? parseAmount(first.value) : 0,
            problems = checkGoal(input);
          if (first && !first.hidden && first.value.trim() && !(start > 0))
            problems.push(N("Введите сумму больше нуля"));
          const said = problems.map(x => T(x)),
            had = g ? goalAccs(g) : [],
            stuck = had.filter(
              id => A[id] && !A[id].gone && !accs.includes(id) && heldOn(g, id) > 0
            );
          if (stuck.length)
            said.push(
              T("Сначала освободите деньги цели на счёте «{acc}», потом убирайте его", {
                acc: aname(stuck[0]),
              })
            );
          else if (g && !had.length && accs.length && movesTotal(g) > 0)
            said.push(T("Сначала освободите выделенные деньги, потом меняйте счёт"));
          if (said.length) {
            error.textContent = said.join(". ");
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
          if (!g && all.checked)
            for (const id of made.accs) {
              const free = canAdd(made, id);
              if (free > 0) addMove(made, free, today, "", id);
            }
          if (!save()) return;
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
