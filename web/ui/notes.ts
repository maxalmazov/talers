import { late } from "../late";
import { T } from "../i18n";
import { TRF } from "../core/util";
import { C, cname, db, hasKids } from "../core/model";
import { emoji } from "../core/categories";
import { clearable, el } from "./dom";

/* The comment field: earlier comments are offered while typing. */
export const fold = s => s.toLowerCase().replace(/ё/g, "е").trim();
/* matching comments of the same kind of record; the current category first, then the most used */
export function noteSuggestions(text, type, cat, limit = 5) {
  const q = fold(text);
  if (!q) return [];
  const found = new Map();
  db.tx.forEach((x, i) => {
    if (x.type !== type || !x.note) return;
    const k = fold(x.note);
    if (k === q || !k.includes(q)) return;
    let e = found.get(k);
    if (!e) found.set(k, (e = { note: x.note, n: 0, last: 0, here: 0, cats: {} }));
    e.n++;
    e.last = i;
    e.note = x.note;
    if (x.cat) {
      e.cats[x.cat] = (e.cats[x.cat] || 0) + 1;
      if (cat && x.cat === cat) e.here++;
    }
  });
  const rank = e => [e.here ? 1 : 0, fold(e.note).startsWith(q) ? 1 : 0, e.n, e.last];
  return [...found.values()]
    .sort((a, b) => {
      const x = rank(a),
        y = rank(b);
      for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
      return 0;
    })
    .slice(0, limit)
    .map(e => ({
      note: e.note,
      cat:
        Object.keys(e.cats)
          .sort((a, b) => e.cats[b] - e.cats[a])
          .find(id => C[id] && !C[id].gone && !hasKids(id)) || "",
    }));
}
export function noteField(f) {
  const input = el("input", { placeholder: T("Комментарий"), maxLength: 200, autocomplete: "off" }),
    list = el("div", { class: "suggest" });
  /* a tap on a suggestion must not take the focus away before it is applied */
  list.onmousedown = e => e.preventDefault();
  input.value = f.note;
  const paint = () =>
    list.replaceChildren(
      ...noteSuggestions(f.note, f.type, f.cat).map(s =>
        el(
          "button",
          {
            type: "button",
            onclick: () => {
              f.note = input.value = s.note;
              list.replaceChildren();
              if (!f.cat && s.cat && f.type < TRF) {
                f.cat = s.cat;
                late.draw();
              }
            },
          },
          el("span", {}, s.note),
          s.cat ? el("small", {}, emoji(s.cat) + " " + cname(s.cat)) : null
        )
      )
    );
  input.oninput = () => {
    f.note = input.value.slice(0, 200);
    paint();
  };
  input.onfocus = paint;
  input.onblur = () => list.replaceChildren();
  return el(
    "div",
    { class: "note-field" },
    clearable(input, () => {
      f.note = "";
      list.replaceChildren();
    }),
    list
  );
}
