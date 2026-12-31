import { late } from "../late";
import { LANG, T } from "../i18n";
import { $, MONTHS, pad, refused, zoomed } from "../core/util";
import { S, aname, db, full, today } from "../core/model";

/* DOM helpers */
export function el(tag, props?, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) {
    if (k === "class") e.className = props[k];
    else e[k] = props[k];
  }
  e.append(...kids.filter(k => k != null && k !== false));
  if (props?.onclick) tappable(e, props.tabIndex !== undefined);
  return e;
}
/**
 * What can be tapped can be reached from the keyboard and a screen reader too: it takes the focus,
 * and Enter or Space press it. Buttons and fields do that by themselves; an element that handles
 * its own focus is left alone.
 */
export function tappable(e: HTMLElement, own = false) {
  if (own || /^(BUTTON|A|INPUT|SELECT|TEXTAREA|LABEL)$/.test(e.tagName)) return e;
  e.tabIndex = 0;
  /* a row or a cell of a table keeps its meaning */
  if (!/^(TR|TD|TH)$/.test(e.tagName)) e.setAttribute("role", "button");
  e.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (ev.target !== e || ev.defaultPrevented || (ev.key !== "Enter" && ev.key !== " ")) return;
    ev.preventDefault();
    ev.stopPropagation();
    e.click();
  });
  return e;
}
export const opt = (v, t, sel) => el("option", { value: v, selected: v === sel }, t);
export const card = (...k) => el("div", { class: "card" }, ...k);
export const accOptions = all => [
  ...(all ? [["", T("Все счета")]] : []),
  ...db.accounts
    .filter(a => !a.gone && !a.hidden)
    .map(a => [a.id, aname(a.id) + (a.gone ? T(" — удалён") : "")]),
];
export const catOptions = type =>
  db.cats
    .filter(c => c.type === type)
    .map(c => [c.id, full(c.id)])
    .sort((a, b) => a[1].localeCompare(b[1]));
/* ===== Interface ===== */
export const ICONS = {
  exit: "M14 4H6v16h8M11 12h10M17 8l4 4-4 4",
  eye: "M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
  eyeOff:
    "M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6zM4 3l16 18",
  home: "M3 11l9-7 9 7M5 10v10h14V10",
  list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  chart: "M5 20V11M12 20V4M19 20v-6",
  wallet: "M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2h12M16 14h.01",
  plus: "M12 5v14M5 12h14",
  back: "M15 5l-7 7 7 7",
  gear: "M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4",
  cal: "M4 6h16v15H4zM4 10h16M8 3v4M16 3v4",
  pie: "M11 4a8.5 8.5 0 109 9h-9zM15 3a7 7 0 016 6h-6z",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5",
  mark: "M6 3h12v18l-6-4-6 4z",
  star: "M12 4l2.4 5 5.6.7-4 3.9 1 5.4-5-2.7-5 2.7 1-5.4-4-3.9 5.6-.7z",
  filter: "M4 6h16M7 12h10M10 18h4",
  target:
    "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7a5 5 0 100 10 5 5 0 000-10zM12 11a1 1 0 100 2 1 1 0 000-2z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  tag: "M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01",
  fold: "M13 6l-6 6 6 6M19 6l-6 6 6 6",
  loan: "M4 10h16M6 10v8M10 10v8M14 10v8M18 10v8M3 20h18M12 3l9 5H3z",
};
export function icon(n) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  s.setAttribute("viewBox", "0 0 24 24");
  p.setAttribute("d", ICONS[n]);
  s.append(p);
  return s;
}
/* Sheet, toast, bars */
/*
 * A window with a button that saves what is in it (.main) is not closed by "back", a tap beside it
 * or a swipe while something in it was changed: it asks first. What it holds is noted when the user
 * first reaches for it, so that what the app fills in by itself does not count. A window whose
 * changes are saved at once says so with dataset.live.
 */
let before: string | null = null,
  /* it was changed and then drawn anew */
  redrawn = false,
  titled = "";
