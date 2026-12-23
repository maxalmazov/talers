import { late } from "../late";
import { T } from "../i18n";
import { EXP, INC } from "../core/util";
import { A, C, aname, db, full, hasKids, root } from "../core/model";
import { byName, catName, emoji, ordered } from "../core/categories";
import { el } from "../ui/dom";
import { fold } from "../ui/notes";

/*
 * A field to pick from a list by typing: categories, accounts, tags, earlier comments. The list
 * opens under the field; arrows, Enter and Esc work, a click too. No dialogs.
 */
export interface ComboItem {
  id: string;
  label: string;
  /** what the field shows once it is chosen, when it is not the label */
  chosen?: string;
  icon?: string;
  hint?: string;
  /** a subcategory: set in under its parent */
  kid?: boolean;
  /** a heading, cannot be chosen */
  head?: boolean;
  /** runs instead of choosing */
  run?: () => void;
}
export interface ComboOptions {
  label: string;
  placeholder?: string;
  value?: string;
  /** the items for the typed text, "" shows everything */
  find: (q: string) => ComboItem[];
  pick: (item: ComboItem) => void;
  /** any text may stay in the field; typed gets it at every key */
  free?: boolean;
  typed?: (text: string) => void;
  /** the field is emptied after a choice (adding tags) */
  empties?: boolean;
}
let serial = 0;
export function pcCombo(o: ComboOptions) {
  const id = "cb" + ++serial;
  let items: ComboItem[] = [],
    at = -1,
    open = false,
    shown = o.value || "";
  const input = el("input", {
      type: "text",
      value: shown,
      placeholder: o.placeholder || "",
      autocomplete: "off",
      spellcheck: false,
    }),
    list = el("div", { class: "combo-list", id, hidden: true }),
    box: HTMLElement & { set?: (text: string) => void; input?: HTMLInputElement } = el(
      "div",
      { class: "combo" + (o.free ? " free" : "") },
      input,
      list
    );
  for (const [k, v] of [
    ["role", "combobox"],
    ["aria-label", o.label],
    ["aria-autocomplete", "list"],
    ["aria-expanded", "false"],
    ["aria-controls", id],
  ])
    input.setAttribute(k, v);
  list.setAttribute("role", "listbox");
  const mark = (n: number) => {
    at = n;
    [...list.children].forEach((x, i) => {
      x.classList.toggle("at", i === n);
      x.setAttribute("aria-selected", String(i === n));
    });
    const x = list.children[n] as HTMLElement;
    if (x) {
      input.setAttribute("aria-activedescendant", x.id);
      /* within the list only: the panel must not jump */
      if (x.offsetTop < list.scrollTop) list.scrollTop = x.offsetTop - 6;
      else if (x.offsetTop + x.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = x.offsetTop + x.offsetHeight - list.clientHeight + 6;
    } else input.removeAttribute("aria-activedescendant");
  };
  const step = (d: number) => {
    let n = at;
    for (let i = 0; i < items.length; i++) {
      n = (n + d + items.length) % items.length;
      if (!items[n].head) return mark(n);
    }
  };
  const show = (q: string) => {
    items = o.find(q);
    list.replaceChildren(
      ...items.map((x, i) => {
        const row = el(
          "div",
          {
            id: id + "-" + i,
            class: "opt" + (x.head ? " head" : "") + (x.kid ? " kid" : ""),
            onmousedown: e => e.preventDefault(),
            onclick: () => !x.head && choose(x),
          },
          x.icon ? el("span", { class: "em" }, x.icon) : null,
          el("span", { class: "grow" }, x.label),
          x.hint ? el("small", {}, x.hint) : null
        );
        row.setAttribute("role", x.head ? "presentation" : "option");
        return row;
      })
    );
    open = items.length > 0;
    list.hidden = !open;
    input.setAttribute("aria-expanded", String(open));
    /* typing marks the first match; just opened marks what is chosen; free text marks nothing */
    const first = items.findIndex(x => !x.head),
      same = items.findIndex(x => !x.head && (x.chosen || x.label) === shown);
    mark(o.free && !o.empties ? -1 : q ? first : same >= 0 ? same : o.empties ? -1 : first);
  };
  const hide = () => {
    open = false;
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };
  const choose = (x: ComboItem) => {
    hide();
    if (x.run) return x.run();
    shown = o.empties ? "" : x.chosen || x.label;
    input.value = shown;
    o.pick(x);
  };
  input.onfocus = () => {
    if (!o.free) input.select();
    if (!o.free || o.empties) show("");
  };
  input.onclick = () => !open && (!o.free || o.empties) && show("");
  input.oninput = () => {
    if (o.free) shown = input.value;
    o.typed?.(input.value);
    show(input.value.trim());
  };
  input.onblur = () => {
    hide();
    if (!o.free) input.value = shown;
  };
  input.onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show(o.free ? input.value.trim() : "");
      return step(e.key === "ArrowDown" ? 1 : -1);
    }
    if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      hide();
      if (!o.free) input.value = shown;
      return;
    }
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === "Enter" && open && at >= 0) {
      e.preventDefault();
      e.stopPropagation();
      return choose(items[at]);
    }
    /* leaving with Tab after typing takes the match, like every such field */
    if (e.key === "Tab" && open && at >= 0 && !o.free && input.value !== shown) choose(items[at]);
  };
  box.input = input;
  box.set = text => {
    shown = text;
    input.value = text;
  };
  return box;
}

