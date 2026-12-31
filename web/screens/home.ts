import { late, provide } from "../late";
import { N, T } from "../i18n";
import { $, COLORS, colorAt, EXP, INC, MONTHS, WD, iso, native, parseD, ru } from "../core/util";
import {
  limitTone,
  C,
  S,
  aname,
  balances,
  cname,
  db,
  full,
  group,
  hasKids,
  money,
  num,
  root,
  toByn,
  today,
  worthOf,
  shownBalance,
} from "../core/model";
import { keyShift, pbounds, pkey, sum } from "../core/period";
import { catsOf, emoji } from "../core/categories";
import {
  card,
  closePop,
  closeSheet,
  el,
  notify,
  popup,
  sheet,
  slideIn,
  switchRow,
} from "../ui/dom";
import { noRateNote } from "../ui/rate-line";
import { progress, creditBar } from "../ui/widgets";
import { save } from "../data/storage";
import { CURS, ratesBlock } from "../data/rates";
import { oddTransferCard, oneToOneCard } from "./old-rates";
import { pendingNote } from "../core/recurring";
provide({
  get wc() {
    return wc;
  },
});

export function unreadCard() {
  const l = db.tx.filter(x => x.unread).sort((a, b) => b.date.localeCompare(a.date));
  if (!l.length) return null;
  return el(
    "div",
    { class: "card unread-card" },
    el("h2", {}, T("Непрочитанные") + " · " + l.length),
    ...l.map(x =>
      el(
        "div",
        { class: "row unread-row" },
        el("div", { class: "grow" }, late.record(x)),
        el(
          "button",
          {
            class: "move",
            ariaLabel: T("Прочитано"),
            onclick: () => {
              x.unread = false;
              save();
              late.draw();
            },
          },
          "✓"
        )
      )
    )
  );
}
/* last seven days, stacked by category */
export let weekChart;
/* ===== Settings of the home widgets; month choice on the balance card ===== */
export const WDEF = {
  balance: { picker: true, follow: false, inc: true, exp: true, mbal: true, tot: true },
  rates: { curs: ["usd", "eur", "rub"], use: true },
  chat: { desc: true },
  quick: { count: 8, mode: "freq", cats: [] },
  budget: { cats: 0 },
  week: { days: 7, color: true, legend: true },
  favs: { desc: true },
  topcats: { count: 4, sub: false },
  recent: { count: 5 },
  accounts: { ids: [], zero: true },
};
export const wc = id => ({ ...WDEF[id], ...db.widgets?.[id] });
export const setW = (id, k, v) => {
  ((db.widgets ??= {})[id] ??= {})[k] = v;
  save();
  late.draw();
};
export const homeMonth = () => (wc("balance").picker && S.homeMonth) || pkey(today);
export const monthName = k =>
  MONTHS[+k.slice(5) - 1] + (k.slice(0, 4) === pkey(today).slice(0, 4) ? "" : " " + k.slice(0, 4));
