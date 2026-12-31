import { late, provide } from "../late";
import { T } from "../i18n";
import { colorAt, EXP, INC, MONTHS, MS, TRF, ru } from "../core/util";
import {
  ALL_TIME,
  limitTone,
  C,
  S,
  aname,
  balances,
  db,
  full,
  money,
  num,
  root,
  toByn,
  bynRate,
  today,
  worthOf,
  shownBalance,
  typeOf,
} from "../core/model";
import { pkey } from "../core/period";
import { catsOf, emoji } from "../core/categories";
import { card, el } from "../ui/dom";
import { noRateNote } from "../ui/rate-line";
import { catSelect, progress, creditNote } from "../ui/widgets";
import { digits } from "../core/currency";
import { home, wc } from "../screens/home";
import { openEntry } from "../screens/records";
import { capitalCard, netByMonth } from "../screens/capital";
import { accountSheet, counted, typeInfo, typeName } from "../screens/accounts-edit";
import { CATALOG, chartInfo, openChart } from "../screens/stats-catalog";
import { statsScreen } from "../screens/stats";
import { builder, openBuilder } from "../screens/builder";
import { askBudget, baseBudget, budgetFor, planCard } from "../screens/budget";
import { LAYOUTS } from "../screens/settings";
import { exchange, goalProgress, goals } from "../core/goals";
import { interestBook, interestPaid, loanBook, loanState, openLoans, rateOn } from "../core/loans";
import { goalsScreen } from "../screens/goals";
import { closedList, loansScreen, looseInterest } from "../screens/loans";
import { SCREENS, draw } from "../main";
import { pcRow, pcSign, pcKind, pcTableOf, pcWhat } from "./bits";
import { pcBlank } from "./filters";
import { pcArea, pcCharts, pcConfig, pcCss } from "./board";
import { pcR, setPcPeriod } from "./table";

provide({
  get pcOpenAccount() {
    return pcOpenAccount;
  },
});

/* Pages laid out for a wide screen: tables and columns instead of the phone's one long list. */
export const pcOpenAccount = id => {
  S.acc = id;
  S.tab = "records";
  S.sub = "days";
  Object.assign(pcR, pcBlank(), { accs: [id] });
  setPcPeriod("all");
  draw();
};

