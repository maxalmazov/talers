import { T } from "../i18n";
import { el } from "../ui/dom";

/*
 * The panel at the right edge: details of a record or an account and the record form. It is not a
 * dialog: the page beside it stays visible and usable, on wide screens nothing is covered.
 */
export interface PanelView {
  /** what it shows: "new", "edit:ID", "tx:ID", "acc:ID" */
  key: string;
  title: string;
  body: any[];
  /** buttons that stay at the bottom */
  foot?: any[];
  /** called when it is closed or gives way to another view */
  leave?: () => void;
  /** draws it anew after the data changed; none: it is left alone (a form) */
  redraw?: () => void;
}
let now: PanelView | null = null,
  from: HTMLElement | null = null;
export const panelKey = () => now?.key || "";

export function openPanel(p: PanelView) {
  let box = document.getElementById("pc-panel");
  const again = now?.key === p.key,
    y = again ? box?.querySelector(".panel-body")?.scrollTop : 0;
  if (!box) {
    box = el("aside", { id: "pc-panel", tabIndex: -1 });
    document.body.append(box);
  }
  if (now && !again) now.leave?.();
  if (!now) from = document.activeElement as HTMLElement;
  now = p;
  box.setAttribute("role", "complementary");
  box.setAttribute("aria-label", p.title);
  const body = el("div", { class: "panel-body" }, ...p.body);
  box.replaceChildren(
    el(
      "div",
      { class: "panel-head" },
      el("h2", {}, p.title),
      el(
        "button",
        {
          type: "button",
          class: "tool",
          title: T("Закрыть") + " (Esc)",
          ariaLabel: T("Закрыть"),
          onclick: () => closePanel(),
        },
        "✕"
      )
    ),
    body,
    ...(p.foot ? [el("div", { class: "panel-foot" }, ...p.foot)] : [])
  );
  body.scrollTop = y || 0;
  document.body.classList.add("with-panel");
}
/** False when there was none. The keyboard goes back to where it was. */
export function closePanel(): boolean {
  if (!now) return false;
  now.leave?.();
  now = null;
  document.getElementById("pc-panel")?.remove();
  document.body.classList.remove("with-panel");
  if (from?.isConnected) from.focus({ preventScroll: true });
  from = null;
  return true;
}
/** After every drawing of the page: details follow the data, forms are left alone. */
export function redrawPanel() {
  now?.redraw?.();
}
/** Label and value lines; empty values are left out. */
export const facts = (rows: [string, any][]) =>
  el(
    "dl",
    { class: "facts" },
    ...rows
      .filter(([, v]) => v !== "" && v != null)
      .flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, ...[].concat(v))])
  );
/** The screen the panel was opened over; a panel about a record outlives a change of the period. */
