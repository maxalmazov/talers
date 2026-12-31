import { late } from "../late";
import { T } from "../i18n";
import { EXP, INC } from "../core/util";
import {
  type Credit,
  shownBalance,
  typeOf,
  A,
  C,
  S,
  balances,
  cname,
  db,
  index,
  money,
  num,
  root,
  creditText,
  creditSide,
  credit,
} from "../core/model";
import { accIds, sum } from "../core/period";
import { byName, catName, emoji, ordered } from "../core/categories";
import { partName, payPartners } from "../core/loans";
import { card, closePop, confirmBox, el, offerUndo, picker, popup, toast } from "./dom";

/* Budgets (monthly, all accounts) */
export function progress(spent, limit) {
  const bar = el("i", { class: spent > limit ? "over" : "" });
  bar.style.width = Math.min(100, (spent / limit) * 100) + "%";
  return el(
    "div",
    {},
    el(
      "div",
      { class: "row" },
      el("small", {}, money(spent) + T(" из ") + money(limit)),
      el(
        "small",
        {},
        spent > limit
          ? T("Перерасход ") + money(spent - limit)
          : T("Осталось ") + money(limit - spent)
      )
    ),
    el("div", { class: "progress" }, bar)
  );
}
export const SUBS2 = [
  ["days", T("Дни")],
  ["cal", T("Календарь")],
  ["months", T("Месяцы")],
  ["sum", T("Итоги")],
  ["find", T("Поиск")],
];
export const accPick = () =>
  accSelect(
    S.acc,
    a => {
      S.acc = a;
      late.draw();
    },
    { all: true, multi: true }
  );
export const totals = list => totalsCard(list),
  totalsCard = list => {
    const i = sum(list, INC),
      e = sum(list, EXP);
    return card(
      el(
        "div",
        { class: "row totals-row" },
        ...[
          [T("Доход"), num(i), "in"],
          [T("Расход"), num(e), "out"],
          [T("Итого"), num(i - e), ""],
        ].map(([n, v, c]) =>
          el("div", {}, el("small", {}, n), el("div", { class: c }, el("b", {}, v)))
        )
      )
    );
  };
