/*
 * Reordering by press and hold, then drag. Works with a finger and with a mouse; the arrow buttons
 * next to the rows keep working. Buttons, switches and inputs inside a row keep their own taps.
 *
 * The rows of one list are given together; they need not stand next to each other (subcategories
 * can sit between two categories). While dragging, the row follows the pointer and the rows it
 * passes make room; on release onMove(from, to) gets the positions in the given list.
 */

/** A copy of the list with one item moved. */
export function moved<X>(list: X[], from: number, to: number): X[] {
  const l = [...list];
  const [x] = l.splice(from, 1);
  l.splice(to, 0, x);
  return l;
}

const HOLD = 280,
  SLOP = 8,
  EDGE = 70;

/** sortable() for rows made in place: gives them back, for spreading into a card. */
export function sortRows(rows: HTMLElement[], onMove: (from: number, to: number) => void) {
  sortable(rows, onMove);
  return rows;
}

export function sortable(rows: HTMLElement[], onMove: (from: number, to: number) => void) {
  if (rows.length < 2) return;
  rows.forEach((row, i) => {
    row.classList.add("sortable");
    row.addEventListener("contextmenu", e => e.preventDefault());
    row.addEventListener("touchstart", e => press(e, i, e.touches[0], true), { passive: true });
    row.addEventListener(
      "touchmove",
      e => {
        if (drag) e.preventDefault();
      },
      { passive: false }
    );
    row.addEventListener("mousedown", e => e.button === 0 && press(e, i, e, false));
  });

  let drag: null | {
      i: number;
      to: number;
      top: number[];
      mid: number[];
      step: number;
      y0: number;
      y: number;
      raf: number;
    } = null,
    timer = 0,
    start: [number, number] | null = null;

  function press(e: Event, i: number, p: { clientX: number; clientY: number }, touch: boolean) {
    if ((e.target as HTMLElement).closest("button,input,select,textarea,a,.switch")) return;
    cancel();
    start = [p.clientX, p.clientY];
    const move = (q: { clientX: number; clientY: number }) => {
        if (drag) return follow(q.clientY);
        if (start && Math.hypot(q.clientX - start[0], q.clientY - start[1]) > SLOP) cancel();
      },
      end = () => {
        detach();
        if (drag) drop();
        cancel();
      },
      onTouch = (ev: TouchEvent) => move(ev.touches[0]),
      onMouse = (ev: MouseEvent) => move(ev),
      detach = () => {
        window.removeEventListener(touch ? "touchmove" : "mousemove", onTouch as any);
        window.removeEventListener("mousemove", onMouse);
        window.removeEventListener(touch ? "touchend" : "mouseup", end);
        window.removeEventListener("touchcancel", end);
      };
    if (touch) {
      window.addEventListener("touchmove", onTouch, { passive: true });
      window.addEventListener("touchend", end);
      window.addEventListener("touchcancel", end);
    } else {
      window.addEventListener("mousemove", onMouse);
      window.addEventListener("mouseup", end);
    }
    timer = window.setTimeout(() => begin(i, start![1]), HOLD);
  }

  function cancel() {
    clearTimeout(timer);
    timer = 0;
    start = null;
  }

  function begin(i: number, y: number) {
    const boxes = rows.map(r => r.getBoundingClientRect()),
      sy = window.scrollY,
      r = rows[i],
      cs = getComputedStyle(r);
    drag = {
      i,
      to: i,
      top: boxes.map(b => b.top + sy),
      mid: boxes.map(b => b.top + sy + b.height / 2),
      step: boxes[i].height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom),
      y0: y + sy,
      y,
      raf: 0,
    };
    navigator.vibrate?.(15);
    r.classList.add("dragging");
    rows.forEach(x => x !== r && x.classList.add("shifting"));
    document.body.classList.add("sorting");
    const scroll = () => {
      if (!drag) return;
      const h = window.innerHeight,
        d = drag.y < EDGE ? -8 : drag.y > h - EDGE ? 8 : 0;
      if (d) {
        window.scrollBy(0, d);
        follow(drag.y);
      }
      drag.raf = requestAnimationFrame(scroll);
    };
    drag.raf = requestAnimationFrame(scroll);
  }

  function follow(y: number) {
    if (!drag) return;
    drag.y = y;
    const d = drag,
      dy = y + window.scrollY - d.y0,
      center = d.mid[d.i] + dy;
    rows[d.i].style.transform = `translateY(${dy}px)`;
    let to = 0;
    d.mid.forEach((m, j) => {
      if (j !== d.i && m < center) to++;
    });
    if (to === d.to) return;
    d.to = to;
    rows.forEach((x, j) => {
      if (j === d.i) return;
      const shift =
        d.i < to && j > d.i && j <= to ? -d.step : to < d.i && j >= to && j < d.i ? d.step : 0;
      x.style.transform = shift ? `translateY(${shift}px)` : "";
    });
    navigator.vibrate?.(5);
  }

  function drop() {
    const d = drag!;
    drag = null;
    cancelAnimationFrame(d.raf);
    rows.forEach(x => {
      x.style.transform = "";
      x.classList.remove("dragging", "shifting");
    });
    document.body.classList.remove("sorting");
    /* the release must not also tap the row */
    const swallow = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 400);
    if (d.to !== d.i) onMove(d.i, d.to);
  }
}