function held() {
  return JSON.stringify(
    [
      ...$("sheet").querySelectorAll<HTMLInputElement>(
        "input:not([type=search]), textarea, button"
      ),
    ].map((x: HTMLInputElement) =>
      x.tagName === "BUTTON"
        ? x.classList.contains("pick")
          ? x.value
          : x.classList.contains("on")
            ? x.textContent || "on"
            : ""
        : x.type === "checkbox" || x.type === "radio"
          ? x.checked
          : x.value
    )
  );
}
const unsaved = () =>
  !$("shade").hidden &&
  !$("sheet").dataset.live &&
  !!$("sheet").querySelector("button.main") &&
  (redrawn || (before !== null && held() !== before));
const note = () => {
  before ??= held();
};
for (const type of ["pointerdown", "keydown", "beforeinput", "click"])
  $("sheet").addEventListener(type, note, true);
$("sheet").addEventListener(
  "focusin",
  e => {
    if ((e.target as HTMLElement).matches("input, textarea")) note();
  },
  true
);
const forget = () => {
  before = null;
  redrawn = false;
};
export function sheet(title, ...nodes) {
  if (refused) return;
  redrawn = String(title) === titled && unsaved();
  before = null;
  titled = String(title);
  delete $("sheet").dataset.day;
  delete $("sheet").dataset.live;
  $("sheet").replaceChildren(el("h2", {}, title), ...nodes.filter(Boolean));
  $("shade").hidden = false;
}
export function closeSheet() {
  if (refused) return;
  $("shade").hidden = true;
  forget();
  delete $("sheet").dataset.day;
}
/** Runs `go` at once when nothing would be lost by it, otherwise after a question. */
export function unlessChanged(changed: boolean, go: () => void) {
  if (!changed) return go();
  confirmBox(T("Закрыть без сохранения? Введённое пропадёт."), go);
}
/**
 * Says what is wrong right at the fields of the window, and shows the first of them. A mark goes
 * away as soon as its field is typed in.
 */
