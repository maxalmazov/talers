import { late, provide } from "../late";
import { LANG, T } from "../i18n";
import { EXP, INC, uid } from "../core/util";
import { C, S, db, hasKids, index, usage } from "../core/model";
import {
  autoName,
  byName,
  catName,
  catsOf,
  emoji,
  manualOrdered,
  ordered,
} from "../core/categories";
import { card, closeSheet, el, picker, select, sheet, toast } from "../ui/dom";
import { moved, sortable } from "../ui/sortable";
import { catSelect } from "../ui/widgets";
import { save } from "../data/storage";
import { setDrill } from "./stats-history";
import { categoryUses, moveCategory } from "../core/catmove";
provide({
  get categorySheet() {
    return categorySheet;
  },
});

export function manageCategories(v) {
  const type = S.catType ?? EXP,
    n = usage(),
    arrange = !!S.arrange;
  const siblings = parent =>
    manualOrdered(db.cats.filter(c => c.type === type && !c.gone && (c.parent || "") === parent));
  v.append(
    card(
      el("small", {}, T("Порядок категорий")),
      select(
        db.catSort || "manual",
        [
          ["manual", T("Свой (стрелками)")],
          ["name", T("По алфавиту")],
          ["usage", T("Чаще используемые выше")],
          ["amount", T("По сумме операций")],
        ],
        x => {
          db.catSort = x;
          save();
          late.draw();
        }
      ),
      el(
        "small",
        { style: "display:block;margin-top:6px" },
        T("Действует во всех списках категорий.")
      )
    ),
    el(
      "div",
      { class: "seg" },
      ...[
        [EXP, T("Расходы")],
        [INC, T("Доходы")],
      ].map(([t, l]) =>
        el(
          "button",
          {
            class: type === t ? "on" : "",
            onclick: () => {
              S.catType = t;
              late.draw();
            },
          },
          l
        )
      )
    ),
    el(
      "button",
      { class: "main", onclick: () => categorySheet(null, type) },
      T("＋ Новая категория")
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          if (!arrange && (db.catSort || "manual") !== "manual") {
            db.catSort = "manual";
            save();
          }
          S.arrange = !arrange;
          late.draw();
        },
      },
      arrange ? T("Готово") : T("↕ Изменить порядок")
    )
  );
  const move = (c, d) => {
    const l = siblings(c.parent || ""),
      i = l.indexOf(c);
    [l[i], l[i + d]] = [l[i + d], l[i]];
    l.forEach((x, k) => (x.ord = k));
    save();
    late.draw();
  };
  const groups = new Map<string, HTMLElement[]>();
  const line = (c, sub?) => {
    const list = arrange ? siblings(c.parent || "") : [],
      i = list.indexOf(c);
    const row = el(
      "div",
      {
        class: "row item" + (arrange ? "" : " tap"),
        style: sub ? "padding-left:30px" : "",
        onclick: () => {
          if (!arrange) categorySheet(c, c.type);
        },
      },
      el("div", { class: "ico" }, emoji(c.id)),
      el(
        "div",
        { class: "grow" },
        catName(c),
        el(
          "small",
          {},
          db.cats.reduce((t, k) => (k.parent === c.id ? t + (n[k.id] || 0) : t), n[c.id] || 0) +
            T(" записей")
        )
      ),
      ...(arrange
        ? [
            [-1, "↑", i === 0],
            [1, "↓", i === list.length - 1],
          ].map(([d, sign, off]) =>
            el(
              "button",
              {
                class: "move",
                disabled: off,
                ariaLabel: catName(c) + " " + sign,
                onclick: e => {
                  e.stopPropagation();
                  move(c, d);
                },
              },
              sign
            )
          )
        : [el("small", {}, "✎")])
    );
    if (arrange) groups.set(c.parent || "", [...(groups.get(c.parent || "") || []), row]);
    return row;
  };
  const open = (S.openCats ??= new Set());
  const tree = list =>
    list.flatMap(p => {
      const kids = siblings(p.id),
        shown = open.has(p.id),
        row = line(p);
      if (kids.length)
        row.append(
          el(
            "button",
            {
              class: "plus-btn",
              ariaLabel: catName(p),
              onclick: e => {
                e.stopPropagation();
                shown ? open.delete(p.id) : open.add(p.id);
                late.draw();
              },
            },
            shown ? "−" : "＋"
          )
        );
      return [row, ...(shown ? kids.map(c => line(c, true)) : [])];
    });
  const list = card(...tree(siblings("")));
  if (arrange) {
    list.classList.add("arranging");
    list.prepend(
      el(
        "small",
        { class: "plan-note" },
        T("Удерживайте строку и перетащите её или нажимайте стрелки.")
      )
    );
    groups.forEach((rows, parent) =>
      sortable(rows, (from, to) => {
        moved(siblings(parent), from, to).forEach((x, k) => (x.ord = k));
        save();
        late.draw();
      })
    );
  }
  v.append(list);
  if (arrange)
    return v.append(
      el(
        "button",
        {
          class: "sec",
          onclick: () => {
            db.cats.forEach(c => {
              if (c.type === type) delete c.ord;
            });
            save();
            late.draw();
          },
        },
        T("Вернуть как было")
      )
    );
  const gone = db.cats.filter(c => c.type === type && c.gone);
  if (gone.length)
    v.append(
      card(
        el(
          "details",
          {},
          el("summary", {}, T("Удалённые категории (") + gone.length + ")"),
          el(
            "small",
            {},
            T("Они были в вашем файле. Здесь их можно вернуть или удалить насовсем.")
          ),
          ...gone.map(c => line(c))
        )
      )
    );
}
/* under: the parent offered for a new category; after: called with its id */
export function categorySheet(c, type, under = "", after?) {
  let parent = c ? c.parent : under;
  const name = el("input", {
      placeholder: T("Название"),
      value: c ? catName(c) : "",
      maxLength: 40,
    }),
    ic = el("input", {
      placeholder: T("Значок (эмодзи)"),
      value: c ? emoji(c.id) : "",
      maxLength: 8,
    });
  const hasKids = c && db.cats.some(x => x.parent === c.id);
  const parents = db.cats.filter(x => x.type === type && !x.parent && !x.gone && x !== c);
  const parentBox = el("div", {}),
    paintParent = open => {
      parentBox.replaceChildren(
        el("small", {}, T("Родительская категория")),
        picker(
          "list" + (open ? " opened" : ""),
          parent && C[parent] ? catName(C[parent]) : T("Самостоятельная"),
          () => paintParent(!open)
        ),
        open
          ? el(
              "div",
              { class: "drop" },
              ...[{ id: "", name: T("Самостоятельная") }, ...ordered(parents, byName)].map(x =>
                el(
                  "button",
                  {
                    type: "button",
                    class: "leaf" + (x.id === parent ? " on" : ""),
                    onclick: () => {
                      parent = x.id;
                      paintParent(false);
                    },
                  },
                  x.id ? el("span", { class: "em" }, emoji(x.id)) : null,
                  x.id ? catName(x) : x.name
                )
              )
            )
          : ""
      );
    };
  paintParent(false);
  const others = [
      ["ru", T("Название на русском")],
      ["en", T("Название на английском")],
      ["be", T("Название на белорусском")],
    ].filter(x => x[0] !== LANG),
    extra = others.map(([l, label]) => {
      const auto = c ? autoName(c, l) : "";
      return el("input", {
        placeholder: auto && auto !== c.name ? label + ": " + auto : label,
        value: (c && c.tr && c.tr[l]) || "",
        maxLength: 40,
      });
    });
  sheet(
    c ? T("Изменить категорию") : T("Новая категория"),
    name,
    ic,
    el(
      "small",
      { style: "display:block;margin:0 4px 6px" },
      T("Переводы (необязательно). Свои названия приложение само не переводит.")
    ),
    ...extra,
    hasKids
      ? el(
          "small",
          { style: "display:block;margin-bottom:10px" },
          T(
            "У этой категории есть подкатегории, поэтому она остаётся самостоятельной: вложенность только одна."
          )
        )
      : parentBox,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          const t = name.value.trim();
          if (!t) return toast(T("Введите название"));
          const tr = { ...(c && c.tr) };
          if (c && t !== catName(c)) delete tr[LANG];
          others.forEach(([l], i) => {
            const x = extra[i].value.trim();
            if (x) tr[l] = x;
            else delete tr[l];
          });
          if (c) {
            Object.assign(c, {
              name: t === catName(c) ? c.name : t,
              icon: ic.value.trim(),
              parent,
              gone: false,
              tr,
            });
          } else {
            const id = uid();
            db.cats.push({ id, name: t, type, parent, icon: ic.value.trim(), tr });
            after && after(id);
          }
          index();
          save();
          closeSheet();
          late.draw();
        },
      },
      c && c.gone ? T("Вернуть и сохранить") : T("Сохранить")
    ),
    c ? el("button", { class: "sec out", onclick: () => removeSheet(c) }, T("Удалить")) : null
  );
}
export function removeSheet(c) {
  const ids = [c.id, ...db.cats.filter(x => x.parent === c.id).map(x => x.id)],
    uses = categoryUses(ids),
    /* all but a limit must go somewhere; a limit moves with them, or is dropped */
    needed = uses.records + uses.rules + uses.loans + uses.deposits + uses.purchases > 0;
  let target = "";
  const what = [
    uses.records ? T("Записей: ") + uses.records : "",
    uses.rules ? T("Регулярных платежей: {n}", { n: uses.rules }) : "",
    uses.loans ? T("Кредитов: {n}", { n: uses.loans }) : "",
    uses.deposits ? T("Вкладов: {n}", { n: uses.deposits }) : "",
    uses.purchases ? T("Запланированных покупок: {n}", { n: uses.purchases }) : "",
    uses.budget ? T("Бюджет") : "",
  ].filter(Boolean);
  sheet(
    T("Удалить «") + catName(c) + "»?",
    ids.length > 1 ? el("small", {}, T("Вместе с подкатегориями: ") + (ids.length - 1)) : null,
    el(
      "small",
      {},
      needed || uses.budget
        ? what.join(" · ") +
            ". " +
            T("Всё это перейдёт в выбранную категорию, ничего не удаляется.")
        : T("Записей в ней нет.")
    ),
    needed || uses.budget
      ? catSelect(
          "",
          catsOf(c.type).filter(x => !ids.includes(x.id)),
          T("Перенести в…"),
          t => (target = t),
          id => !hasKids(id)
        )
      : null,
    el(
      "button",
      {
        class: "main",
        style: "background:var(--out)",
        onclick: () => {
          if (needed && !target) return toast(T("Выберите, куда перенести записи"));
          moveCategory(ids, target);
          db.cats = db.cats.filter(x => !ids.includes(x.id));
          S.cat = "";
          setDrill("");
          index();
          save();
          closeSheet();
          late.draw();
        },
      },
      T("Удалить")
    ),
    el("button", { class: "sec", onclick: closeSheet }, T("Отмена"))
  );
}
