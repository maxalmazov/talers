import { late, provide } from "../late";
import { DICT, T } from "../i18n";
import { $, ADJ, EXP, INC, MS, TRF, WD, parseD } from "../core/util";
import { A, C, S, aname, cname, db, group, money, num, today } from "../core/model";
import { inPeriod, range, shiftAnchor, sum } from "../core/period";
import { catsOf, emoji } from "../core/categories";
import { card, closeSheet, el, select, sheet } from "../ui/dom";
import {
  SUBS2,
  accPick,
  accSelect,
  catSelect,
  swipeName,
  swipeable,
  swipes,
  totalsCard,
} from "../ui/widgets";
import { tagNames } from "../ui/details";
import { digits, sym } from "../core/currency";
import { save } from "../data/storage";
import { calendar } from "./records-calendar";
import { months } from "./records-months";

provide({
  get openEntry() {
    return openEntry;
  },
  get record() {
    return record;
  },
});

export function record(x) {
  const title =
    x.type === TRF
      ? aname(x.acc) + " → " + aname(x.to)
      : x.type === ADJ
        ? T("Корректировка баланса")
        : cname(x.cat);
  const cur = A[x.acc] ? A[x.acc].cur : "BYN",
    sign = x.type === INC ? "+" : x.type === EXP ? "−" : "";
  return swipeable(
    el(
      "div",
      { class: "row item tap", onclick: () => openEntry(x) },
      el("div", { class: "ico" }, x.type === TRF ? "🔁" : x.type === ADJ ? "⚖️" : emoji(x.cat)),
      el(
        "div",
        { class: "grow" },
        x.unread ? el("i", { class: "dot" }) : null,
        title,
        x.mark ? " 🔖" : null,
        el(
          "small",
          {},
          [
            x.note,
            x.type < TRF ? aname(x.acc) : null,
            ...tagNames(x).map(n => "#" + n),
            x.photos ? "📎" : null,
          ]
            .filter(Boolean)
            .join(" · ") || T("Перевод")
        )
      ),
      el(
        "div",
        { class: "sum " + (x.type === INC ? "in" : x.type === EXP ? "out" : "") },
        sign + num(x.amt, digits(cur)) + (cur === "BYN" ? "" : " " + sym(cur))
      )
    ),
    x
  );
}
export function openEntry(x, preset?) {
  S.from_tab = S.tab === "add" ? S.from_tab : S.tab;
  S.edit = x ? x.id : null;
  S.form = x ? { type: x.type } : { type: EXP, ...preset };
  S.tab = "add";
  late.draw();
}
export function dayCards(list, limit) {
  const days = new Map();
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i];
    if (!days.has(x.date)) days.set(x.date, []);
    days.get(x.date).push(x);
  }
  const out = [];
  let n = 0;
  for (const [d, l] of days) {
    if (n >= limit) {
      out.push(
        el(
          "button",
          {
            class: "sec",
            onclick: () => {
              S.shown += 100;
              late.draw();
            },
          },
          T("Показать ещё")
        )
      );
      break;
    }
    n += l.length;
    const e = sum(l, EXP),
      i = sum(l, INC);
    out.push(
      card(
        el(
          "div",
          { class: "row" },
          el(
            "b",
            {},
            (d === today ? T("Сегодня, ") : "") +
              Number(d.slice(8)) +
              " " +
              MS[+d.slice(5, 7) - 1].toLowerCase() +
              ", " +
              WD[(parseD(d).getDay() + 6) % 7]
          ),
          el("small", {}, [i ? "+" + num(i) : "", e ? "−" + num(e) : ""].join("  "))
        ),
        ...l.map(record)
      )
    );
  }
  return out.length
    ? out
    : [card(el("small", {}, T("Записей за этот период нет. Нажмите ＋, чтобы добавить.")))];
}
export function records(v) {
  v.append(
    el(
      "div",
      { class: "seg" },
      ...SUBS2.map(([k, n]) =>
        el(
          "button",
          {
            class: S.sub === k ? "on" : "",
            onclick: () => {
              S.sub = k;
              S.shown = 100;
              late.draw();
            },
          },
          n
        )
      )
    )
  );
  const marked = db.tx.filter(x => x.mark).length;
  if (marked)
    v.append(
      el(
        "div",
        { class: "pills" },
        el(
          "button",
          {
            class: "pill",
            onclick: () => {
              S.tab = "marks";
              late.draw();
            },
          },
          "🔖 " + T("Закладки") + " · " + marked
        )
      )
    );
  if (S.sub === "find") return late.historyView(v);
  const list = inPeriod();
  if (S.sub === "days")
    return late.blocks(v, "days", {
      account: accPick,
      totals: () => totalsCard(list),
      list: () => dayCards(list, S.shown),
    });
  if (S.sub === "sum")
    return late.blocks(v, "sum", {
      totals: () => totalsCard(list),
      compare: () => {
        if (!["week", "month", "year"].includes(S.mode)) return;
        const e = sum(list, EXP),
          pe = sum(inPeriod(range(shiftAnchor(-1))), EXP);
        return card(
          el("h2", {}, T("Расходы против прошлого периода")),
          el(
            "div",
            { class: "row" },
            el("span", {}, num(pe) + " → " + num(e)),
            el(
              "b",
              { class: e > pe ? "out" : "in" },
              pe ? (e >= pe ? "+" : "−") + Math.abs(((e - pe) / pe) * 100).toFixed(0) + "%" : ""
            )
          )
        );
      },
      budget: late.budgetBlock,
      byacc: () =>
        card(
          el("h2", {}, T("Расходы по счетам")),
          ...group(
            list.filter(x => x.type === EXP),
            x => x.acc
          ).map(([a, s]) =>
            el(
              "div",
              { class: "row item" },
              el("div", { class: "grow" }, A[a] ? A[a].name : "?"),
              el("div", { class: "sum" }, money(s))
            )
          )
        ),
    });
  v.append(accPick());
  (S.sub === "cal" ? calendar : months)(v);
}
export function filters() {
  const kind = S.kind === INC ? INC : EXP,
    note = el("input", { placeholder: T("Слово из комментария"), value: S.nq });
  let acc = S.acc,
    cat = S.cat;
  sheet(
    T("Фильтры"),
    accSelect(acc, a => (acc = a), { all: true }),
    catSelect(cat, catsOf(kind), T("Все категории"), c => (cat = c)),
    note,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          S.acc = acc;
          S.cat = cat;
          S.nq = note.value.trim();
          late.setDrill(cat && !C[cat].parent ? cat : "");
          closeSheet();
          late.draw();
        },
      },
      T("Показать")
    )
  );
}
export function swipeSettings(v) {
  const acts = ["", "del", "mark", "unread"];
  v.append(
    card(
      ...[
        ["right", T("Свайп вправо")],
        ["left", T("Свайп влево")],
      ].flatMap(([k, n]) => [
        el("small", {}, n),
        select(
          swipes()[k],
          acts.map(a => [a, swipeName(a)]),
          a => {
            db.swipe = { ...swipes(), [k]: a };
            save();
            late.draw();
          }
        ),
      ])
    )
  );
}
export function marksScreen(v) {
  const l = db.tx.filter(x => x.mark).sort((a, b) => b.date.localeCompare(a.date));
  v.append(card(...(l.length ? l.map(record) : [el("small", {}, T("Закладок нет"))])));
}
/* in the day window: the sheet follows a swipe down and slides away; a swipe sideways moves a day back or forward */
(() => {
  const sh = $("sheet"),
    shade = $("shade");
  let s = null,
    drag = false;
  const reset = () => {
    sh.style.transition = sh.style.transform = shade.style.background = "";
  };
  sh.addEventListener(
    "touchstart",
    e => {
      const p = e.touches[0],
        l = e.target.closest(".day-list");
      drag = false;
      s =
        sh.dataset.day && !shade.hidden
          ? [
              p.clientX,
              p.clientY,
              !!e.target.closest(".item"),
              sh.scrollTop + (l ? l.scrollTop : 0),
            ]
          : null;
    },
    { passive: true }
  );
  sh.addEventListener(
    "touchmove",
    e => {
      if (!s) return;
      const p = e.touches[0],
        dx = p.clientX - s[0],
        dy = p.clientY - s[1];
      if (!drag && dy > 14 && dy > Math.abs(dx) * 1.5 && s[3] <= 0) drag = true;
      if (drag) {
        sh.style.transition = "none";
        sh.style.transform = "translateY(" + Math.max(0, dy) + "px)";
        shade.style.background = "rgba(15,16,30," + Math.max(0.05, 0.4 - dy / 900) + ")";
      }
    },
    { passive: true }
  );
  sh.addEventListener(
    "touchend",
    e => {
      if (!s) return;
      const p = e.changedTouches[0],
        dy = p.clientY - s[1];
      s = null;
      if (drag) {
        drag = false;
        if (dy > 90) {
          sh.style.transition = "transform .22s ease-in";
          sh.style.transform = "translateY(110%)";
          shade.style.transition = "background .22s";
          shade.style.background = "rgba(15,16,30,0)";
          setTimeout(() => {
            closeSheet();
            reset();
            shade.style.transition = "";
          }, 220);
        } else {
          sh.style.transition = "transform .3s cubic-bezier(.2,.8,.2,1)";
          sh.style.transform = "";
          shade.style.background = "";
          setTimeout(reset, 320);
        }
        return;
      }
    },
    { passive: true }
  );
  sh.addEventListener("touchcancel", () => {
    if (drag) {
      drag = false;
      reset();
    }
    s = null;
  });
})();
Object.assign(DICT, { Вчера: ["Yesterday", "Учора"], Завтра: ["Tomorrow", "Заўтра"] });
