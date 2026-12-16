import { DICT, T } from "../i18n";
import { ADJ, COLORS, EXP, INC, MONTHS, MS, TRF, ru } from "../core/util";
import { A, C, S, aname, balances, db, full, money, num, root, toByn, today } from "../core/model";
import { pkey } from "../core/period";
import { catsOf, emoji } from "../core/categories";
import { card, el } from "../ui/dom";
import { catSelect, progress } from "../ui/widgets";
import { digits, sym } from "../core/currency";
import { home, wc } from "../screens/home";
import { openEntry } from "../screens/records";
import { capitalCard, netByMonth } from "../screens/capital";
import { accountSheet, counted, typeInfo, typeName } from "../screens/accounts-edit";
import { CATALOG, chartInfo, openChart } from "../screens/stats-catalog";
import { statsScreen } from "../screens/stats";
import { builder, openBuilder } from "../screens/builder";
import { askBudget, baseBudget, budgetFor, planCard } from "../screens/budget";
import { LAYOUTS } from "../screens/settings";
import { SCREENS, draw } from "../main";
import { pcBlank } from "./filters";
import { pcArea, pcCharts, pcConfig, pcCss } from "./board";
import { pcR, setPcPeriod } from "./table";

/* Pages laid out for a wide screen: tables and columns instead of the phone's one long list. */
export const pcTableOf = (cols, rows, cls = "") =>
  el(
    "table",
    { class: "pc-table " + cls },
    el("thead", {}, el("tr", {}, ...cols.map(([n, c]) => el("th", { class: c || "" }, n)))),
    el("tbody", {}, ...rows)
  );
export const pcRow = (cells, on?, cls = "") => {
  const tr = el(
    "tr",
    { class: cls },
    ...cells.map(c =>
      Array.isArray(c)
        ? el("td", { class: c[1] }, ...[].concat(c[0]).filter(x => x != null))
        : el("td", {}, c)
    )
  );
  if (on) {
    tr.tabIndex = 0;
    tr.classList.add("go");
    tr.onclick = on;
    tr.onkeydown = e => {
      if (e.key === "Enter") on();
    };
  }
  return tr;
};
export const pcSign = x => {
  const cur = A[x.acc] ? A[x.acc].cur : "BYN";
  return (
    (x.type === INC ? "+" : x.type === EXP ? "−" : "") +
    num(x.amt, digits(cur)) +
    (cur === "BYN" ? "" : " " + sym(cur))
  );
};
export const pcKind = x => (x.type === INC ? "in" : x.type === EXP ? "out" : "");
export const pcWhat = x =>
  x.type === TRF
    ? aname(x.acc) + " → " + aname(x.to)
    : x.type === ADJ
      ? T("Корректировка баланса")
      : x.cat
        ? full(x.cat)
        : "";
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
            [aname(a.id), [money(b[a.id] || 0, a.cur), "r " + ((b[a.id] || 0) < 0 ? "out" : "")]],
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
  const b = balances(),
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
  for (const g of [...new Set(live.map(a => a.group))]) {
    const l = live.filter(a => a.group === g);
    rows.push(
      el(
        "tr",
        { class: "group-row", title: typeInfo(g) },
        el("td", { colSpan: 5 }, typeName(g)),
        el(
          "td",
          { class: "r" },
          money(l.filter(counted).reduce((s, a) => s + toByn(b[a.id] || 0, a.id), 0))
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
              ],
              "",
            ],
            cur,
            [i ? "+" + num(i, digits(cur)) : "", "r in"],
            [e ? "−" + num(e, digits(cur)) : "", "r out"],
            [String(counts[a.id] || 0), "r"],
            [money(b[a.id] || 0, a.cur), "r " + ((b[a.id] || 0) < 0 ? "out" : "")],
            [cur === "BYN" ? "" : money(toByn(b[a.id] || 0, a.id)), "r"],
            [[edit], "r"],
          ],
          () => pcOpenAccount(a.id)
        )
      );
    }
  }
  const table = el(
    "div",
    { class: "card pc-records" },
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
      .filter(a => counted(a) && toByn(b[a.id] || 0, a.id) > 0)
      .map(a => [a, toByn(b[a.id], a.id)] as any[])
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
          el("h2", {}, T("Общий баланс по месяцам")),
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
              label: T("Общий баланс"),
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
                backgroundColor: parts.map((x, i) => COLORS[i % 16]),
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
  const titles = Object.fromEntries(LAYOUTS.stats[1]),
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
Object.assign(DICT, {
  Остаток: ["Balance", "Астатак"],
  "Вне бюджета категорий": ["Outside category budgets", "Па-за бюджэтам катэгорый"],
  Потрачено: ["Spent", "Патрачана"],
  скрытый: ["hidden", "схаваны"],
  "вне итогов": ["not in totals", "па-за вынікамі"],
  "В рублях": ["In BYN", "У рублях"],
  "Где лежат деньги": ["Where the money is", "Дзе ляжаць грошы"],
  Записей: ["Records", "Запісаў"],
});
