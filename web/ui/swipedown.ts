import { $ } from "../core/util";
import { closePop, dismissSheet } from "./dom";

/*
 * Every window that slides up (sheets) and every dialog follows a swipe down and goes away when
 * pulled far enough; a short pull springs back. A pull only starts when what is under the finger
 * is scrolled to its top, so scrolling a long form still works.
 */
function swipeDown(box: HTMLElement, shade: HTMLElement, close: () => void, open: () => boolean) {
  let s: [number, number] | null = null,
    drag = false;
  const reset = () => {
    box.style.transition = box.style.transform = shade.style.background = "";
  };
  /* how far the things under the finger are scrolled down */
  const scrolled = (t: Element | null) => {
    let y = 0;
    for (let e = t; e && e !== box.parentElement; e = e.parentElement) y += e.scrollTop;
    return y;
  };
  box.addEventListener(
    "touchstart",
    e => {
      drag = false;
      const t = e.target as HTMLElement;
      s =
        open() &&
        e.touches.length === 1 &&
        !t.closest("input[type=range],canvas,.sortable.dragging") &&
        scrolled(t) <= 0
          ? [e.touches[0].clientX, e.touches[0].clientY]
          : null;
    },
    { passive: true }
  );
  box.addEventListener(
    "touchmove",
    e => {
      if (!s) return;
      const dx = e.touches[0].clientX - s[0],
        dy = e.touches[0].clientY - s[1];
      if (!drag) {
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) return void (s = null);
        if (dy < -6) return void (s = null);
        if (dy > 14 && dy > Math.abs(dx) * 1.5) drag = true;
      }
      if (!drag) return;
      if (e.cancelable) e.preventDefault();
      box.style.transition = "none";
      box.style.transform = "translateY(" + Math.max(0, dy) + "px)";
      shade.style.background = "rgba(15,16,30," + Math.max(0.05, 0.4 - dy / 900) + ")";
    },
    { passive: false }
  );
  box.addEventListener("touchend", e => {
    if (!s) return;
    const dy = e.changedTouches[0].clientY - s[1];
    s = null;
    if (!drag) return;
    drag = false;
    if (dy > Math.min(110, box.offsetHeight / 4)) {
      box.style.transition = "transform .22s ease-in";
      box.style.transform = "translateY(110vh)";
      shade.style.transition = "background .22s";
      shade.style.background = "rgba(15,16,30,0)";
      setTimeout(() => {
        close();
        reset();
        shade.style.transition = "";
      }, 220);
    } else {
      box.style.transition = "transform .3s cubic-bezier(.2,.8,.2,1)";
      box.style.transform = "";
      shade.style.background = "";
      setTimeout(reset, 320);
    }
  });
  box.addEventListener("touchcancel", () => {
    if (drag) reset();
    drag = false;
    s = null;
  });
}

swipeDown(
  $("sheet"),
  $("shade"),
  () => dismissSheet(),
  () => !$("shade").hidden
);
swipeDown(
  $("popbox"),
  $("pop"),
  () => closePop(),
  () => !$("pop").hidden
);
