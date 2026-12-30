import { late, provide } from "../late";
import { N, T } from "../i18n";
import { uid } from "../core/util";
import {
  S,
  balances,
  db,
  index,
  money,
  toByn,
  shownBalance,
  worthOf,
  creditSide,
  credit,
  canHaveLimit,
  typeOf,
} from "../core/model";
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
import { rateNeed } from "../ui/rate-line";
import { save } from "../data/storage";
import { typedAmount } from "./entry";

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
    N(
      "Чужие деньги с лимитом: карта рассрочки, кредитная карта, овердрафт. Укажите лимит, и счёт покажет, сколько погасить и сколько ещё можно потратить."
    ),
  ],
  "Top-Up/Prepaid": [
    N("Предоплаченные"),
    N("Пополняемые карты и кошельки. Остаток входит в капитал."),
  ],
  Investments: [
    N("Инвестиции"),
    N(
      "Акции, фонды, криптовалюта. Добавьте количество и цену: прибыль или убыток войдут в остаток и капитал. Цены обновляете вы."
    ),
  ],
  Insurance: [N("Страхование"), N("Страховые накопления. Остаток входит в капитал.")],
  Others: [N("Прочее"), N("Всё остальное. Остаток входит в капитал со своим знаком.")],
};
export const typeName = g => (TYPE_INFO[typeOf(g)] ? T(TYPE_INFO[typeOf(g)][0]) : g),
  typeInfo = g => (TYPE_INFO[typeOf(g)] ? T(TYPE_INFO[typeOf(g)][1]) : "");
/** Every type to choose from: the app's and those that came with the accounts. */
const allTypes = (): string[] => [
  ...new Set([...db.accounts.map(x => typeOf(x.group)), ...Object.keys(TYPE_INFO)]),
];
export const typeHead = g =>
  el("div", { class: "type-head" }, el("b", {}, typeName(g)), el("small", {}, typeInfo(g)));
