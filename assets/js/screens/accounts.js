"use strict";
/* Accounts */
function accountsScreen(v) {
  const b = balances(),
    live = db.accounts.filter(a => !a.gone),
    line = a =>
      el(
        "div",
        {
          class: "row item tap",
          onclick: () => {
            S.acc = a.id;
            S.mode = "month";
            S.tab = "records";
            S.sub = "days";
            draw();
          },
        },
        el("div", { class: "grow" }, a.name),
        el("div", { class: "sum " + ((b[a.id] || 0) < 0 ? "out" : "") }, money(b[a.id] || 0, a.cur))
      );
  const worth = l => l.filter(counted).reduce((s, a) => s + toByn(b[a.id] || 0, a.id), 0);
  blocks(v, "accounts", {
    capital: () => capitalCard(live, b),
    groups: () =>
      [...new Set(live.map(a => a.group))]
        .map(g => {
          const l = live.filter(a => a.group == g && !a.hidden);
          return l.length
            ? card(
                el(
                  "div",
                  { class: "row" },
                  el("h2", {}, typeName(g)),
                  el("small", {}, money(worth(live.filter(a => a.group == g))))
                ),
                el("small", { class: "type-note" }, typeInfo(g)),
                ...l.map(line)
              )
            : null;
        })
        .concat(
          el(
            "button",
            {
              class: "sec",
              onclick: () => {
                S.tab = "settings";
                S.edited = "accs";
                draw();
              },
            },
            T("Настроить счета")
          )
        ),
    hidden: () => {
      const rest = db.accounts.filter(a => a.hidden && !a.gone);
      return rest.length
        ? card(el("details", {}, el("summary", {}, T("Скрытые счета")), ...rest.map(line)))
        : null;
    },
  });
}
/* The capital card looks the same whatever it counts; what it counts is chosen in the settings. */
const CAP_VIEWS = () => [
  ["total", T("Все счета, на сегодня")],
  ["accounts", T("Выбранные счета")],
  ["months", T("На конец месяца")],
];
/* the month for "months": a chosen one, or the previous one by default */
const capMonths = () =>
  netByMonth([], 25)
    .map(x => x[0])
    .slice(0, -1)
    .reverse();
