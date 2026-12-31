import { late } from "../late";
import { T } from "../i18n";

/* a deep copy of plain data */
export const structuredCopy = x => JSON.parse(JSON.stringify(x));
export const INC = 0,
  EXP = 1,
  TRF = 2,
  ADJ = 3;
export const $ = id => document.getElementById(id);
/** The Java side (types/bridge.d.ts); undefined in a plain browser. */
export const native: Store | undefined = window.Store;
/** Waiting for the PIN: until then Java refuses to read, change or send out the data. */
export const isLocked = (): boolean =>
  !!native?.lockStatus && !!JSON.parse(native.lockStatus() || "{}").locked;
const queue: (() => void)[] = [];
/** Runs now, or after the PIN when the app is locked. */
export function whenUnlocked(f: () => void) {
  if (isLocked()) queue.push(f);
  else f();
}
export const runWaiting = () => queue.splice(0).forEach(f => f());
/** The message of anything thrown. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/*
 * The one reading of a typed number, for every field of the phone and the computer: digits, spaces
 * between them, a comma or a dot. No sign and no exponent ("1e9"), and no digits past `places`:
 * what is not a number is refused, never rounded or guessed. NaN when it is not one.
 */
export function readNumber(s: unknown, places = 10): number {
  const v = String(s).replace(/\s/g, "").replace(",", "."),
    form = places ? new RegExp("^\\d{1,12}(\\.\\d{1," + places + "})?$") : /^\d{1,12}$/;
  return form.test(v) ? Number(v) : NaN;
}
/** A typed sum of money in minor units: two places at most. NaN when it is not one. */
export function readAmount(s: unknown): number {
  const v = readNumber(s, 2);
  return v < 1e10 ? Math.round(v * 100) : NaN;
}
export const cents = v => Math.round(parseFloat(v || 0) * 100);
export const uid = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const pad = n => String(n).padStart(2, "0");
export const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const parseD = s => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const ru = s => s.split("-").reverse().join(".");
export const MONTHS = [
  T("Январь"),
  T("Февраль"),
  T("Март"),
  T("Апрель"),
  T("Май"),
  T("Июнь"),
  T("Июль"),
  T("Август"),
  T("Сентябрь"),
  T("Октябрь"),
  T("Ноябрь"),
  T("Декабрь"),
];
export const MS = MONTHS.map(m => m.slice(0, 3)),
  WD = [T("Пн"), T("Вт"), T("Ср"), T("Чт"), T("Пт"), T("Сб"), T("Вс")];
export const COLORS = [
  "#14665a",
  "#d9663f",
  "#3b78b5",
  "#e0a526",
  "#8a5bb0",
  "#4a9e5c",
  "#c94f7c",
  "#2aa6a1",
  "#8c6d46",
  "#6b7a8f",
  "#b5423b",
  "#97a83a",
  "#5a5fc0",
  "#e8875a",
  "#7aa7d9",
  "#a0a0a0",
];
/** The color of the i-th part of a chart: the palette, then its lighter and darker shades, so that
 *  any number of categories stay apart. */
export function colorAt(i: number): string {
  const c = COLORS[i % 16],
    round = Math.floor(i / 16);
  if (!round || !/^#[0-9a-f]{6}$/i.test(c)) return c;
  const to = round % 2 ? 255 : 0,
    k = Math.min(0.7, 0.3 + 0.12 * (round - 1));
  return (
    "#" +
    [1, 3, 5]
      .map(p => Math.round(parseInt(c.slice(p, p + 2), 16) * (1 - k) + to * k))
      .map(v => v.toString(16).padStart(2, "0"))
      .join("")
  );
}
/** Everything put together as "other": never the color of a category. */
export const REST_COLOR = "#9aa0ab";
/* 12 or 24 hour clock, as chosen in settings */
export const hourLabel = h =>
  late.db.clock === "12" ? (h % 12 || 12) + (h < 12 ? " AM" : " PM") : h + ":00";
export const clockText = d =>
  late.db.clock === "12"
    ? (d.getHours() % 12 || 12) + ":" + pad(d.getMinutes()) + (d.getHours() < 12 ? " AM" : " PM")
    : pad(d.getHours()) + ":" + pad(d.getMinutes());

/**
 * True for the rest of an action whose changes could not be saved: its window stays open and nothing
 * says it was done (ui/dom.ts).
 */
export let refused = false;
export function refuse() {
  refused = true;
  /* until the code now running is done; a timer could be late for the next action */
  queueMicrotask(() => (refused = false));
}

/** The page is enlarged with the fingers: moving it around is not a swipe to another page. */
export const zoomed = () => (window.visualViewport?.scale || 1) > 1.01;