export const counted = a => !a.gone && !a.excluded;
/* deleting an account with money changes the net worth: by how much, said before */
function worthChange(a: Account): string {
  const by = a.excluded ? 0 : -Math.round(toByn(worthOf(a, balances()[a.id]), a.id));
  return by ? "\n" + T("Капитал изменится на {sum}", { sum: (by > 0 ? "+" : "") + money(by) }) : "";
}
export function accountSheet(a) {
  let group = typeOf(a.group),
    hidden = !!a.hidden,
    excluded = !!a.excluded;
  const name = el("input", { value: a.name, maxLength: 40, placeholder: T("Название счёта") }),
    about = el("small", { style: "display:block;margin:0 4px 6px" }, typeInfo(group));
  /* overdrafts and instalments: how much can be used, what the records' balance means, what is counted */
  const raw = balances()[a.id],
    limit = el("input", {
      inputMode: "decimal",
      placeholder: T("Например 10000"),
      value: a.limit ? String(a.limit / 100).replace(".", ",") : "",
      ariaLabel: T("Лимит"),
    }),
    preview = el("p", { class: "plan-note", role: "status" });
  /* money on such an account is most likely what is left of the limit */
  let as = raw === undefined ? "debt" : a.limit ? a.limitAs || "debt" : raw > 0 ? "left" : "debt",
    count = a.limitCount || "debt",
    show = a.limitShow || "left";
  const typed = () => (limit.value.trim() ? typedAmount(limit.value) : 0),
    bad = () => !!limit.value.trim() && !(typed() > 0);
  const chosen = () => ({
    limit: typed() || undefined,
    limitAs: as === "left" ? ("left" as const) : undefined,
    limitCount: count === "left" ? ("left" as const) : undefined,
    limitShow: show === "debt" ? ("debt" as const) : undefined,
  });
  const tell = () => {
    const now = { ...a, group, ...chosen() },
      c = credit(now, raw);
    details.hidden = !c;
    preview.textContent = bad()
      ? T("Введите сумму, например 12,50")
      : c
        ? T("В счёте: {shown}. Погасить {debt}, можно потратить {left}. В капитал: {worth}.", {
            shown: money(shownBalance(now, raw), a.cur),
            debt: money(Math.max(0, c.debt), a.cur),
            left: money(c.left, a.cur),
            worth: excluded ? T("не входит") : money(worthOf(now, raw), a.cur),
          })
        : T("Без лимита счёт показывает остаток по записям.");
  };
  const details = el(
    "div",
    {},
    /* without records nothing is used yet: there is no balance to explain */
    ...(raw === undefined
      ? []
      : [
          el(
            "small",
            {},
            T("Остаток по записям сейчас: ") + money(raw || 0, a.cur) + ". " + T("Это")
          ),
          select(
            as,
            [
              ["debt", T("долг со знаком минус (0 — ничего не должен)")],
              ["left", T("сколько осталось потратить (весь лимит — ничего не должен)")],
            ],
            v => {
              as = v;
              tell();
            }
          ),
        ]),
    el("small", {}, T("Показывать в счёте")),
    select(
      show,
      [
        ["left", T("сколько можно потратить")],
        ["debt", T("долг со знаком минус")],
      ],
      v => {
        show = v;
        tell();
      }
    ),
    el("small", {}, T("В общий капитал")),
    select(
      count,
      [
        ["debt", T("вычитать долг")],
        ["left", T("прибавлять доступные деньги")],
      ],
      v => {
        count = v;
        tell();
      }
    )
  );
  const limitBox = el(
    "div",
    { class: "entry-loan", hidden: !canHaveLimit(a) },
    el("small", {}, T("Лимит: сколько всего можно потратить") + ", " + a.cur),
    limit,
    details,
    preview
  );
  limit.oninput = tell;
  tell();
  const planName = () => late.hasPlan({ ...a, group }),
    /* what is typed here is saved first: the window of the plan needs the limit */
    plan = el(
      "button",
      { type: "button", class: "sec", onclick: () => store(() => late.accountPlan(a)) },
      planName()
    );
  plan.hidden = !planName();
  const store = (after: () => void) => {
    const n = name.value.trim();
    if (!n) return toast(T("Введите название"));
    if (canHaveLimit({ ...a, group }) && bad()) return toast(T("Введите сумму, например 12,50"));
    /* cards of the old types keep the name of theirs for Money Manager files */
    Object.assign(a, {
      name: n,
      group: typeOf(a.group) === group ? a.group : group,
      hidden,
      excluded,
    });
    /* kept for another type too, in case the type is changed back */
    if (canHaveLimit(a))
      for (const [k, v] of Object.entries(chosen())) v === undefined ? delete a[k] : (a[k] = v);
    index();
    save();
    late.draw();
    after();
  };
  sheet(
    T("Настройки счёта"),
    el("small", {}, T("Название счёта")),
    name,
    el("small", {}, T("Тип счёта")),
    select(
      group,
      allTypes().map(g => [g, typeName(g)]),
      g => {
        group = g;
        about.textContent = typeInfo(g);
        limitBox.hidden = !canHaveLimit({ ...a, group });
        plan.hidden = !planName();
        plan.textContent = planName();
        tell();
      }
    ),
    about,
    limitBox,
    plan,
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
      v => {
        excluded = !v;
        tell();
      }
    ),
    el(
      "button",
      {
        class: "main",
        style: "margin-top:12px",
        onclick: () => store(closeSheet),
      },
      T("Сохранить")
    ),
    el(
      "button",
      {
        class: "sec out",
        onclick: () =>
          confirmBox(T("Переместить в удалённые?") + "\n" + a.name + worthChange(a), () => {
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
  for (const g of [...new Set(live.map(a => typeOf(a.group)))])
    v.append(
      card(
        typeHead(g),
        ...live
          .filter(a => typeOf(a.group) === g)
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
                    money(shownBalance(a, b[a.id]), a.cur),
                    creditSide(a, b[a.id]),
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
    need = rateNeed(),
    cur = currencySelect("BYN", need.show),
    first = typeOf(db.accounts[0]?.group || "Accounts"),
    about = el("small", { style: "display:block;margin:0 4px 10px" }, typeInfo(first)),
    grp = select(
      first,
      allTypes().map(g => [g, typeName(g)]),
      g => (about.textContent = typeInfo(g))
    );
  return card(
    el("h2", {}, T("Новый счёт")),
    name,
    grp,
    about,
    cur,
    need.box,
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          const n = name.value.trim();
          if (!n) return notify(T("Введите название"));
          if (!need.keep()) return;
          const made: Account = { id: uid(), name: n, group: grp.value, cur: cur.cur };
          db.accounts.push(made);
          index();
          if (!save()) return;
          late.draw();
          /* its limit or terms are asked for at once */
          late.hasPlan(made) ? accountSheet(made) : notify(T("Счёт добавлен"));
        },
      },
      T("Добавить счёт")
    )
  );
}