/* one expandable tree for every category choice */
export function catTree(cats: Category[], { isOn, pick, canPick = id => true, open = new Set() }) {
  const box = el("div", { class: "tree-list" }),
    ids = new Set(cats.map(c => c.id));
  const tops = [...new Set(cats.map(c => root(c.id)))].map(id => C[id]).filter(Boolean);
  tops.splice(
    0,
    tops.length,
    ...[...new Set(tops.map(c => c.type))].sort().flatMap(t =>
      ordered(
        tops.filter(c => c.type === t),
        byName
      )
    )
  );
  const paint = () => {
    const rows = [];
    for (const p of tops) {
      const kids = ordered(
          cats.filter(c => c.parent === p.id),
          byName
        ),
        selectable = ids.has(p.id) && canPick(p.id),
        shown = open.has(p.id);
      const toggle = () => {
        shown ? open.delete(p.id) : open.add(p.id);
        paint();
      };
      rows.push(
        el(
          "div",
          { class: "node" },
          el(
            "button",
            {
              type: "button",
              class: "leaf" + (isOn(p.id) ? " on" : ""),
              onclick: () => {
                if (selectable) {
                  pick(p.id);
                  paint();
                } else toggle();
              },
            },
            el("span", { class: "em" }, emoji(p.id)),
            catName(p)
          ),
          kids.length
            ? el(
                "button",
                { type: "button", class: "plus-btn", ariaLabel: catName(p), onclick: toggle },
                shown ? "−" : "＋"
              )
            : null
        )
      );
      if (shown)
        for (const k of kids)
          rows.push(
            el(
              "div",
              { class: "node child" },
              el(
                "button",
                {
                  type: "button",
                  class: "leaf" + (isOn(k.id) ? " on" : ""),
                  onclick: () => {
                    pick(k.id);
                    paint();
                  },
                },
                el("span", { class: "em" }, emoji(k.id)),
                catName(k)
              )
            )
          );
    }
    box.replaceChildren(...rows);
  };
  paint();
  return box;
}
export function catSelect(value, cats, placeholder, on, canPick?) {
  const label = v =>
    v && C[v]
      ? (C[v].parent && C[C[v].parent] ? cname(root(v)) + " · " : "") + cname(v)
      : placeholder;
  const b = picker("list", label(value), () => {
    const set = v => {
      closePop();
      b.value = v;
      b.firstChild.textContent = label(v);
      on && on(v);
    };
    popup(
      el(
        "button",
        { type: "button", class: "leaf" + (b.value ? "" : " on"), onclick: () => set("") },
        placeholder
      ),
      catTree(cats, {
        isOn: id => id === b.value,
        pick: set,
        canPick,
        open: new Set(b.value && C[b.value] ? [root(b.value)] : []),
      })
    );
  });
  b.value = value || "";
  return b;
}
/* accounts as tiles: the usual ones first, then by type, small types sharing a line */
export function accSelect(
  value,
  on,
  { all = false, multi = false, empty = "", add = null as null | ((set) => void) } = {}
) {
  const label = v => accLabel(v, empty || (all ? T("Все счета") : T("Выберите счёт")));
  /* a button keeps only text in its value: several accounts are remembered here */
  let chosen = value || "";
  const b = picker("list", label(value), () => {
    const bal = balances(),
      picked = new Set(accIds(chosen)),
      set = v => {
        closePop();
        chosen = v;
        b.value = v;
        b.firstChild.replaceChildren(label(v));
        on && on(v);
      };
    const list = db.accounts.filter(a => (!a.gone && !a.hidden) || accIds(chosen).includes(a.id));
    const uses = {};
    db.tx.slice(-500).forEach(x => {
      uses[x.acc] = (uses[x.acc] || 0) + 1;
      if (x.to) uses[x.to] = (uses[x.to] || 0) + 1;
    });
    const byUse = (x, y) => (uses[y.id] || 0) - (uses[x.id] || 0);
    const tile = a => {
      const t = el(
        "button",
        {
          type: "button",
          class: (multi ? picked.has(a.id) : a.id === b.value) ? "on" : "",
          onclick: () => {
            if (!multi) return set(a.id);
            picked.has(a.id) ? picked.delete(a.id) : picked.add(a.id);
            t.classList.toggle("on", picked.has(a.id));
          },
        },
        el("b", {}, a.name),
        el("small", {}, creditText(a, bal[a.id]) || money(shownBalance(a, bal[a.id]), a.cur))
      );
      return t;
    };
    const block = (title, accs) => {
      const n = Math.min(3, accs.length),
        t = el("div", { class: "tiles" }, ...accs.map(tile));
      t.style.gridTemplateColumns = "repeat(" + n + ",minmax(0,1fr))";
      return el("div", { class: "acc-block n" + n }, el("small", {}, title), t);
    };
    const often =
      list.length > 6
        ? list
            .filter(a => uses[a.id])
            .sort(byUse)
            .slice(0, 3)
        : [];
    const groups: any[][] = [...new Set(list.map(a => typeOf(a.group)))]
      .map(g => [g, list.filter(a => typeOf(a.group) === g && !often.includes(a)).sort(byUse)])
      .filter(g => g[1].length);
    /* full rows first, so the types with one or two accounts stand next to each other */
    groups.sort(
      (x, y) =>
        Number(y[1].length > 2) - Number(x[1].length > 2) ||
        (uses[y[1][0].id] || 0) - (uses[x[1][0].id] || 0)
    );
    popup(
      all
        ? el(
            "button",
            {
              type: "button",
              class: "leaf" + (chosen && chosen.length ? "" : " on"),
              onclick: () => set(""),
            },
            empty || T("Все счета")
          )
        : null,
      multi
        ? el(
            "small",
            { style: "display:block;margin:4px 2px 8px" },
            T("Можно выбрать несколько счетов")
          )
        : null,
      el(
        "div",
        { class: "acc-pick" },
        often.length ? block(T("Часто"), often) : null,
        ...groups.map(([g, l]) => block(late.typeName(g), l))
      ),
      add
        ? el(
            "button",
            { type: "button", class: "sec", onclick: () => add(set) },
            T("＋ Создать счёт")
          )
        : null,
      multi
        ? el(
            "button",
            {
              type: "button",
              class: "main",
              style: "position:sticky;bottom:0;margin-top:12px;box-shadow:0 -10px 14px var(--card)",
              onclick: () => {
                const a = [...picked];
                set(a.length > 1 ? a : a[0] || "");
              },
            },
            T("Готово")
          )
        : null
    );
  });
  b.value = value || "";
  return b;
}
/* swipe actions */
export const swipes = () => db.swipe || { left: "", right: "" };
export function swipeName(a, x?) {
  return a === "del"
    ? T("Удалить")
    : a === "mark"
      ? x && x.mark
        ? T("Убрать из закладок")
        : T("В закладки")
      : a === "unread"
        ? x && x.unread
          ? T("Прочитано")
          : T("Не прочитано")
        : T("Нет действия");
}
/** The bar of a limit. In debt it shows what is used. With the whole limit there, it is full in the
 *  colour of the sum; with more than that, the limit's part in that colour and the rest in green. */
function creditSegments(c: Credit): HTMLElement[] {
  const part = (cls: string, share: number) => {
    const i = el("i", { class: cls });
    i.style.width = Math.max(0, Math.min(100, share * 100)) + "%";
    return i;
  };
  if (c.left < c.limit) return [part(c.left < 0 ? "over" : "", c.debt / c.limit)];
  const own = c.limit / c.left;
  return c.left > c.limit ? [part("full", own), part("more", 1 - own)] : [part("full", 1)];
}
/** Under an account with a limit: the bar, and what can still be used in words. */
export function creditBar(a: Account, raw?: number) {
  const c = credit(a, raw);
  if (!c) return null;
  return el(
    "div",
    { class: "credit" },
    el("div", { class: "progress" }, ...creditSegments(c)),
    el(
      "small",
      { class: c.left < 0 ? "out" : "" },
      (c.debt > 0 ? T("погасить {sum}", { sum: money(c.debt, a.cur) }) + " · " : "") +
        (c.left < 0 ? T("сверх лимита {sum}", { sum: money(-c.left, a.cur) }) : creditText(a, raw))
    )
  );
}
/** The same in one line, for tables. */
export const creditNote = (a: Account, raw?: number) => {
  const t = creditSide(a, raw);
  return t ? el("small", {}, " · " + t) : null;
};
/**
 * Removes records and offers them back as they were: the same fields, photo and place. A payment that
 * counted one as its record counts it again. `after` may return how to take back what it changed itself.
 */
