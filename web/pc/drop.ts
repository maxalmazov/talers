import { provide } from "../late";
import { T } from "../i18n";
import { EXP, INC } from "../core/util";
import { C, root } from "../core/model";
import { byName, catName, catsOf, emoji, ordered } from "../core/categories";
import { el, setSelect } from "../ui/dom";
import { pcOpen, setPcOpen } from "./filters";

provide({
  get pcCatMulti() {
    return pcCatMulti;
  },
  get pcMulti() {
    return pcMulti;
  },
  get pcSel() {
    return pcSel;
  },
});

/* Drop-down lists in the app's own look: every choice on the computer goes through these. */
export let pcOpenDrop = null;
export const pcTreeOpen = {},
  pcScroll = {};
/* a button with a list under it; fill(list,close) builds the list each time it opens */
export function pcDrop(head, fill, { key = "", cls = "" } = {}) {
  const list = el("div", { class: "dd-list", hidden: true }),
    box = el("div", { class: "dd " + cls }, head, list);
  box.close = () => {
    list.hidden = true;
    box.classList.remove("open", "right");
    if (pcOpenDrop === box) pcOpenDrop = null;
    if (key && pcOpen === key) setPcOpen("");
  };
  const show = byHand => {
    pcOpenDrop?.close();
    list.replaceChildren();
    fill(list, box.close);
    list.hidden = false;
    box.classList.add("open");
    pcOpenDrop = box;
    if (key) setPcOpen(key);
    if (!byHand) return;
    list.scrollTop = 0;
    if (list.getBoundingClientRect().right > innerWidth - 8) box.classList.add("right");
    (list.querySelector(".on") || list).scrollIntoView({ block: "nearest" });
  };
  head.type = "button";
  head.onclick = () => (list.hidden ? show(true) : box.close());
  if (key) {
    list.onscroll = () => (pcScroll[key] = list.scrollTop);
    /* the page is redrawn after a choice: a list that stays open comes back where it was */
    if (pcOpen === key) {
      show(false);
      setTimeout(() => {
        list.scrollTop = pcScroll[key] || 0;
        if (list.getBoundingClientRect().right > innerWidth - 8) box.classList.add("right");
      });
    }
  }
  return box;
}
document.addEventListener(
  "click",
  e => {
    if (pcOpenDrop && e.target.isConnected && !pcOpenDrop.contains(e.target)) {
      setPcOpen("");
      pcOpenDrop.close();
    }
  },
  true
);

/* one value out of several */
export function pcSel(value, options, on) {
  const find = v => options.find(o => String(o[0]) === String(v)) || options[0] || ["", ""];
  const label = el("span", {}, find(value)[1]),
    head = el("button", { class: "pick" }, label, el("i", {}));
  const box = pcDrop(
    head,
    (list, close) =>
      list.append(
        ...options.map(([v, t]) => {
          const b = el(
            "button",
            {
              type: "button",
              class: "opt" + (String(v) === box.value ? " on" : ""),
              onclick: () => {
                close();
                box.value = String(v);
                label.textContent = t;
                on && on(box.value);
              },
            },
            t
          );
          b.dataset.v = v;
          return b;
        })
      ),
    { cls: "one" }
  );
  box.value = String(find(value)[0]);
  return box;
}
/* the app's own lists (settings, filters, sheets) look the same here */
setSelect((value, options, on) => pcSel(value, options, on));

export const pcCheck = (state, label, on, v) => {
  const c = el("input", {
    type: "checkbox",
    checked: state === true,
    indeterminate: state === "some",
  });
  c.onchange = on;
  c.value = v;
  return el("label", { class: "opt" }, c, ...[].concat(label));
};
export const pcMultiHead = () => el("button", { class: "pick" }, el("span", {}), el("i", {}));
export const pcClearRow = on =>
  el("button", { type: "button", class: "link dd-clear", onclick: on }, T("Сбросить"));

