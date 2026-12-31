import { late, provide } from "../late";
import { readNumber } from "./util";
import { N, T, allForms } from "../i18n";
import { db, offeredRate } from "./model";
import { card, closeSheet, confirmBox, el, notify, select, sheet, toast } from "../ui/dom";

provide({
  get digits() {
    return digits;
  },
  get sym() {
    return sym;
  },
});

/* ===== Currencies, monthly budget edits, weekly chart, design, Money Manager backup ===== */
/* currencies */
export const CUR_DEF = {
  BYN: ["Br", N("Белорусский рубль"), 2],
  USD: ["$", N("Доллар США"), 2],
  RUB: ["₽", N("Российский рубль"), 2],
  EUR: ["€", N("Евро"), 2],
};
export function ensureCurrencies(info?) {
  db.cur ??= {};
  for (const c of new Set([
    ...Object.keys(CUR_DEF),
    ...Object.keys(db.rates),
    ...db.accounts.map(a => a.cur),
  ])) {
    if (db.cur[c]) continue;
    const d = CUR_DEF[c],
      f = info && info.find(r => r[1] === c);
    db.cur[c] = d
      ? { sym: d[0], name: T(d[1]), dec: d[2] }
      : {
          sym: (f && f[3]) || c,
          name: (f && f[4]) || c,
          dec: Math.min(2, f && f[5] !== "" && f[5] != null ? +f[5] : 2),
        };
  }
}
export const curName = c => {
  const x = db.cur[c],
    d = CUR_DEF[c];
  return d && allForms(d[1]).includes(x.name) ? T(d[1]) : x.name;
};
export const purName = p => p.name;
export const sym = c => (db && db.cur && db.cur[c] ? db.cur[c].sym : c);
export const digits = c => (db && db.cur && db.cur[c] ? db.cur[c].dec : 2);
/** What holds a currency in place, said for the user. */
export function currencyUsers(code: string): string[] {
  const of = (list: any[] | undefined, name: (x: any) => string) =>
    (list || []).filter(x => x.cur === code).map(name);
  return [
    ...of(db.accounts, a => T("счёт «{name}»", { name: a.name })),
    ...of(db.goals, g => T("цель «{name}»", { name: g.name })),
    ...of(db.owes, o => T("долг «{name}»", { name: o.who })),
    ...of(db.loans, l => T("кредит «{name}»", { name: l.name })),
    /* a payment's currency is its account's, unless a confirmed one named another */
    ...(db.recurring || [])
      .filter(r => db.accounts.find(a => a.id === r.acc)?.cur === code)
      .map(r => T("платёж «{name}»", { name: r.name })),
  ];
}
export function currencySheet(code, after?) {
  const x = code ? db.cur[code] : { sym: "", name: "", dec: 2 };
  const s = el("input", { placeholder: T("Значок"), value: x.sym, maxLength: 6 }),
    n = el("input", {
      placeholder: T("Название валюты"),
      value: code ? curName(code) : "",
      maxLength: 40,
    }),
    iso_ = code
      ? null
      : el("input", { placeholder: T("Код, 3 буквы (необязательно)"), maxLength: 3 }),
    d = select(String(x.dec), [
      ["0", "0"],
      ["1", "1"],
      ["2", "2"],
    ]),
    r =
      code === "BYN"
        ? null
        : el("input", {
            placeholder: T("Сколько Br за 1 единицу"),
            inputMode: "decimal",
            value: code ? String(db.rates[code] || offeredRate(code) || "") : "",
          });
  sheet(
    code ? curName(code) : T("Новая валюта"),
    el("small", {}, T("Значок")),
    s,
    el("small", {}, T("Название валюты")),
    n,
    iso_,
    el("small", {}, T("Знаков после запятой")),
    d,
    r ? el("small", {}, T("Сколько Br за 1 единицу")) : null,
    r,
    el(
      "button",
      {
        class: "main",
        style: "margin-top:8px",
        onclick: () => {
          const rate = r ? readNumber(r.value, 8) : 1;
          if (!s.value.trim() || !n.value.trim() || !(rate > 0 && rate < 1e9))
            return toast(T("Заполните значок, название и курс"));
          let id = code;
          if (!id) {
            id = iso_.value.trim().toUpperCase();
            if (!id) {
              let k = 1;
              while (db.cur["X0" + k]) k++;
              id = "X0" + k;
            }
            if (db.cur[id]) return toast(T("Такой код уже есть"));
          }
          db.cur[id] = { sym: s.value.trim(), name: n.value.trim(), dec: +d.value, edited: true };
          if (r) db.rates[id] = rate;
          if (!late.save()) return;
          closeSheet();
          after ? after(id) : late.draw();
        },
      },
      T("Сохранить")
    ),
    code && code !== "BYN"
      ? el(
          "button",
          {
            class: "sec out",
            onclick: () => {
              const used = currencyUsers(code);
              if (used.length)
                return notify(
                  T("Валюту нельзя удалить, она используется:") + " " + used.join(", ")
                );
              confirmBox(T("Удалить валюту?") + "\n" + curName(code), () => {
                delete db.cur[code];
                delete db.rates[code];
                late.save();
                closeSheet();
                late.draw();
              });
            },
          },
          T("Удалить")
        )
      : null
  );
}
export function currencySettings(v) {
  v.append(
    card(
      ...Object.entries(db.cur).map(([c, x]) =>
        el(
          "div",
          { class: "row item tap", onclick: () => currencySheet(c) },
          el("div", { class: "ico" }, x.sym),
          el(
            "div",
            { class: "grow" },
            curName(c),
            el("small", {}, c + " · " + T("Знаков после запятой") + ": " + x.dec)
          ),
          el("small", {}, "✎")
        )
      )
    ),
    el("button", { class: "main", onclick: () => currencySheet(null) }, T("＋ Новая валюта"))
  );
}
/** `box.set` chooses a currency from outside; `on` hears only the user. */
export function currencySelect(start = "BYN", on?: (c: string) => void) {
  const box = el("div", {});
  const make = v => {
    const s = select(
      v,
      [
        ...Object.entries(db.cur).map(([c, x]) => [c, x.sym + " · " + curName(c)]),
        ["+", T("＋ Новая валюта")],
      ],
      val => {
        if (val === "+") {
          make(box.cur);
          currencySheet(null, id => {
            make(id);
            on?.(id);
          });
        } else {
          box.cur = val;
          on?.(val);
        }
      }
    );
    box.cur = v;
    box.replaceChildren(s);
  };
  box.set = make;
  make(start);
  return box;
}