export function markBad(list: [Element | null | undefined, string][]) {
  const box = $("sheet");
  box.querySelectorAll(".field-error").forEach(x => x.remove());
  box.querySelectorAll(".bad").forEach(x => x.classList.remove("bad"));
  for (const [node, text] of list) {
    if (!node) continue;
    node.classList.add("bad");
    const note = el("small", { class: "out field-error", role: "alert" }, text);
    node.matches("label") ? node.append(note) : node.after(note);
    node.addEventListener(
      "input",
      () => {
        node.classList.remove("bad");
        note.remove();
      },
      { once: true }
    );
  }
  list.find(x => x[0])?.[0]!.scrollIntoView({ block: "center" });
}
/** Closing by the user, as against closing after a save. */
export const dismissSheet = () => unlessChanged(unsaved(), closeSheet);
/* a window's own way back to where it was opened from is a way of closing it too */
$("sheet").addEventListener(
  "click",
  e => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b || b.textContent !== T("Назад") || !unsaved()) return;
    e.stopPropagation();
    unlessChanged(true, () => {
      forget();
      b.click();
    });
  },
  true
);
$("shade").onclick = e => {
  if (e.target === $("shade")) dismissSheet();
};
export let toastTimer;
export function toast(s) {
  if (refused) return;
  const t = $("toast");
  /* shown first: a screen reader tells what changes in what it can see */
  t.hidden = false;
  t.classList.remove("undo");
  t.textContent = s;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 1800);
}
/* a message with a way back, for longer than a plain one */
export function offerUndo(text: string, undo: () => void) {
  if (refused) return;
  toast(text);
  const t = $("toast");
  t.classList.add("undo");
  t.append(
    el(
      "button",
      {
        type: "button",
        onclick: () => {
          t.hidden = true;
          undo();
        },
      },
      T("Вернуть")
    )
  );
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 8000);
}
/* ===== Own dialogs, lists and calendar instead of the system ones ===== */
export function popup(...nodes) {
  if (refused) return;
  const box = $("popbox");
  box.setAttribute("role", "dialog");
  box.replaceChildren(...nodes.filter(Boolean));
  $("pop").hidden = false;
  box.scrollTop = 0;
  if (document.activeElement) document.activeElement.blur();
}
export function closePop() {
  if (refused) return;
  $("pop").hidden = true;
}
$("pop").onclick = e => {
  if (e.target === $("pop")) closePop();
};
export function dialog(text, ok?, cancel?) {
  popup(
    el("p", {}, text),
    el(
      "div",
      { class: "two" },
      cancel ? el("button", { class: "sec", onclick: closePop }, T("Отмена")) : null,
      el(
        "button",
        {
          class: "main",
          onclick: () => {
            closePop();
            if (ok) ok();
          },
        },
        T("Готово")
      )
    )
  );
  /* a message or a question: it is read out as it appears */
  $("popbox").setAttribute("role", "alertdialog");
  $("popbox").setAttribute("aria-label", text);
}
export const notify = text => dialog(text);
export const confirmBox = (text, ok) => dialog(text, ok, true);
export function picker(cls, label, open) {
  const b = el(
    "button",
    { type: "button", class: "pick " + cls },
    el("span", {}, label),
    el("i", {})
  );
  b.onclick = () => open(b);
  return b;
}
export function select(value, options, on?) {
  const find = v => options.find(o => String(o[0]) === String(v)) || options[0] || ["", ""];
  const b = picker("list", find(value)[1], () => {
    popup(
      el(
        "div",
        { class: "options" },
        ...options.map(([v, t]) =>
          el(
            "button",
            {
              type: "button",
              class: String(v) === b.value ? "on" : "",
              onclick: () => {
                closePop();
                b.value = String(v);
                b.firstChild.textContent = t;
                on && on(b.value);
              },
            },
            t
          )
        )
      )
    );
    const on_ = $("popbox").querySelector(".on");
    if (on_) on_.scrollIntoView({ block: "center" });
  });
  b.value = String(find(value)[0]);
  return b;
}
export function dateField(value, on?) {
  const show = v =>
    v ? v.slice(8) + "." + v.slice(5, 7) + "." + v.slice(0, 4) : T("Выберите дату");
  const b = picker("date", show(value), () => {
    let [y, m] = (b.value || today).split("-").map(Number);
    const set = v => {
      closePop();
      b.value = v;
      b.firstChild.textContent = show(v);
      on && on(v);
    };
    const paint = () => {
      const first = (new Date(y, m - 1, 1).getDay() + 6) % 7,
        days = new Date(y, m, 0).getDate(),
        cells = [];
      for (let i = 0; i < 7; i++)
        cells.push(
          el("small", {}, new Date(2024, 0, 1 + i).toLocaleDateString(LANG, { weekday: "short" }))
        );
      for (let i = 0; i < first; i++) cells.push(el("span", {}));
      for (let d = 1; d <= days; d++) {
        const v = y + "-" + pad(m) + "-" + pad(d);
        cells.push(
          el(
            "button",
            {
              type: "button",
              class: (v === b.value ? "on" : "") + (v === today ? " now" : ""),
              onclick: () => set(v),
            },
            String(d)
          )
        );
      }
      const move = n => {
        const x = new Date(y, m - 1 + n, 1);
        y = x.getFullYear();
        m = x.getMonth() + 1;
        paint();
      };
      const nav = (t, n) =>
        el("button", { type: "button", class: "move", onclick: () => move(n) }, t);
      popup(
        el(
          "div",
          { class: "row" },
          nav("«", -12),
          nav("‹", -1),
          el("b", { class: "grow", style: "text-align:center" }, MONTHS[m - 1] + " " + y),
          nav("›", 1),
          nav("»", 12)
        ),
        el("div", { class: "days" }, ...cells),
        el(
          "div",
          { class: "two" },
          el("button", { type: "button", class: "sec", onclick: () => set("") }, T("Очистить")),
          el("button", { type: "button", class: "main", onclick: () => set(today) }, T("Сегодня"))
        )
      );
    };
    paint();
  });
  b.value = value || "";
  return b;
}
export function switchRow(title, hint, on, set) {
  const s = el("button", {
    type: "button",
    class: "switch" + (on ? " on" : ""),
    ariaLabel: title,
    onclick: () => {
      on = !on;
      s.classList.toggle("on", on);
      set(on);
    },
  });
  return el(
    "div",
    { class: "row item" },
    el("div", { class: "grow" }, title, el("small", {}, hint)),
    s
  );
}
export const row = (ic, name, hint, on) =>
  el(
    "div",
    { class: "row item tap", onclick: on },
    el("div", { class: "ico" }, ic),
    el("div", { class: "grow" }, name, hint ? el("small", {}, hint) : null),
    el("small", {}, "›")
  );