export const setMonth = k => {
  const now = pkey(today);
  S.homeMonth = k >= now ? "" : k;
  late.draw();
};
export function monthChoice() {
  const have = new Set(db.tx.filter(x => x.date <= today).map(x => pkey(x.date)));
  have.add(pkey(today));
  popup(
    el(
      "div",
      { class: "options" },
      ...[...have]
        .sort()
        .reverse()
        .map(k =>
          el(
            "button",
            {
              type: "button",
              class: k === homeMonth() ? "on" : "",
              onclick: () => {
                closePop();
                setMonth(k);
              },
            },
            MONTHS[+k.slice(5) - 1] + " " + k.slice(0, 4)
          )
        )
    )
  );
}
export function balanceCard(total) {
  const w = wc("balance"),
    month = homeMonth(),
    m = db.tx.filter(x => pkey(x.date) === month),
    inc = sum(m, INC),
    exp = sum(m, EXP),
    first = db.homeFirst === "month",
    cell = (n, x) => el("div", {}, el("small", {}, n), el("b", {}, num(x)));
  const picker = w.picker
    ? el(
        "button",
        { type: "button", class: "month-pick", onclick: monthChoice },
        monthName(month) + " ✎"
      )
    : null;
  const note = pendingNote(db.accounts.filter(a => !a.gone && late.counted(a)));
  const box = el(
    "div",
    { class: "card hero" },
    el("div", { class: "row" }, el("small", {}, first ? T("Баланс месяца") : T("Капитал")), picker),
    el("div", { class: "big" }, money(first ? inc - exp : total)),
    noRateNote(
      db.accounts.filter(a => !a.gone && late.counted(a) && balances()[a.id]).map(a => a.cur)
    ),
    el(
      "div",
      { class: "cols" },
      w.inc ? cell(T("Доход за месяц"), inc) : null,
      w.exp ? cell(T("Расход за месяц"), exp) : null,
      w.mbal && !first ? cell(T("Баланс месяца"), inc - exp) : null,
      w.tot && first ? cell(T("Капитал"), total) : null
    ),
    note ? el("small", { class: "pending-note" }, note) : null
  );
  if (w.picker) {
    let x0 = null,
      y0 = 0;
    box.ontouchstart = e => {
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
    };
    box.ontouchend = e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0,
        dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) {
        setMonth(keyShift(month, dx > 0 ? -1 : 1));
        slideIn(document.querySelector(".hero"), dx > 0 ? -1 : 1);
      }
    };
  }
  return box;
}
/** Where to begin, while there is not a single record. */
function startCard() {
  const button = (cls: string, name: string, onclick: () => void) =>
    el("button", { type: "button", class: cls, onclick }, name);
  const c = card(
    el("h2", {}, T("С чего начать")),
    button("main", T("Восстановить копию"), () =>
      native ? native.pickFile() : notify(T("Только на телефоне"))
    ),
    button("sec", T("Добавить счёт с остатком"), () =>
      sheet(T("Счета"), late.newAccountCard(closeSheet))
    ),
    button("sec", T("Записать расход"), () => late.openEntry(null, { type: EXP }))
  );
  c.classList.add("start-card");
  return c;
}