/* the home page: the blocks chosen on the phone, in three columns */
export function pcHome(v) {
  const tmp = el("div", {});
  home(tmp);
  const nodes = new Map(
    [...tmp.children].filter(n => n.dataset.widget).map(n => [n.dataset.widget, n])
  );
  const unread = tmp.querySelector(".unread-card");
  const take = (...ids) => ids.map(id => nodes.get(id)).filter(Boolean);
  const b = balances(),
    live = db.accounts.filter(a => !a.gone && !a.hidden);
  const reshape = (id, ...body) => {
    const n = nodes.get(id);
    if (!n) return;
    const head = n.firstElementChild;
    n.replaceChildren(head, ...body);
    n.classList.add("pc-records");
  };
  reshape(
    "accounts",
    pcTableOf(
      [[T("Счёт")], [T("Остаток"), "r"]],
      live
        .filter(a => !wc("accounts").zero || b[a.id])
        .map(a =>
          pcRow(
            [
              [[aname(a.id), creditNote(a, b[a.id])], ""],
              [
                money(shownBalance(a, b[a.id]), a.cur),
                "r " + (limitTone(a, b[a.id]) || (shownBalance(a, b[a.id]) < 0 ? "out" : "")),
              ],
            ],
            () => pcOpenAccount(a.id)
          )
        )
    )
  );
  reshape(
    "recent",
    pcTableOf(
      [[T("Дата")], [T("Категория")], [T("Счёт")], [T("Комментарий")], [T("Сумма"), "r"]],
      db.tx
        .filter(x => x.date <= today)
        .slice(-Math.max(18, wc("recent").count))
        .reverse()
        .map(x =>
          pcRow(
            [
              ru(x.date).slice(0, 5),
              (x.type < TRF ? emoji(x.cat) + " " : "") + pcWhat(x),
              x.type < TRF ? aname(x.acc) : "",
              x.note || "",
              [pcSign(x), "r " + pcKind(x)],
            ],
            () => openEntry(x)
          )
        )
    )
  );
  const cols = [
    take("balance", "accounts", "rates"),
    take("recent", "week", "favs"),
    take("budget", "topcats", "quick", "chat"),
  ];
  if (unread) cols[1].unshift(unread);
  v.append(el("div", { class: "pc-home" }, ...cols.map(c => el("div", { class: "pc-col" }, ...c))));
}
/* budgets as one table, the plan of purchases beside it */
export function pcBudget(v) {
  const month = pkey(S.anchor),
    lim = budgetFor(month),
    list = db.tx.filter(x => x.type === EXP && pkey(x.date) === month);
  const spent = id =>
      list.reduce((s, x) => (x.cat === id || root(x.cat) === id ? s + x.byn : s), 0),
    all = list.reduce((s, x) => s + x.byn, 0);
  const ids = Object.keys(lim)
    .filter(k => C[k])
    .sort((a, b) => spent(b) - spent(a));
  const bar = (s, l) => {
    const i = el("i", { class: s > l ? "over" : "" });
    i.style.width = Math.min(100, l ? (s / l) * 100 : 0) + "%";
    return el("div", { class: "progress" }, i);
  };
  const rows = ids.map(id => {
    const s = spent(id),
      l = lim[id];
    return pcRow(
      [
        emoji(id) + " " + full(id),
        [money(l), "r"],
        [money(s), "r"],
        [money(l - s), "r " + (s > l ? "out" : "in")],
        [[bar(s, l)], "bar"],
        [Math.round((s / l) * 100) + "%", "r"],
      ],
      () => askBudget(id, full(id))
    );
  });
  const rest =
    all - ids.filter(id => !ids.includes(C[id].parent)).reduce((s, id) => s + spent(id), 0);
  if (rest > 0 && ids.length)
    rows.push(
      pcRow([T("Вне бюджета категорий"), ["—", "r"], [money(rest), "r"], ["", "r"], "", ""])
    );
  const table = el(
    "div",
    { class: "card pc-records" },
    el("h2", {}, T("По категориям")),
    el("small", {}, T("Нажмите на бюджет, чтобы изменить.")),
    ids.length
      ? pcTableOf(
          [
            [T("Категория")],
            [T("Бюджет"), "r"],
            [T("Потрачено"), "r"],
            [T("Осталось"), "r"],
            [""],
            ["%", "r"],
          ],
          rows
        )
      : el("div", { class: "item" }, T("Не задан")),
    catSelect(
      "",
      catsOf(EXP).filter(c => !baseBudget(month)[c.id]),
      T("＋ Добавить бюджет для категории"),
      id => {
        if (id) askBudget(id, full(id));
      }
    )
  );
  const total = card(
    el("h2", {}, T("Общий бюджет — ") + MONTHS[+month.slice(5) - 1] + " " + month.slice(0, 4)),
    lim.total ? progress(all, lim.total) : el("small", {}, T("Не задан")),
    el(
      "button",
      {
        class: "sec",
        style: "margin-top:8px",
        onclick: () => askBudget("total", T("все расходы")),
      },
      T("Изменить")
    )
  );
  v.append(
    el(
      "div",
      { class: "pc-split" },
      el("div", { class: "pc-col" }, table),
      el("div", { class: "pc-col" }, total, planCard(month))
    )
  );
}
/* accounts: a table by type, the capital and its history beside it */
export function pcAccounts(v) {
  const b = balances(ALL_TIME),
    live = db.accounts.filter(a => !a.gone),
    month = pkey(today),
    now = db.tx.filter(x => pkey(x.date) === month),
    counts = {};
  for (const x of db.tx) {
    counts[x.acc] = (counts[x.acc] || 0) + 1;
    if (x.to && x.to !== x.acc) counts[x.to] = (counts[x.to] || 0) + 1;
  }
  const flow = (id, type) =>
    now.reduce((s, x) => (x.acc === id && x.type === type ? s + x.amt : s), 0);
  const rows = [];
  const note = late.accountNotes();
  for (const g of [...new Set(live.map(a => typeOf(a.group)))]) {
    const l = live.filter(a => typeOf(a.group) === g);
    rows.push(
      el(
        "tr",
        { class: "group-row", title: typeInfo(g) },
        el("td", { colSpan: 5 }, typeName(g)),
        el(
          "td",
          { class: "r" },
          money(l.filter(counted).reduce((s, a) => s + toByn(worthOf(a, b[a.id]), a.id), 0))
        ),
        el("td", { colSpan: 2 })
      )
    );
    for (const a of l) {
      const cur = a.cur || "BYN",
        i = flow(a.id, INC),
        e = flow(a.id, EXP);
      const edit = el(
        "button",
        {
          type: "button",
          class: "tool",
          title: T("Настройки счёта"),
          ariaLabel: T("Настройки счёта"),
          onclick: ev => {
            ev.stopPropagation();
            accountSheet(a);
          },
        },
        "✎"
      );
      rows.push(
        pcRow(
          [
            [
              [
                a.name,
                a.hidden ? el("small", {}, " · " + T("скрытый")) : null,
                a.excluded ? el("small", {}, " · " + T("вне итогов")) : null,
                creditNote(a, b[a.id]),
                note(a),
              ],
              "",
            ],
            cur,
            [i ? "+" + num(i, digits(cur)) : "", "r in"],
            [e ? "−" + num(e, digits(cur)) : "", "r out"],
            [String(counts[a.id] || 0), "r"],
            [
              money(shownBalance(a, b[a.id]), a.cur),
              "r " + (limitTone(a, b[a.id]) || (shownBalance(a, b[a.id]) < 0 ? "out" : "")),
            ],
            [
              cur === "BYN"
                ? ""
                : bynRate(cur)
                  ? money(toByn(shownBalance(a, b[a.id]), a.id))
                  : T("без курса"),
              "r",
            ],
            [[edit], "r"],
          ],
          () => late.accountPanel(a.id)
        )
      );
    }
  }
  const table = el(
    "div",
    { class: "card pc-records" },
    noRateNote(live.filter(a => counted(a) && b[a.id]).map(a => a.cur)),
    pcTableOf(
      [
        [T("Счёт")],
        [T("Валюта")],
        [T("Доход за месяц"), "r"],
        [T("Расход за месяц"), "r"],
        [T("Записей"), "r"],
        [T("Остаток"), "r"],
        [T("В рублях"), "r"],
        [""],
      ],
      rows
    ),
    el(
      "button",
      {
        class: "sec",
        style: "margin-top:10px",
        onclick: () => {
          S.tab = "settings";
          S.edited = "accs";
          draw();
        },
      },
      T("Настроить счета")
    )
  );
  const hist = netByMonth(live.filter(counted), 12),
    parts: any[][] = live
      .filter(a => counted(a) && toByn(worthOf(a, b[a.id]), a.id) > 0)
      .map(a => [a, toByn(worthOf(a, b[a.id]), a.id)] as any[])
      .sort((x, y) => y[1] - x[1]);
  if (parts.length > 8)
    parts.splice(7, parts.length, [null, parts.slice(7).reduce((s, x) => s + x[1], 0)]);
  const c1 = el("canvas"),
    c2 = el("canvas");
  v.append(
    el(
      "div",
      { class: "pc-split" },
      el("div", { class: "pc-col" }, table),
      el(
        "div",
        { class: "pc-col" },
        capitalCard(live, b),
        card(
          el("h2", {}, T("Капитал по месяцам")),
          el("div", { class: "box", style: "height:240px" }, c1)
        ),
        parts.length
          ? card(
              el("h2", {}, T("Где лежат деньги")),
              el("div", { class: "box", style: "height:240px" }, c2)
            )
          : null
      )
    )
  );
  pcCharts.push(
    new Chart(
      c1,
      pcConfig({
        type: "line",
        data: {
          labels: hist.map(x => MS[+x[0].slice(5) - 1] + " " + x[0].slice(2, 4)),
          datasets: [
            {
              label: T("Капитал"),
              data: hist.map(x => x[1] / 100),
              borderColor: pcCss("--accent"),
              backgroundColor: pcArea("#8b8bf0"),
              fill: true,
              tension: 0.35,
              borderWidth: 3,
            },
          ],
        },
      })
    )
  );
  if (parts.length)
    pcCharts.push(
      new Chart(
        c2,
        pcConfig({
          type: "doughnut",
          data: {
            labels: parts.map(x => (x[0] ? aname(x[0].id) : T("Остальное"))),
            datasets: [
              {
                data: parts.map(x => x[1] / 100),
                backgroundColor: parts.map((x, i) => colorAt(i)),
                borderWidth: 0,
              },
            ],
          },
          options: { cutout: "65%" },
        })
      )
    );
}
/* charts: the whole list at the side, the chosen one beside it */
export function pcStats(v) {
  const titles = Object.fromEntries(LAYOUTS.stats[1] as string[][]),
    item = id => {
      const c = chartInfo(id);
      return el(
        "button",
        {
          type: "button",
          class: "pc-chart" + (S.open === id ? " on" : ""),
          title: c[3],
          onclick: () => openChart(id),
        },
        el("span", { class: "em" }, c[1]),
        el("span", {}, c[2])
      );
    };
  const group_ = (t, ids) =>
    ids.length ? [el("small", { class: "dd-group" }, t), ...ids.map(item)] : [];
  const at = (pcStats as any).scroll || 0;
  const side = el(
    "div",
    { class: "card pc-side" },
    el("button", { class: "main", onclick: () => openBuilder() }, T("＋ Создать свой график")),
    ...group_(T("Избранное"), db.favs.filter(chartInfo)),
    ...group_(
      T("Мои графики"),
      db.custom.map(g => g.id)
    ),
    ...Object.keys(CATALOG).flatMap(k =>
      group_(
        titles[k],
        CATALOG[k].map(c => c[0])
      )
    )
  );
  side.onscroll = () => {
    (pcStats as any).scroll = side.scrollTop;
  };
  const main = el("div", { class: "pc-chart-main" });
  v.append(el("div", { class: "pc-stats" }, side, main));
  side.scrollTop = at;
  statsScreen(main);
}
/* loans side by side: what is owed, what each costs, when it ends */
export function pcLoans(v) {
  if (S.loan || !openLoans().length) return loansScreen(v);
  const bal = balances(),
    book = loanBook(),
    ints = interestBook(),
    year = today.slice(0, 4),
    rows = openLoans().map(l => [l, loanState(l, bal, book)] as const),
    total = rows.reduce((s, [l, st]) => s + exchange(st.owed, l.cur, "BYN"), 0),
    monthly = rows.reduce(
      (s, [l, st]) => s + (st.next ? exchange(st.next.total, l.cur, "BYN") : 0),
      0
    );
  v.append(
    noRateNote(rows.map(([l]) => l.cur)) || "",
    el(
      "div",
      { class: "pc-tiles" },
      card(el("small", {}, T("Долг сейчас")), el("div", { class: "big out" }, money(total))),
      card(el("small", {}, T("Следующие платежи")), el("div", { class: "big" }, money(monthly))),
      card(
        el("small", {}, T("Проценты в {year}", { year }) + " · " + T("все кредиты")),
        el(
          "div",
          { class: "big" },
          money(
            rows.reduce((s, [l]) => s + exchange(interestPaid(l, year, ints) || 0, l.cur, "BYN"), 0)
          )
        )
      ),
      card(
        el("small", {}, T("Проценты впереди")),
        el(
          "div",
          { class: "big" },
          money(
            rows.reduce(
              (s, [l, st]) =>
                s +
                exchange(
                  (st.plan?.rows || [])
                    .filter(r => r.date >= today)
                    .reduce((a, r) => a + r.interest, 0),
                  l.cur,
                  "BYN"
                ),
              0
            )
          )
        )
      )
    ),
    el(
      "div",
      { class: "card pc-records-wide" },
      pcTableOf(
        [
          [T("Кредит")],
          [T("Долг сейчас"), "r"],
          [T("Ставка"), "r"],
          [T("Следующий платёж"), "r"],
          [T("Дата"), "r"],
          [T("Проценты в {year}", { year }), "r"],
          [T("Проценты всего"), "r"],
          [T("Погашение по плану"), "r"],
          [T("Выплачено"), "bar"],
        ],
        rows.map(([l, st]) =>
          pcRow(
            [
              "🏦 " + l.name,
              [money(st.owed, l.cur), "r"],
              [String(rateOn(l, today) / 100).replace(".", ",") + " %", "r"],
              [st.next ? money(st.next.total, l.cur) : "—", "r"],
              [st.next ? ru(st.next.date) : "—", "r"],
              [money(interestPaid(l, year, ints) || 0, l.cur), "r"],
              [st.plan ? money(st.plan.interest, l.cur) : "—", "r"],
              [st.plan ? ru(st.plan.last) : "—", "r"],
              [[share(l.principal ? 1 - st.owed / l.principal : 0)], "bar"],
            ],
            () => {
              S.loan = l.id;
              draw();
            }
          )
        )
      )
    )
  );
  v.append(
    ...[
      el("button", { class: "sec pc-pay", onclick: () => late.loanPaySheet() }, T("Внести платёж")),
      late.owesCard(),
      looseInterest(ints),
      closedList(),
    ].filter(Boolean)
  );
}
const share = (part: number, over = false) => {
  const i = el("i", { class: over ? "over" : part >= 1 ? "done" : "" });
  i.style.width = Math.max(0, Math.min(100, part * 100)) + "%";
  return el("div", { class: "progress", title: Math.round(part * 100) + "%" }, i);
};
/* goals as a table: how far, how much a month, will it be in time */
export function pcGoals(v) {
  if (S.goal || !goals().length) return goalsScreen(v);
  const bal = balances(),
    word = {
      active: T("активна"),
      paused: T("на паузе"),
      completed: T("выполнена"),
      archived: T("в архиве"),
    };
  v.append(
    el(
      "div",
      { class: "card pc-records-wide" },
      pcTableOf(
        [
          [T("Цель")],
          [T("Отложено"), "r"],
          [T("Сумма цели"), "r"],
          [T("Осталось"), "r"],
          [T("Прогресс"), "bar"],
          [T("Срок"), "r"],
          [T("Откладывать в месяц"), "r"],
          [T("Прогноз"), "r"],
          [T("Состояние")],
        ],
        [...goals()]
          .sort((a, b) => +(a.status !== "active") - +(b.status !== "active"))
          .map(g => {
            const p = goalProgress(g, bal);
            return pcRow(
              [
                (g.icon || "🎯") + " " + g.name,
                [money(p.saved, g.cur), "r"],
                [money(p.target, g.cur), "r"],
                [money(p.remaining, g.cur), "r"],
                [[share(p.percent / 100)], "bar"],
                [g.date ? ru(g.date) : "—", "r" + (p.overdue ? " out" : "")],
                [p.perMonth !== null && !p.reached ? money(p.perMonth, g.cur) : "—", "r"],
                [
                  p.forecast
                    ? ru(p.forecast) + (p.onTrack === false ? " · " + T("позже срока") : "")
                    : "—",
                  "r",
                ],
                word[g.status],
              ],
              () => {
                S.goal = g.id;
                draw();
              }
            );
          })
      )
    ),
    el(
      "small",
      { class: "plan-note" },
      T(
        "Цели не добавляют денег к капиталу: они только показывают, на что отложена часть ваших денег."
      )
    )
  );
}
/* bookmarks as a table */
export function pcMarks(v) {
  const l = db.tx.filter(x => x.mark).sort((a, b) => b.date.localeCompare(a.date));
  v.append(
    el(
      "div",
      { class: "card pc-records" },
      l.length
        ? pcTableOf(
            [[T("Дата")], [T("Категория")], [T("Счёт")], [T("Комментарий")], [T("Сумма"), "r"]],
            l.map(x =>
              pcRow(
                [
                  ru(x.date),
                  (x.type < TRF ? emoji(x.cat) + " " : "") + pcWhat(x),
                  aname(x.acc),
                  x.note || "",
                  [pcSign(x), "r " + pcKind(x)],
                ],
                () => openEntry(x)
              )
            )
          )
        : el("small", {}, T("Закладок нет"))
    )
  );
}
SCREENS.home = pcHome;
SCREENS.accounts = pcAccounts;
SCREENS.marks = pcMarks;
SCREENS.stats = v =>
  S.open === "budget_screen" ? pcBudget(v) : S.open === "builder" ? builder(v) : pcStats(v);
SCREENS.budget = pcBudget;
SCREENS.loans = pcLoans;
SCREENS.goals = pcGoals;
