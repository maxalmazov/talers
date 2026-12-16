import { late, provide } from "../late";
import { LANG, T } from "../i18n";
import { EXP, MONTHS, uid } from "../core/util";
import { C, S, cname, db, full, money, root, today } from "../core/model";
import { pkey, sum } from "../core/period";
import { catsOf, emoji } from "../core/categories";
import { card, closeSheet, el, sheet, toast } from "../ui/dom";
import { catSelect, progress } from "../ui/widgets";
import { purName } from "../core/currency";
import { save } from "../data/storage";
import { dec } from "../data/rates";

provide({
  get L() {
    return L;
  },
  get budgetBlock() {
    return budgetBlock;
  },
  get budgetFor() {
    return budgetFor;
  },
  get budgetScreen() {
    return budgetScreen;
  },
});

export function budgetScreen(v) {
  const lim = budgetFor(pkey(S.anchor));
  const month = pkey(S.anchor),
    list = db.tx.filter(x => x.type === EXP && pkey(x.date) === month);
  const spent = id =>
    list.reduce((s, x) => (x.cat === id || root(x.cat) === id ? s + x.byn : s), 0);
  const all = list.reduce((s, x) => s + x.byn, 0);
  v.append(
    card(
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
    )
  );
  const ids = Object.keys(lim)
    .filter(k => C[k])
    .sort((a, b) => spent(b) - spent(a));
  v.append(planCard(month));
  v.append(
    card(
      el("h2", {}, T("По категориям")),
      el("small", {}, T("Нажмите на бюджет, чтобы изменить.")),
      ...ids.map(id =>
        el(
          "div",
          { class: "item", onclick: () => askBudget(id, full(id)) },
          el("div", {}, full(id)),
          progress(spent(id), lim[id])
        )
      )
    )
  );
  const add = catSelect(
    "",
    catsOf(EXP).filter(c => !baseBudget(month)[c.id]),
    T("＋ Добавить бюджет для категории"),
    id => {
      if (id) askBudget(id, full(id));
    }
  );
  v.append(add);
}
export function budgetBlock() {
  const month = pkey(S.tab === "home" ? today : S.anchor);
  if (!budgetFor(month).total) return;
  const m = sum(
    db.tx.filter(x => pkey(x.date) === month),
    EXP
  );
  return el(
    "div",
    {
      class: "card tap",
      onclick: () => {
        S.tab = "stats";
        S.open = "budget_screen";
        late.draw();
      },
    },
    el("h2", {}, T("Бюджет · ") + MONTHS[+month.slice(5) - 1]),
    progress(m, budgetFor(month).total)
  );
}
/* ===== Flexible budget: a lean monthly base plus planned purchases by month ===== */
export const L = a => a[LANG === "ru" ? 0 : LANG === "en" ? 1 : 2];
export const purchases = key => (db.buy && db.buy[key.slice(5)]) || [];
/* limits for one month */
export function budgetFor(key) {
  const b = baseBudget(key);
  for (const p of purchases(key)) {
    b[p.cat] = (b[p.cat] || 0) + p.sum;
    if (b.total) b.total += p.sum;
  }
  return b;
}
export function purchaseSheet(month, p?) {
  let cat = p ? p.cat : "";
  const name = el("input", {
      placeholder: T("Что покупаем"),
      value: p ? purName(p) : "",
      maxLength: 60,
    }),
    amount = el("input", {
      placeholder: T("Сумма, Br"),
      inputMode: "decimal",
      value: p ? String(p.sum / 100) : "",
    });
  sheet(
    T("Покупка") + " · " + MONTHS[+month - 1],
    name,
    amount,
    catSelect(cat, catsOf(EXP), T("Категория"), c => (cat = c)),
    el("small", {}, T("Повторяется каждый год в этом месяце.")),
    el(
      "button",
      {
        class: "main",
        style: "margin-top:10px",
        onclick: () => {
          const n = Number(amount.value.replace(/\s/g, "").replace(",", "."));
          if (!name.value.trim() || !(n > 0 && n < 1e9) || !cat)
            return toast(T("Заполните название, сумму и категорию"));
          const item = {
              id: p ? p.id : uid(),
              cat,
              sum: Math.round(n * 100),
              name: name.value.trim(),
            },
            l = (db.buy[month] ||= []);
          const i = l.findIndex(x => x.id === item.id);
          if (i < 0) l.push(item);
          else l[i] = item;
          save();
          closeSheet();
          late.draw();
        },
      },
      T("Сохранить")
    ),
    p
      ? el(
          "button",
          {
            class: "sec out",
            onclick: () => {
              db.buy[month] = db.buy[month].filter(x => x.id !== p.id);
              save();
              closeSheet();
              late.draw();
            },
          },
          T("Удалить")
        )
      : null
  );
}
export function planCard(key) {
  const l = purchases(key),
    base = baseBudget(key).total || 0;
  return card(
    el("h2", {}, T("План покупок")),
    el("small", {}, T("Лимит месяца = постоянные расходы + покупки из плана.")),
    el(
      "div",
      { class: "row item" },
      el("div", { class: "grow" }, T("Постоянные расходы")),
      el("div", { class: "sum" }, money(base))
    ),
    el(
      "div",
      { class: "row item" },
      el("div", { class: "grow" }, T("Покупки месяца")),
      el("div", { class: "sum" }, money(l.reduce((s, p) => s + p.sum, 0)))
    ),
    ...l.map(p =>
      el(
        "div",
        { class: "row item tap", onclick: () => purchaseSheet(key.slice(5), p) },
        el("div", { class: "ico" }, emoji(p.cat)),
        el("div", { class: "grow" }, purName(p), el("small", {}, cname(p.cat))),
        el("div", { class: "sum" }, money(p.sum))
      )
    ),
    l.length ? null : el("small", {}, T("Ничего не запланировано")),
    el(
      "button",
      { class: "sec", style: "margin:10px 0 0", onclick: () => purchaseSheet(key.slice(5)) },
      T("＋ Добавить покупку")
    )
  );
}
/* budgets: a base amount, changes that start at a month, and single months */
export function baseBudget(m) {
  const b = { ...db.budgets },
    put = (k, v) => {
      if (v) b[k] = v;
      else delete b[k];
    };
  for (const k in db.bfrom || {}) {
    const e = db.bfrom[k].filter(x => x[0] <= m).pop();
    if (e) put(k, e[1]);
  }
  for (const k in db.bm?.[m] || {}) put(k, db.bm[m][k]);
  return b;
}
export function saveBudget(key, m, val, forward) {
  db.bm ??= {};
  db.bfrom ??= {};
  if (forward) {
    db.bfrom[key] = [...(db.bfrom[key] || []).filter(x => x[0] < m), [m, val]];
    for (const k in db.bm) if (k >= m) delete db.bm[k][key];
  } else (db.bm[m] ??= {})[key] = val;
  save();
}
export function askBudget(key, name) {
  const m = pkey(S.tab === "home" ? today : S.anchor),
    cur = baseBudget(m)[key],
    plan = purchases(m)
      .filter(p => key === "total" || p.cat === key)
      .reduce((s, p) => s + p.sum, 0);
  const i = el("input", {
    inputMode: "decimal",
    class: "amount",
    value: cur ? String(cur / 100) : "",
  });
  const done = forward => {
    const n = dec(i.value);
    if (!(n >= 0 && n < 1e10)) return toast(T("Введите число"));
    saveBudget(key, m, Math.round(n * 100), forward);
    closeSheet();
    late.draw();
  };
  sheet(
    name + " · " + MONTHS[+m.slice(5) - 1] + " " + m.slice(0, 4),
    el("small", {}, T("Бюджет, Br (0 — убрать)")),
    i,
    plan
      ? el(
          "small",
          { style: "display:block;margin:-4px 4px 10px" },
          T("Плюс покупки из плана: ") + money(plan)
        )
      : null,
    el("button", { class: "main", onclick: () => done(false) }, T("Сохранить на этот месяц")),
    el(
      "button",
      { class: "main alt", onclick: () => done(true) },
      T("Сохранить на этот и следующие")
    ),
    el("button", { class: "sec", onclick: closeSheet }, T("Отмена"))
  );
}