/* a drop-down with check boxes; nothing checked means everything */
export function pcMulti(key, title, options, selected, on) {
  const set = new Set(selected),
    head = pcMultiHead(),
    paint = () => {
      head.firstChild.textContent = title + ": " + (set.size || T("все"));
      head.classList.toggle("set", set.size > 0);
    };
  paint();
  return pcDrop(
    head,
    list => {
      const fill = () =>
        list.replaceChildren(
          pcClearRow(() => {
            set.clear();
            paint();
            fill();
            on([]);
          }),
          ...options.map(([v, t]) =>
            pcCheck(
              set.has(v),
              el("span", {}, t),
              () => {
                set.has(v) ? set.delete(v) : set.add(v);
                paint();
                on([...set]);
              },
              v
            )
          )
        );
      fill();
    },
    { key }
  );
}
/* categories as a tree: a parent stands for all its subcategories and opens to show them */
export function pcCatMulti(key, title, selected, on) {
  const set = new Set(selected),
    head = pcMultiHead(),
    open = (pcTreeOpen[key] ??= new Set());
  const paint = () => {
    head.firstChild.textContent = title + ": " + (set.size || T("все"));
    head.classList.toggle("set", set.size > 0);
  };
  paint();
  const kidsOf = (p, all) =>
    ordered(
      all.filter(c => c.parent === p),
      byName
    );
  return pcDrop(
    head,
    list => {
      const change = () => {
        paint();
        fill();
        on([...set]);
      };
      const fill = () => {
        const out = [
          pcClearRow(() => {
            set.clear();
            change();
          }),
        ];
        for (const type of [EXP, INC]) {
          const all = catsOf(type),
            tops = ordered(
              [...new Set(all.map(c => root(c.id)))].map(id => C[id]).filter(Boolean),
              byName
            );
          if (tops.length)
            out.push(el("small", { class: "dd-group" }, type === EXP ? T("Расходы") : T("Доходы")));
          for (const p of tops) {
            const kids = kidsOf(p.id, all),
              shown = open.has(p.id),
              some = kids.some(k => set.has(k.id));
            const toggle = el(
              "button",
              {
                type: "button",
                class: "twist",
                ariaLabel: catName(p),
                onclick: () => {
                  shown ? open.delete(p.id) : open.add(p.id);
                  fill();
                },
              },
              kids.length ? (shown ? "▾" : "▸") : ""
            );
            toggle.disabled = !kids.length;
            out.push(
              el(
                "div",
                { class: "tree-row" },
                toggle,
                pcCheck(
                  set.has(p.id) ? true : some ? "some" : false,
                  [el("span", { class: "em" }, emoji(p.id)), el("span", {}, catName(p))],
                  () => {
                    const had = set.has(p.id);
                    set.delete(p.id);
                    kids.forEach(k => set.delete(k.id));
                    if (!had) set.add(p.id);
                    change();
                  },
                  p.id
                )
              )
            );
            if (shown)
              for (const k of kids)
                out.push(
                  el(
                    "div",
                    { class: "tree-row kid" },
                    pcCheck(
                      set.has(k.id) || set.has(p.id),
                      [el("span", { class: "em" }, emoji(k.id)), el("span", {}, catName(k))],
                      () => {
                        if (set.has(p.id)) {
                          set.delete(p.id);
                          kids.forEach(x => {
                            if (x.id !== k.id) set.add(x.id);
                          });
                        } else set.has(k.id) ? set.delete(k.id) : set.add(k.id);
                        if (kids.every(x => set.has(x.id))) {
                          kids.forEach(x => set.delete(x.id));
                          set.add(p.id);
                        }
                        change();
                      },
                      k.id
                    )
                  )
                );
          }
        }
        const at = list.scrollTop;
        list.replaceChildren(...out);
        list.scrollTop = at;
      };
      fill();
    },
    { key, cls: "cats-dd" }
  );
}

export function setPcOpenDrop(value: typeof pcOpenDrop) {
  pcOpenDrop = value;
}