const words = (q: string) => fold(q).split(/\s+/).filter(Boolean);
const matches = (text: string, w: string[]) => {
  const t = fold(text);
  return w.every(x => t.includes(x));
};
/** How often each category was used lately. */
export function catUses(type: number) {
  const uses: Record<string, number> = {};
  for (const x of db.tx.slice(-1500))
    if (x.type === type && x.cat) uses[x.cat] = (uses[x.cat] || 0) + 1;
  return uses;
}
export const frequentCats = (type: number, n: number): string[] => {
  const uses = catUses(type);
  return Object.keys(uses)
    .filter(id => C[id] && !C[id].gone && !hasKids(id) && C[id].type === type)
    .sort((a, b) => uses[b] - uses[a])
    .slice(0, n);
};
const catItem = (id: string, kid = false): ComboItem => ({
  id,
  label: kid ? catName(C[id]) : full(id),
  chosen: emoji(id) + " " + full(id),
  icon: emoji(id),
  kid,
});
/** Categories of a type: the frequent ones, then the tree; typing searches the full names. */
export function findCats(type: number, q: string, created?: (id: string) => void): ComboItem[] {
  const live = db.cats.filter(c => c.type === type && !c.gone),
    uses = catUses(type),
    w = words(q);
  const add: ComboItem[] = created
    ? [
        {
          id: "",
          label: T("Новая категория…"),
          icon: "＋",
          run: () => late.categorySheet(null, type, "", created),
        },
      ]
    : [];
  if (w.length)
    return [
      ...live
        .filter(c => !hasKids(c.id) && matches(full(c.id), w))
        .sort(
          (a, b) =>
            +fold(catName(b)).startsWith(w[0]) - +fold(catName(a)).startsWith(w[0]) ||
            (uses[b.id] || 0) - (uses[a.id] || 0)
        )
        .slice(0, 40)
        .map(c => catItem(c.id)),
      ...add,
    ];
  const out: ComboItem[] = [],
    often = frequentCats(type, 5);
  if (often.length && live.length > 12)
    out.push({ id: "", label: T("Часто"), head: true }, ...often.map(id => catItem(id)), {
      id: "",
      label: T("Все"),
      head: true,
    });
  for (const p of ordered(
    live.filter(c => root(c.id) === c.id),
    byName
  )) {
    const kids = ordered(
      live.filter(c => c.parent === p.id),
      byName
    );
    if (!kids.length) out.push(catItem(p.id));
    else
      out.push(
        { id: "", label: catName(p), icon: emoji(p.id), head: true },
        ...kids.map(k => catItem(k.id, true))
      );
  }
  return [...out, ...add];
}
export const catChosen = (id: string) => (id && C[id] ? emoji(id) + " " + full(id) : "");
export function catCombo(type: number, value: string, pick: (id: string) => void, create = true) {
  const box = pcCombo({
    label: T("Категория"),
    placeholder: T("Найти категорию"),
    value: catChosen(value),
    find: q =>
      findCats(
        type,
        q,
        create
          ? id => {
              box.set(catChosen(id));
              pick(id);
            }
          : undefined
      ),
    pick: x => pick(x.id),
  });
  return box;
}
export const findAccs = (q: string, only = (a: Account) => !a.hidden): ComboItem[] =>
  db.accounts
    .filter(a => !a.gone && only(a) && matches(aname(a.id), words(q)))
    .map(a => ({ id: a.id, label: aname(a.id), hint: a.cur || "BYN" }));
export const accCombo = (
  value: string,
  pick: (id: string) => void,
  label = T("Счёт"),
  only?: (a: Account) => boolean
) =>
  pcCombo({
    label,
    placeholder: T("Найти счёт"),
    value: A[value] ? aname(value) : "",
    find: q => findAccs(q, only),
    pick: x => pick(x.id),
  });
export const typeWord = (t: number) =>
  t === EXP ? T("Расход") : t === INC ? T("Доход") : T("Перевод");
