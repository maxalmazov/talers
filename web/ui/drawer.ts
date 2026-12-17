import { late, provide } from "../late";
import { T } from "../i18n";
import { S, db } from "../core/model";
import { el, icon, toast } from "./dom";
import { save } from "../data/storage";
import { NAV, NAV_MAX, goNav, navCurrent, navItems } from "./nav";

provide({
  get closeDrawer() {
    return closeDrawer;
  },
  get syncDrawerTab() {
    return syncDrawerTab;
  },
});

/*
 * The side menu: every section of the app, opened by a swipe from the left edge of the screen.
 * The drawer follows the finger both ways. A pin next to each section puts it on the bottom menu
 * or takes it off. Only on the phone; the computer has its own side menu.
 */
export const EDGE = 28;
let box: HTMLElement | null = null,
  shade: HTMLElement | null = null;

export const drawerOpen = () => !!box && box.classList.contains("open");

function build() {
  if (box) return;
  shade = el("div", { id: "drawer-shade", onclick: () => closeDrawer() });
  box = el("aside", { id: "drawer", role: "dialog", ariaLabel: T("Разделы") });
  document.body.append(shade, box);
  /* a swipe to the left closes it, following the finger */
  let x0: number | null = null,
    y0 = 0,
    lock: boolean | null = null;
  box.addEventListener(
    "touchstart",
    e => {
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      lock = null;
    },
    { passive: true }
  );
  box.addEventListener(
    "touchmove",
    e => {
      if (x0 === null) return;
      const dx = e.touches[0].clientX - x0,
        dy = e.touches[0].clientY - y0;
      if (lock === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        lock = Math.abs(dx) > Math.abs(dy);
      }
      if (!lock) return;
      e.preventDefault();
      place(Math.min(0, dx));
    },
    { passive: false }
  );
  box.addEventListener("touchend", e => {
    if (x0 === null || !lock) return void (x0 = null);
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    dx < -box!.offsetWidth / 4 ? closeDrawer() : openDrawer();
  });
}

/** The drawer moved by dx from fully open (dx ≤ 0), without animation. */
function place(dx: number) {
  const w = box!.offsetWidth;
  box!.style.transition = shade!.style.transition = "none";
  box!.style.transform = `translateX(${Math.min(0, dx)}px)`;
  shade!.style.opacity = String(Math.max(0, 1 + dx / w));
  shade!.hidden = false;
}

function settle() {
  box!.style.transition = shade!.style.transition = "";
  box!.style.transform = "";
  shade!.style.opacity = "";
}

function fill() {
  const on = navItems(),
    current = navCurrent();
  const pin = (k: string) => {
    const has = on.includes(k),
      fixed = k === "home";
    return el(
      "button",
      {
        type: "button",
        class: "drawer-pin" + (has ? " on" : ""),
        disabled: fixed,
        ariaPressed: String(has),
        ariaLabel:
          (has ? T("Убрать из нижнего меню") : T("Добавить в нижнее меню")) + ": " + NAV[k][0],
        title: has ? T("В нижнем меню") : T("Добавить в нижнее меню"),
        onclick: (e: Event) => {
          e.stopPropagation();
          if (fixed) return;
          if (!has && on.length >= NAV_MAX) return toast(T("Не больше четырёх пунктов"));
          db.nav = has ? on.filter(x => x !== k) : [...on, k];
          save();
          late.draw();
          fill();
        },
      },
      has ? "★" : "☆"
    );
  };
  box!.replaceChildren(
    el("h2", {}, T("Разделы")),
    el(
      "div",
      { class: "drawer-list" },
      ...Object.keys(NAV).map(k =>
        el(
          "div",
          {
            class: "drawer-item" + (current === k ? " sel" : ""),
            role: "button",
            tabIndex: 0,
            onclick: () => {
              closeDrawer();
              goNav(k);
            },
          },
          icon(NAV[k][1]),
          el("span", { class: "grow" }, NAV[k][0]),
          pin(k)
        )
      )
    ),
    el(
      "small",
      { class: "plan-note" },
      T("★ — в нижнем меню, до четырёх пунктов. «Главная» есть всегда.")
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          closeDrawer();
          S.tab = "settings";
          S.edited = "navbar";
          late.draw();
        },
      },
      T("Настроить нижнее меню")
    )
  );
}

/*
 * A small tab on the left edge, where the swipe works: a tap opens the menu too. Until the menu has
 * been opened once, a bubble next to it says what it is. It can be turned off in the bottom menu settings.
 */
let tab: HTMLElement | null = null;
export function syncDrawerTab() {
  if ((window as any).PC) return;
  if (!tab) {
    tab = el(
      "button",
      { id: "drawer-tab", type: "button", ariaLabel: T("Разделы"), onclick: () => openDrawer() },
      el("span", { class: "drawer-bubble" }, T("Меню разделов: проведите от края или нажмите"))
    );
    document.body.append(tab);
  }
  tab.hidden = db.drawerTab === false;
  /* the bubble shows for a while after each start, until the menu has been opened once */
  tab.classList.toggle("hint", !db.drawerSeen && !bubbleDone);
  if (!db.drawerSeen && !bubbleTimer)
    bubbleTimer = window.setTimeout(() => {
      bubbleDone = true;
      tab?.classList.remove("hint");
    }, 8000);
}
let bubbleDone = false,
  bubbleTimer = 0;

export function openDrawer() {
  if (!db.drawerSeen) {
    db.drawerSeen = true;
    save();
    syncDrawerTab();
  }
  build();
  fill();
  shade!.hidden = false;
  settle();
  box!.classList.add("open");
  shade!.classList.add("open");
}

export function closeDrawer() {
  if (!box) return false;
  const was = drawerOpen() || !shade!.hidden;
  settle();
  box.classList.remove("open");
  shade!.classList.remove("open");
  setTimeout(() => {
    if (!drawerOpen()) shade!.hidden = true;
  }, 260);
  return was;
}

/* Nothing else may be open, and the computer has its own menu. */
const free = () =>
  !(window as any).PC &&
  ["shade", "pop", "lock"].every(id => {
    const x = document.getElementById(id);
    return !x || x.hidden;
  });

/*
 * The swipe from the edge. It is caught before every other swipe of the screen (calendar days,
 * months, records), so a touch that starts at the very edge belongs to the drawer.
 */
let edge: { x: number; y: number; lock: boolean | null } | null = null;
document.addEventListener(
  "touchstart",
  e => {
    edge = null;
    const p = e.touches[0];
    if (e.touches.length > 1 || p.clientX > EDGE || drawerOpen() || !free()) return;
    edge = { x: p.clientX, y: p.clientY, lock: null };
    e.stopPropagation();
  },
  { capture: true, passive: true }
);
document.addEventListener(
  "touchmove",
  e => {
    if (!edge) return;
    e.stopPropagation();
    const p = e.touches[0],
      dx = p.clientX - edge.x,
      dy = p.clientY - edge.y;
    if (edge.lock === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      edge.lock = dx > 0 && Math.abs(dx) > Math.abs(dy);
      if (edge.lock) {
        build();
        fill();
      }
    }
    if (!edge.lock) return void (edge = null);
    e.preventDefault();
    place(dx - box!.offsetWidth);
  },
  { capture: true, passive: false }
);
document.addEventListener(
  "touchend",
  e => {
    if (!edge) return;
    e.stopPropagation();
    const was = edge;
    edge = null;
    if (!was.lock) return;
    const dx = e.changedTouches[0].clientX - was.x;
    dx > box!.offsetWidth / 3 ? openDrawer() : closeDrawer();
  },
  { capture: true }
);