export function removeRecords(list: Tx[], text: string, after?: () => void | (() => void)) {
  const gone = db.tx.map((t, i) => [i, t] as const).filter(([, t]) => list.includes(t));
  for (const [, t] of gone) db.tx.splice(db.tx.indexOf(t), 1);
  index();
  late.save();
  const more = after?.();
  offerUndo(text, () => {
    /* unless it has come back by itself meanwhile, as from the other device */
    for (const [i, t] of gone)
      if (!db.tx.some(q => q.id === t.id)) db.tx.splice(Math.min(i, db.tx.length), 0, t);
    index();
    if (more) more();
    late.save();
    late.draw();
  });
}
/** Deletes a record after asking; of a loan payment made of two, one or both. */
export function askDelete(x: Tx, after: () => void | (() => void)) {
  const drop = (l: Tx[]) =>
      removeRecords(
        l,
        l.length > 1 ? T("Удалено: {n}", { n: l.length }) : T("Запись удалена"),
        after
      ),
    twins = payPartners(x);
  if (!twins.length) return confirmBox(T("Удалить эту запись?"), () => drop([x]));
  const act = (cls: string, name: string, l: Tx[] | null) =>
    el(
      "button",
      {
        type: "button",
        class: cls,
        onclick: () => {
          closePop();
          if (l) drop(l);
        },
      },
      name
    );
  popup(
    el(
      "p",
      {},
      T("Это часть платежа по кредиту. Кроме неё есть: {what}.", {
        what: twins.map(t => T(partName(t)) + " " + money(t.amt, A[t.acc]?.cur)).join(", "),
      })
    ),
    el(
      "div",
      { class: "stack" },
      act("main", T("Удалить весь платёж"), [x, ...twins]),
      act("sec", T("Удалить только эту запись"), [x]),
      act("sec", T("Отмена"), null)
    )
  );
}
export function swipeRun(a, x) {
  if (a === "del") return askDelete(x, () => late.draw());
  if (a === "mark") {
    x.mark = !x.mark;
    if (x.mark) toast(T("Добавлено в закладки"));
  }
  if (a === "unread") x.unread = !x.unread;
  late.save();
  late.draw();
}
export function swipeable(row, x) {
  const sw = swipes();
  if (!sw.left && !sw.right) return row;
  row.classList.add("front");
  const hint = el("div", { class: "hint" }),
    wrap = el("div", { class: "swipe" }, hint, row);
  let start = null,
    dx = 0,
    moved = false;
  row.addEventListener(
    "touchstart",
    e => {
      const p = e.touches[0];
      start = [p.clientX, p.clientY];
      dx = 0;
      moved = false;
    },
    { passive: true }
  );
  row.addEventListener(
    "touchmove",
    e => {
      if (!start) return;
      const p = e.touches[0],
        mx = p.clientX - start[0],
        my = p.clientY - start[1];
      if (!moved && (Math.abs(mx) < 12 || Math.abs(mx) < Math.abs(my) * 1.5)) return;
      moved = true;
      const a = mx > 0 ? sw.right : sw.left;
      dx = a ? Math.max(-130, Math.min(130, mx)) : 0;
      row.style.transition = "none";
      row.style.transform = "translateX(" + dx + "px)";
      hint.textContent = a ? swipeName(a, x) : "";
      hint.className = "hint " + (a === "del" ? "del " : "") + (mx > 0 ? "l" : "r");
    },
    { passive: true }
  );
  const end = run => {
    if (!start) return;
    start = null;
    row.style.transition = "";
    row.style.transform = "";
    hint.textContent = "";
    hint.className = "hint";
    const a = dx > 0 ? sw.right : sw.left;
    if (run && a && Math.abs(dx) > 80) swipeRun(a, x);
  };
  row.addEventListener("touchend", () => end(true));
  row.addEventListener("touchcancel", () => end(false));
  row.addEventListener(
    "click",
    e => {
      if (moved) {
        e.stopImmediatePropagation();
        moved = false;
      }
    },
    true
  );
  return wrap;
}
export const accLabel = (id, empty) =>
  Array.isArray(id)
    ? id.length > 1
      ? el(
          "span",
          { class: "acc-name" },
          id.length > 2 ? T("Счетов: ") + id.length : id.map(i => A[i]?.name).join(", ")
        )
      : accLabel(id[0], empty)
    : id && A[id]
      ? el("span", { class: "acc-name" }, A[id].name, el("em", {}, late.sym(A[id].cur)))
      : empty;
