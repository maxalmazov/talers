/* Small shared pieces of the computer's pages: tables, how a record is written, photos. */
import { T } from "../i18n";
import { ADJ, EXP, INC, TRF, native } from "../core/util";
import { A, aname, full, num } from "../core/model";
import { digits, sym } from "../core/currency";
import { el, popup } from "../ui/dom";

/* Photos live on the phone; each is fetched once, without holding up the page. */
const got = new Map<string, Promise<string>>();
const load = (name: string) => {
  if (!got.has(name))
    got.set(
      name,
      native.photoLater(name).catch(() => {
        got.delete(name);
        return "";
      })
    );
  return got.get(name);
};
export function pcPhoto(name: string) {
  const img = el("img", { alt: T("Фото"), class: "photo-small" });
  void load(name).then(s => s && (img.src = s));
  const b = el("button", { type: "button", ariaLabel: T("Открыть фото") }, img);
  b.onclick = () => {
    const full = el("img", { class: "photo-full", alt: T("Фото") });
    void load(name).then(s => s && (full.src = s));
    popup(full);
  };
  return b;
}

export const pcTableOf = (cols, rows, cls = "") =>
  el(
    "table",
    { class: "pc-table " + cls },
    el("thead", {}, el("tr", {}, ...cols.map(([n, c]) => el("th", { class: c || "" }, n)))),
    el("tbody", {}, ...rows)
  );
export const pcRow = (cells, on?, cls = "") => {
  const tr = el(
    "tr",
    { class: cls },
    ...cells.map(c =>
      Array.isArray(c)
        ? el("td", { class: c[1] }, ...[].concat(c[0]).filter(x => x != null))
        : el("td", {}, c)
    )
  );
  if (on) {
    tr.tabIndex = 0;
    tr.classList.add("go");
    tr.onclick = on;
    tr.onkeydown = e => {
      if (e.key === "Enter") on();
    };
  }
  return tr;
};
export const pcSign = x => {
  const cur = A[x.acc] ? A[x.acc].cur : "BYN";
  return (
    (x.type === INC ? "+" : x.type === EXP ? "−" : "") +
    num(x.amt, digits(cur)) +
    (cur === "BYN" ? "" : " " + sym(cur))
  );
};
export const pcKind = x => (x.type === INC ? "in" : x.type === EXP ? "out" : "");
export const pcWhat = x =>
  x.type === TRF
    ? aname(x.acc) + " → " + aname(x.to)
    : x.type === ADJ
      ? T("Корректировка баланса")
      : x.cat
        ? full(x.cat)
        : "";