export function home(v) {
  const b = balances(),
    live = db.accounts.filter(a => !a.gone),
    month = wc("balance").follow ? homeMonth() : pkey(today),
    m = db.tx.filter(x => pkey(x.date) === month),
    spent = x => x.type === EXP;
  const total = live.filter(late.counted).reduce((s, a) => s + toByn(worthOf(a, b[a.id]), a.id), 0);
  if (!db.tx.length) v.append(startCard());
  const un = unreadCard();
  if (un) v.append(un);
  for (const [mark, notice] of [
    ["one-to-one", oneToOneCard()],
    ["odd-transfers", oddTransferCard()],
  ] as const)
    if (notice) {
      notice.classList.add(mark);
      v.append(notice);
    }
  const render = {
    balance: () => balanceCard(total),
    rates: ratesBlock,
    chat: () => {
      const c = late.chatCard();
      if (c && !wc("chat").desc) c.querySelector("small")?.remove();
      return c;
    },
    quick: () => {
      const w = wc("quick"),
        ok = id => C[id] && !C[id].gone && !hasKids(id);
      const ids =
        w.mode === "own"
          ? w.cats.filter(ok)
          : group(
              db.tx
                .slice(-600)
                .filter(x => spent(x) && ok(x.cat))
                .map(x => ({ ...x, byn: 1 })),
              x => x.cat
            )
              .slice(0, w.count)
              .map(x => x[0]);
      return card(
        el("h2", {}, T("Быстрый расход")),
        el(
          "div",
          { class: "cats", style: "margin-bottom:0" },
          ...ids.map(id =>
            el(
              "button",
              { onclick: () => late.openEntry(null, { cat: id }) },
              el("div", { class: "ico" }, emoji(id)),
              cname(id)
            )
          )
        )
      );
    },
    budget: () => {
      const lim = late.budgetFor(month);
      if (!lim.total) return;
      const list = db.tx.filter(x => spent(x) && pkey(x.date) === month),
        of = id => list.reduce((s, x) => (x.cat === id || root(x.cat) === id ? s + x.byn : s), 0),
        n = wc("budget").cats;
      const ids = Object.keys(lim)
        .filter(k => C[k])
        .sort((a, c) => of(c) / lim[c] - of(a) / lim[a])
        .slice(0, n);
      return el(
        "div",
        {
          class: "card tap",
          onclick: () => {
            S.tab = "stats";
            S.open = "budget_screen";
            S.anchor = pbounds(month)[0];
            late.draw();
          },
        },
        el("h2", {}, T("Бюджет · ") + monthName(month)),
        progress(sum(list, EXP), lim.total),
        ...ids.map(id =>
          el("div", { class: "item" }, el("div", {}, cname(id)), progress(of(id), lim[id]))
        )
      );
    },
    week: weekBlock,
    upcoming: () => late.upcomingBlock(),
    goals: () => late.goalsBlock(),
    loans: () => late.loansBlock(),
    favs: () => {
      const l = db.favs.map(late.chartInfo).filter(Boolean);
      if (!l.length) return null;
      const c = card(
        el(
          "div",
          { class: "row" },
          el("h2", {}, T("Избранные графики")),
          el(
            "button",
            {
              class: "link",
              onclick: () => {
                S.tab = "settings";
                S.edited = "favs";
                late.draw();
              },
            },
            "✎"
          )
        ),
        ...l.map(late.chartRow)
      );
      if (!wc("favs").desc)
        c.querySelectorAll(".item small:not(:last-child), .grow small").forEach(x => x.remove());
      return c;
    },
    topcats: () => {
      const w = wc("topcats"),
        g = group(m.filter(spent), x => (w.sub ? x.cat : root(x.cat))).slice(0, w.count),
        hi = g[0]?.[1] || 1;
      return g.length
        ? card(
            el(
              "h2",
              {},
              month === pkey(today)
                ? T("Главное в этом месяце")
                : T("Главные категории месяца") + " · " + monthName(month)
            ),
            ...g.map(([id, s]) => {
              const bar = el("i");
              bar.style.width = (s / hi) * 100 + "%";
              return el(
                "div",
                { class: "row item" },
                el("div", { class: "ico" }, emoji(id)),
                el(
                  "div",
                  { class: "grow" },
                  el("div", { class: "row" }, el("span", {}, cname(id)), el("b", {}, num(s))),
                  el("div", { class: "progress" }, bar)
                )
              );
            })
          )
        : null;
    },
    recent: () =>
      card(
        el(
          "div",
          { class: "row" },
          el("h2", {}, T("Последние записи")),
          el(
            "button",
            {
              class: "link",
              onclick: () => {
                S.tab = "records";
                S.sub = "days";
                late.draw();
              },
            },
            T("Все")
          )
        ),
        ...db.tx
          .filter(x => x.date <= today)
          .slice(-wc("recent").count)
          .reverse()
          .map(late.record)
      ),
    accounts: () => {
      const w = wc("accounts"),
        note = late.accountNotes();
      return card(
        el("h2", {}, T("Мои счета")),
        ...live
          .filter(
            a =>
              !a.hidden &&
              (!w.ids.length || w.ids.includes(a.id)) &&
              (!w.zero || Math.abs(shownBalance(a, b[a.id])) > 0)
          )
          .map(a =>
            el(
              "div",
              { class: "row item" },
              el("div", { class: "grow" }, a.name, creditBar(a, b[a.id]), note(a)),
              el(
                "div",
                { class: "sum " + limitTone(a, b[a.id]) },
                money(shownBalance(a, b[a.id]), a.cur)
              )
            )
          )
      );
    },
  };
  late.blocks(
    v,
    "home",
    Object.fromEntries(
      Object.entries(render).map(([id, f]) => [
        id,
        () => {
          const n = f();
          if (!n) return n;
          const t = wc(id).title,
            h = n.querySelector("h2");
          if (t && h) h.textContent = t;
          n.dataset.widget = id;
          n.oncontextmenu = e => {
            e.preventDefault();
            widgetSheet(id);
          };
          return n;
        },
      ])
    )
  );
}
export function weekBlock() {
  const w = wc("week"),
    days = [...Array(w.days)].map((_, i) => {
      const d = parseD(today);
      d.setDate(d.getDate() - w.days + 1 + i);
      return iso(d);
    }),
    list = db.tx.filter(x => x.type === EXP && x.date >= days[0] && x.date <= today);
  const total = list.reduce((s, x) => s + x.byn, 0),
    head = el(
      "div",
      { class: "row" },
      el("h2", {}, T("Расходы за {n} дней", { n: w.days })),
      el("b", {}, num(total))
    );
  if (!list.length) return card(head, el("small", {}, T("Нет расходов за эти дни")));
  const ranked = group(list, x => root(x.cat)).map(x => x[0]),
    top = db.joinSmall && ranked.length > 7 ? ranked.slice(0, 6) : ranked,
    keys = top.length < ranked.length ? [...top, null] : top;
  const data = match =>
    days.map(
      d => list.reduce((s, x) => (x.date === d && match(x) ? s + x.byn : s), 0) / 100 || null
    );
  const sets = w.color
    ? keys.map((k, i) => ({
        label: k === null ? T("Другое") : cname(k),
        backgroundColor: colorAt(i),
        data: data(x => (k === null ? !top.includes(root(x.cat)) : root(x.cat) === k)),
      }))
    : [{ label: T("Расход"), backgroundColor: COLORS[0], data: data(() => true) }];
  const c = el("canvas"),
    box = el(
      "div",
      { class: "box", style: "height:" + (w.color && w.legend ? 250 : 190) + "px" },
      c
    ),
    name = d => (w.days > 7 ? String(+d.slice(8)) : WD[(parseD(d).getDay() + 6) % 7]);
  setTimeout(() => {
    if (!c.isConnected || !window.Chart) return;
    weekChart?.destroy();
    weekChart = new Chart(c, {
      type: "bar",
      data: { labels: days.map(name), datasets: sets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 300 },
        interaction: { mode: "index", intersect: false },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true } },
          y: { stacked: true, beginAtZero: true, ticks: { maxTicksLimit: 4 } },
        },
        plugins: {
          legend: {
            display: w.color && w.legend,
            position: "bottom",
            labels: { usePointStyle: true, pointStyle: "circle", boxWidth: 8, boxHeight: 8 },
          },
          tooltip: {
            filter: a => a.raw > 0,
            itemSort: (a, b) => b.raw - a.raw,
            callbacks: {
              footer: a =>
                a.length > 1
                  ? T("Всего") + ": " + money(a.reduce((s, x) => s + Math.round(x.raw * 100), 0))
                  : "",
              title: a =>
                WD[(parseD(days[a[0].dataIndex]).getDay() + 6) % 7] +
                ", " +
                ru(days[a[0].dataIndex]),
              label: a => a.dataset.label + ": " + money(Math.round(a.raw * 100)),
            },
          },
        },
      },
    });
  }, 0);
  return card(head, box, el("small", {}, T("Нажмите на день, чтобы увидеть расходы.")));
}
export function widgetSheet(id) {
  const w = wc(id),
    name = late.LAYOUTS.home[1].find(x => x[0] === id)[1],
    again = () => widgetSheet(id),
    set = (k, v) => {
      setW(id, k, v);
      again();
    };
  const seg = (title, value, list, on) => [
    el("small", {}, title),
    el(
      "div",
      { class: "seg", style: "margin-top:4px" },
      ...list.map(([x, n]) =>
        el("button", { type: "button", class: value === x ? "on" : "", onclick: () => on(x) }, n)
      )
    ),
  ];
  const sw = (title, k, hint?) =>
    switchRow(T(title), hint ? T(hint) : "", !!w[k], () => set(k, !w[k]));
  const nums = list => list.map(n => [n, String(n)]);
  const button = (label, on) => el("button", { class: "sec", onclick: on }, label);
  let body = [];
  if (id === "balance")
    body = [
      ...seg(
        T("Крупная сумма"),
        db.homeFirst || "total",
        [
          ["total", T("Капитал")],
          ["month", T("Баланс месяца")],
        ],
        x => {
          db.homeFirst = x;
          save();
          late.draw();
          again();
        }
      ),
      sw(N("Выбор месяца"), "picker", N("Нажмите на месяц в карточке или смахните её в сторону")),
      sw(
        N("Другие виджеты следуют за месяцем"),
        "follow",
        N("Бюджет и главные категории покажут выбранный месяц")
      ),
      sw(N("Доход"), "inc"),
      sw(N("Расход"), "exp"),
      sw(N("Баланс месяца"), "mbal"),
      sw(N("Капитал"), "tot"),
    ];
  if (id === "rates")
    body = [
      ...seg(
        T("Банк по умолчанию"),
        db.rtab || "nbrb",
        [
          ["nbrb", T("Нацбанк")],
          ["bsb", T("БСБ")],
          ["mtbank", T("МТБ")],
        ],
        x => {
          db.rtab = x;
          save();
          late.draw();
          again();
        }
      ),
      el("small", {}, T("Валюты")),
      el(
        "div",
        { class: "pills", style: "margin-top:6px" },
        ...CURS.map(([k, n]) =>
          el(
            "button",
            {
              class: "pill" + (w.curs.includes(k) ? " on" : ""),
              onclick: () => {
                const l = w.curs.includes(k) ? w.curs.filter(x => x !== k) : [...w.curs, k];
                if (l.length) set("curs", l);
              },
            },
            n
          )
        )
      ),
      sw(N("Кнопка «Использовать курс НБРБ»"), "use"),
    ];
  if (id === "chat") body = [sw(N("Показывать описание"), "desc")];
  if (id === "quick")
    body = [
      ...seg(
        T("Какие категории"),
        w.mode,
        [
          ["freq", T("Частые")],
          ["own", T("Выбранные")],
        ],
        x => set("mode", x)
      ),
      ...(w.mode === "freq"
        ? seg(T("Сколько категорий"), w.count, nums([4, 8, 12, 16]), x => set("count", x))
        : [
            button(T("Выбрать категории") + " (" + w.cats.length + ")", () =>
              late.pickMany(
                T("Выбрать категории"),
                catsOf(EXP)
                  .filter(c => !hasKids(c.id))
                  .map(c => [c.id, full(c.id)]),
                w.cats,
                l => {
                  setW(id, "cats", l);
                  again();
                }
              )
            ),
          ]),
    ];
  if (id === "budget")
    body = seg(
      T("Категории под общей суммой"),
      w.cats,
      [
        [0, T("Нет")],
        [3, "3"],
        [5, "5"],
        [8, "8"],
      ],
      x => set("cats", x)
    );
  if (id === "week")
    body = [
      ...seg(T("Период, дней"), w.days, nums([7, 14, 30]), x => set("days", x)),
      sw(N("Цвета по категориям"), "color"),
      sw(N("Легенда"), "legend"),
    ];
  if (id === "favs")
    body = [
      sw(N("Показывать описание"), "desc"),
      button(T("Выбрать графики и порядок"), () => {
        closeSheet();
        S.tab = "settings";
        S.edited = "favs";
        late.draw();
      }),
    ];
  if (id === "topcats")
    body = [
      ...seg(T("Сколько категорий"), w.count, nums([3, 4, 6, 8]), x => set("count", x)),
      sw(N("Только подкатегории отдельно"), "sub"),
    ];
  if (id === "recent")
    body = seg(T("Сколько записей"), w.count, nums([3, 5, 10, 20]), x => set("count", x));
  if (id === "accounts")
    body = [
      button(T("Какие счета") + ": " + (w.ids.length || T("Все")), () =>
        late.pickMany(
          T("Какие счета"),
          db.accounts.filter(a => !a.gone && !a.hidden).map(a => [a.id, aname(a.id)]),
          w.ids,
          l => {
            setW(id, "ids", l);
            again();
          }
        )
      ),
      sw(N("Скрывать нулевые"), "zero"),
    ];
  const title =
    id === "balance"
      ? null
      : el("input", {
          placeholder: T("Свой заголовок (пусто — обычный)"),
          value: w.title || "",
          maxLength: 40,
        });
  if (title) title.onchange = () => setW(id, "title", title.value.trim());
  sheet(
    name,
    title,
    ...body,
    el("button", { class: "main", style: "margin-top:10px", onclick: closeSheet }, T("Готово")),
    el(
      "button",
      {
        class: "sec out",
        onclick: () => {
          const l = late.layout("home");
          l.find(x => x.id === id).on = false;
          late.setLayout("home", l);
          closeSheet();
          late.draw();
        },
      },
      T("Убрать с главной")
    )
  );
  /* every change is saved at once */
  $("sheet").dataset.live = "1";
}
