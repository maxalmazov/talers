import { late, provide } from "../late";
import { DICT, T } from "../i18n";
import { uid } from "../core/util";
import { S, balances, db, index, money } from "../core/model";
import {
  card,
  closeSheet,
  confirmBox,
  el,
  notify,
  select,
  sheet,
  switchRow,
  toast,
} from "../ui/dom";
import { currencySelect } from "../core/currency";
import { save } from "../data/storage";

provide({
  get counted() {
    return counted;
  },
  get typeInfo() {
    return typeInfo;
  },
  get typeName() {
    return typeName;
  },
});

export function deletedAccounts(v) {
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
                    late.draw();
                  },
                },
                T("Восстановить")
              ),
              el(
                "button",
                {
                  class: "link out",
                  onclick: () => {
                    const n = db.tx.filter(x => x.acc === a.id || x.to === a.id).length;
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
                        else db.accounts = db.accounts.filter(x => x !== a);
                        if (S.acc === a.id) S.acc = "";
                        index();
                        save();
                        late.draw();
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
export const TYPE_INFO = {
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
export const typeName = g => (TYPE_INFO[g] ? late.L(TYPE_INFO[g].slice(0, 3)) : g),
  typeInfo = g => (TYPE_INFO[g] ? late.L(TYPE_INFO[g].slice(3)) : "");
export const typeHead = g =>
  el("div", { class: "type-head" }, el("b", {}, typeName(g)), el("small", {}, typeInfo(g)));
export const counted = a => !a.gone && !a.excluded;
export function accountSheet(a) {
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
          late.draw();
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
            if (S.acc === a.id) S.acc = "";
            save();
            closeSheet();
            late.draw();
          }),
      },
      T("Удалить счёт")
    )
  );
}
export function accountSettings(v) {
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
          .filter(a => a.group === g)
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
export function newAccountCard() {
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
          late.draw();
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