export const section = t => el("div", { class: "section" }, t);
export const open_ = k => () => {
  S.edited = k;
  late.draw();
};
/* a field with a small cross that empties it */
export function clearable(field, onClear) {
  const x = el(
    "button",
    {
      type: "button",
      class: "clear",
      ariaLabel: T("Очистить"),
      onclick: () => {
        field.value = "";
        onClear();
        paint();
      },
    },
    "✕"
  );
  const paint = () => (x.hidden = !field.value);
  /* the tap must not move the focus, or the keyboard would jump */
  x.onmousedown = e => e.preventDefault();
  field.addEventListener("input", paint);
  paint();
  return el("div", { class: "clearable" }, field, x);
}
/* new content slides in from the side it was swiped towards: dir 1 from the right, -1 from the left */
export function slideIn(node, dir) {
  if (node && node.animate && dir)
    node.animate(
      [
        { transform: "translateX(" + dir * 48 + "px)", opacity: 0 },
        { transform: "translateX(0)", opacity: 1 },
      ],
      { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" }
    );
}
/* Filmstrip swipe: the content follows the finger and the neighbouring page slides in beside it.
   host sits alone in its wrapper (.peek-wrap); o.make(dir) builds the neighbour (dir 1 = next, -1 = previous),
   o.commit(dir) switches for real, o.skip(event) says where a swipe must not start. */
export function peek(host, o) {
  let s = null,
    nb = null,
    dir = 0,
    lock = null,
    W = 0;
  const wrap = host.parentNode,
    drop = () => {
      nb && nb.remove();
      nb = null;
      dir = 0;
    };
  host.style.touchAction = "pan-y pinch-zoom";
  host.addEventListener(
    "touchstart",
    e => {
      drop();
      lock = null;
      s =
        (o.skip && o.skip(e)) || e.touches.length > 1 || zoomed()
          ? null
          : [e.touches[0].clientX, e.touches[0].clientY];
    },
    { passive: true }
  );
  host.addEventListener(
    "touchmove",
    e => {
      if (!s) return;
      /* a second finger: the page is being enlarged, not turned */
      if (e.touches.length > 1) {
        s = null;
        host.style.transition = host.style.transform = "";
        return void drop();
      }
      const dx = e.touches[0].clientX - s[0],
        dy = e.touches[0].clientY - s[1];
      if (lock === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        lock = Math.abs(dx) > Math.abs(dy) * 1.2;
      }
      if (!lock) return;
      const d = dx < 0 ? 1 : -1;
      if (d !== dir) {
        drop();
        dir = d;
        nb = o.make(d);
        if (nb) {
          nb.classList.add("peek-nb");
          wrap.append(nb);
          o.fit && o.fit(nb);
        }
      }
      W = wrap.offsetWidth;
      host.style.transition = "none";
      host.style.transform = "translateX(" + dx + "px)";
      if (nb) {
        nb.style.transition = "none";
        nb.style.transform = "translateX(" + (dx + d * W) + "px)";
      }
    },
    { passive: true }
  );
  const end = e => {
    if (!s) return;
    const dx = (e.changedTouches ? e.changedTouches[0].clientX : s[0]) - s[0],
      go = lock && nb && Math.abs(dx) > Math.min(90, W * 0.25);
    s = null;
    if (!lock) {
      return;
    }
    const t = "transform .26s cubic-bezier(.2,.8,.2,1)";
    host.style.transition = t;
    if (nb) nb.style.transition = t;
    if (go) {
      host.style.transform = "translateX(" + -dir * W + "px)";
      nb.style.transform = "translateX(0)";
      const d = dir;
      setTimeout(() => {
        o.commit(d);
      }, 240);
    } else {
      host.style.transform = "";
      if (nb) nb.style.transform = "translateX(" + dir * W + "px)";
      setTimeout(() => {
        drop();
        host.style.transition = host.style.transform = "";
      }, 270);
    }
  };
  host.addEventListener("touchend", end);
  host.addEventListener("touchcancel", end);
}

export function setSelect(value: typeof select) {
  // @ts-expect-error -- the computer page replaces this function
  select = value;
}

export function setSheet(value: typeof sheet) {
  // @ts-expect-error -- the computer page replaces this function
  sheet = value;
}
