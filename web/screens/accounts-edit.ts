import { late, provide } from "../late";
import { N, T } from "../i18n";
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
/** Account types: name and description, in Russian. */
export const TYPE_INFO: Record<string, [string, string]> = {
  Cash: [N("Наличные"), N("Деньги на руках. Остаток прибавляется к капиталу.")],
  Accounts: [
    N("Счета и карты"),
    N(
      "Текущие счета и карты для повседневных платежей. Остаток прибавляется к капиталу, минус уменьшает его."
    ),
  ],
  Card: [N("Карты"), N("Платёжные карты. Остаток входит в капитал со своим знаком.")],
  "Debit Card": [
    N("Дебетовые карты"),
    N("Карты с вашими деньгами. Остаток входит в капитал со своим знаком."),
  ],
  Savings: [
    N("Сбережения"),
    N(
      "Накопления и валюта. Прибавляются к капиталу, валюта пересчитывается в Br по курсу из настроек."
    ),
  ],
  Loan: [
    N("Кредиты и долги"),
    N(
      "Минус — сколько должны вы, плюс — сколько должны вам. Долг уменьшает капитал. Платёж по кредиту — это перевод, не расход."
    ),
  ],
  Overdrafts: [
    N("Овердрафт и рассрочка"),
    N("Кредитные лимиты и рассрочка. Отрицательный остаток — долг, он уменьшает капитал."),
  ],
  "Top-Up/Prepaid": [
    N("Предоплаченные"),
    N("Пополняемые карты и кошельки. Остаток входит в капитал."),
  ],
  Investments: [
    N("Инвестиции"),
    N(
      "Вложения, в том числе криптовалюта. Прибавляются к капиталу по курсу из настроек; рыночные колебания сами не учитываются."
    ),
  ],
  Insurance: [N("Страхование"), N("Страховые накопления. Остаток входит в капитал.")],
  Others: [N("Прочее"), N("Всё остальное. Остаток входит в капитал со своим знаком.")],
};
export const typeName = g => (TYPE_INFO[g] ? T(TYPE_INFO[g][0]) : g),
  typeInfo = g => (TYPE_INFO[g] ? T(TYPE_INFO[g][1]) : "");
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