const capMonthName = k => MONTHS[+k.slice(5) - 1] + " " + k.slice(0, 4);
function capitalCard(live, b) {
  const view = db.capView || "total";
  let list = live.filter(counted),
    balance = a => toByn(b[a.id] || 0, a.id),
    label = T("Капитал");
  if (view == "accounts" && db.capAccs) {
    list = list.filter(a => db.capAccs.includes(a.id));
    label += " · " + T("выбранные счета");
  }
  if (view == "months") {
    const k = db.capMonth || capMonths()[0],
      end = pbounds(k)[1],
      have = {};
    for (const x of db.tx)
      if (x.date <= end) for (const [a, v] of moves(x)) have[a] = (have[a] || 0) + v;
    balance = a => toByn(have[a.id] || 0, a.id);
    label += " · " + capMonthName(k);
  }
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
    el(
      "div",
      { class: "cols" },
      el("div", {}, el("small", {}, T("Активы")), el("b", {}, num(total(v => v > 0)))),
      el("div", {}, el("small", {}, T("Долги")), el("b", {}, num(total(v => v < 0))))
    )
  );
}
/* the same settings over the card, which follows every change */
function capitalSheet() {
  const box = el("div", {}),
    fill = () => {
      box.replaceChildren();
      capitalSettings(box, () => {
        draw();
        fill();
      });
    };
  fill();
  sheet(
    T("Что считать в капитале"),
    box,
    el("button", { type: "button", class: "main", onclick: closeSheet }, T("Готово"))
  );
}
function capitalSettings(v, changed = draw) {
  const view = db.capView || "total",
    all = db.accounts.filter(counted);
  const box = card(
    el("small", {}, T("Что считать в карточке")),
    select(view, CAP_VIEWS(), x => {
      db.capView = x;
      save();
      changed();
    })
  );
  v.append(box);
  if (view == "months")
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
  if (view == "accounts") {
    const picked = new Set(
        all.filter(a => !db.capAccs || db.capAccs.includes(a.id)).map(a => a.id)
      ),
      bal = balances();
    v.append(
      card(
        ...all.map(a =>
          switchRow(a.name, money(bal[a.id] || 0, a.cur), picked.has(a.id), on => {
            on ? picked.add(a.id) : picked.delete(a.id);
            db.capAccs = picked.size == all.length ? null : [...picked];
            save();
            draw();
          })
        )
      )
    );
  }
}
/* [month, net worth at its end] for the last n months, at today's rates */
function netByMonth(accounts, n) {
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
    const end = pbounds(k)[1];
    for (; at < steps.length && steps[at].date <= end; at++)
      for (const [a, v] of moves(steps[at])) if (ids.has(a)) have[a] = (have[a] || 0) + v;
    return [k, Object.entries(have).reduce((s, [a, v]) => s + toByn(v, a), 0)];
  });
}
function deletedAccounts(v) {
  const l = db.accounts.filter(a => a.gone && !a.purged),
    b = balances();
  v.append(
    card(
      ...(l.length
        ? l.map(a =>
            el(
              "div",
              { class: "row item" },
              el("div", { class: "grow" }, a.name, el("small", {}, money(b[a.id] || 0, a.cur))),
              el(
                "button",
                {
                  class: "link",
                  onclick: () => {
                    a.gone = false;
                    save();
                    draw();
                  },
                },
                T("Восстановить")
              ),
              el(
                "button",
                {
                  class: "link out",
                  onclick: () => {
                    const n = db.tx.filter(x => x.acc == a.id || x.to == a.id).length;
                    confirmBox(
                      T("Удалить счёт совсем?") +
                        "\n" +
                        a.name +
                        "\n\n" +
                        T("Он пропадёт из всех списков. Записей с ним: ") +
                        n +
                        T(". Записи и балансы других счетов не изменятся."),
                      () => {
                        if (n) a.purged = true;
                        else db.accounts = db.accounts.filter(x => x != a);
                        if (S.acc == a.id) S.acc = "";
                        index();
                        save();
                        draw();
                      }
                    );
                  },
                },
                T("Удалить совсем")
              )
            )
          )
        : [el("small", {}, T("Нет удалённых счетов"))])
    )
  );
}
/* ===== Accounts settings, history, rates ===== */
const TYPE_INFO = {
  Cash: [
    "Наличные",
    "Cash",
    "Наяўныя",
    "Деньги на руках. Остаток прибавляется к капиталу.",
    "Money in hand. The balance adds to net worth.",
    "Грошы на руках. Астатак дадаецца да капіталу.",
  ],
  Accounts: [
    "Счета и карты",
    "Accounts and cards",
    "Рахункі і карткі",
    "Текущие счета и карты для повседневных платежей. Остаток прибавляется к капиталу, минус уменьшает его.",
    "Everyday accounts and cards. A positive balance adds to net worth, a negative one reduces it.",
    "Бягучыя рахункі і карткі. Астатак дадаецца да капіталу, мінус памяншае яго.",
  ],
  Card: [
    "Карты",
    "Cards",
    "Карткі",
    "Платёжные карты. Остаток входит в капитал со своим знаком.",
    "Payment cards. The balance enters net worth with its sign.",
    "Плацежныя карткі. Астатак уваходзіць у капітал са сваім знакам.",
  ],
  "Debit Card": [
    "Дебетовые карты",
    "Debit cards",
    "Дэбетавыя карткі",
    "Карты с вашими деньгами. Остаток входит в капитал со своим знаком.",
    "Cards holding your own money. The balance enters net worth with its sign.",
    "Карткі з вашымі грашыма. Астатак уваходзіць у капітал.",
  ],
  Savings: [
    "Сбережения",
    "Savings",
    "Зберажэнні",
    "Накопления и валюта. Прибавляются к капиталу, валюта пересчитывается в Br по курсу из настроек.",
    "Savings and foreign currency. They add to net worth; currency is converted to Br at the rate in settings.",
    "Зберажэнні і валюта. Дадаюцца да капіталу, валюта пералічваецца ў Br па курсе з налад.",
  ],
  Loan: [
    "Кредиты и долги",
    "Loans and debts",
    "Крэдыты і даўгі",
    "Минус — сколько должны вы, плюс — сколько должны вам. Долг уменьшает капитал. Платёж по кредиту — это перевод, не расход.",
    "Negative is what you owe, positive is what you are owed. Debt reduces net worth. A loan payment is a transfer, not an expense.",
    "Мінус — колькі павінны вы, плюс — колькі павінны вам. Плацёж па крэдыце — гэта перавод, не расход.",
  ],
  Overdrafts: [
    "Овердрафт и рассрочка",
    "Overdraft and instalments",
    "Авердрафт і растэрміноўка",
    "Кредитные лимиты и рассрочка. Отрицательный остаток — долг, он уменьшает капитал.",
    "Credit limits and instalments. A negative balance is debt and reduces net worth.",
    "Крэдытныя ліміты і растэрміноўка. Адмоўны астатак — доўг, ён памяншае капітал.",
  ],
  "Top-Up/Prepaid": [
    "Предоплаченные",
    "Prepaid",
    "Перадаплатныя",
    "Пополняемые карты и кошельки. Остаток входит в капитал.",
    "Top-up cards and wallets. The balance enters net worth.",
    "Папаўняльныя карткі і кашалькі. Астатак уваходзіць у капітал.",
  ],
  Investments: [
    "Инвестиции",
    "Investments",
    "Інвестыцыі",
    "Вложения, в том числе криптовалюта. Прибавляются к капиталу по курсу из настроек; рыночные колебания сами не учитываются.",
    "Investments, including crypto. They add to net worth at the rate in settings; market moves are not tracked.",
    "Укладанні. Дадаюцца да капіталу па курсе з налад; рынкавыя змены самі не ўлічваюцца.",
  ],
  Insurance: [
    "Страхование",
    "Insurance",
    "Страхаванне",
    "Страховые накопления. Остаток входит в капитал.",
    "Insurance savings. The balance enters net worth.",
    "Страхавыя зберажэнні. Астатак уваходзіць у капітал.",
  ],
  Others: [
    "Прочее",
    "Other",
    "Іншае",
    "Всё остальное. Остаток входит в капитал со своим знаком.",
    "Everything else. The balance enters net worth with its sign.",
    "Усё астатняе. Астатак уваходзіць у капітал.",
  ],
};
const typeName = g => (TYPE_INFO[g] ? L(TYPE_INFO[g].slice(0, 3)) : g),
  typeInfo = g => (TYPE_INFO[g] ? L(TYPE_INFO[g].slice(3)) : "");
const typeHead = g =>
  el("div", { class: "type-head" }, el("b", {}, typeName(g)), el("small", {}, typeInfo(g)));
const counted = a => !a.gone && !a.excluded;
function accountSheet(a) {
  let group = a.group,
    hidden = !!a.hidden,
    excluded = !!a.excluded;
  const name = el("input", { value: a.name, maxLength: 40, placeholder: T("Название счёта") }),
    about = el("small", { style: "display:block;margin:0 4px 6px" }, typeInfo(group));
  const groups = [...new Set([...db.accounts.map(x => x.group), ...Object.keys(TYPE_INFO)])];
  sheet(
    T("Настройки счёта"),
    el("small", {}, T("Название счёта")),
    name,
    el("small", {}, T("Тип счёта")),
    select(
      group,
      groups.map(g => [g, typeName(g)]),
      g => {
        group = g;
        about.textContent = typeInfo(g);
      }
    ),
    about,
    switchRow(
      T("Скрыть из списков"),
      T(
        "Счёт не виден при выборе и на экране «Счета» (только в разделе скрытых). На суммы это не влияет."
      ),
      hidden,
      v => (hidden = v)
    ),
    switchRow(
      T("Учитывать в общих итогах"),
      T(
        "Остаток входит в общий баланс, капитал, активы и долги. Доходы и расходы по счёту считаются всегда."
      ),
      !excluded,
      v => (excluded = !v)
    ),
    el(
      "button",
      {
        class: "main",
        style: "margin-top:12px",
        onclick: () => {
          const n = name.value.trim();
          if (!n) return toast(T("Введите название"));
          Object.assign(a, { name: n, group, hidden, excluded });
          index();
          save();
          closeSheet();
          draw();
        },
      },
      T("Сохранить")
    ),
    el(
      "button",
      {
        class: "sec out",
        onclick: () =>
          confirmBox(T("Переместить в удалённые?") + "\n" + a.name, () => {
            a.gone = true;
            if (S.acc == a.id) S.acc = "";
            save();
            closeSheet();
            draw();
          }),
      },
      T("Удалить счёт")
    )
  );
}
function accountSettings(v) {
  const b = balances(),
    live = db.accounts.filter(a => !a.gone);
  v.append(
    el(
      "small",
      { style: "display:block;margin:0 4px 10px" },
      T("Нажмите на счёт, чтобы изменить его.")
    )
  );
  for (const g of [...new Set(live.map(a => a.group))])
    v.append(
      card(
        typeHead(g),
        ...live
          .filter(a => a.group == g)
          .map(a =>
            el(
              "div",
              { class: "row item tap", onclick: () => accountSheet(a) },
              el(
                "div",
                { class: "grow" },
                a.name,
                el(
                  "small",
                  {},
                  [
                    money(b[a.id] || 0, a.cur),
                    a.hidden ? T("скрыт") : "",
                    a.excluded ? T("не в итогах") : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                )
              ),
              el("small", {}, "✎")
            )
          )
      )
    );
  v.append(el("h2", { style: "margin:14px 4px 10px" }, T("Удалённые счета")));
  deletedAccounts(v);
  v.append(newAccountCard());
}
function newAccountCard() {
  const name = el("input", { placeholder: T("Название счёта") }),
    cur = currencySelect(),
    first = db.accounts[0]?.group || "Accounts",
    about = el("small", { style: "display:block;margin:0 4px 10px" }, typeInfo(first)),
    grp = select(
      first,
      [...new Set([...db.accounts.map(a => a.group), ...Object.keys(TYPE_INFO)])].map(g => [
        g,
        typeName(g),
      ]),
      g => (about.textContent = typeInfo(g))
    );
  return card(
    el("h2", {}, T("Новый счёт")),
    name,
    grp,
    about,
    cur,
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          const n = name.value.trim();
          if (!n) return notify(T("Введите название"));
          db.accounts.push({ id: uid(), name: n, group: grp.value, cur: cur.cur });
          index();
          save();
          notify(T("Счёт добавлен"));
          draw();
        },
      },
      T("Добавить счёт")
    )
  );
}
Object.assign(DICT, {
  "Все счета, на сегодня": ["All accounts, today", "Усе рахункі, на сёння"],
  "Выбранные счета": ["Chosen accounts", "Выбраныя рахункі"],
  "выбранные счета": ["chosen accounts", "выбраныя рахункі"],
  "На конец месяца": ["At the end of a month", "На канец месяца"],
  "Что считать в карточке": ["What the card counts", "Што лічыць у картцы"],
  Месяц: ["Month", "Месяц"],
  "Прошлый месяц": ["Last month", "Мінулы месяц"],
  "Прошлые остатки пересчитываются по сегодняшнему курсу.": [
    "Past balances are converted at today's rates.",
    "Мінулыя астаткі пералічваюцца па сённяшнім курсе.",
  ],
  "Капитал на экране «Счета»": ["Net worth on Accounts", "Капітал на экране «Рахункі»"],
  "Все счета, выбранные или на конец месяца": [
    "All accounts, chosen ones or at a month's end",
    "Усе рахункі, выбраныя або на канец месяца",
  ],
});
Object.assign(DICT, {
  Настроить: ["Set up", "Наладзіць"],
  "Что считать в капитале": ["What net worth counts", "Што лічыць у капітале"],
});
