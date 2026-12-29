import { T } from "../i18n";
import { db } from "../core/model";
import { sym } from "../core/currency";
import { save } from "../data/storage";
import { el, toast } from "./dom";

/*
 * Exchange rates typed by hand. A rate is said the way people say it: the foreign currency in rubles
 * (100 of it when one is worth kopecks), between two foreign ones the dearer in the cheaper.
 */

export interface Quote {
  unit: string;
  other: string;
  nominal: number;
  /** the app's rate of one unit */
  per: number;
}
const worth = (c: string): number => db.rates[c] || 1;
export function quote(from: string, to: string): Quote {
  const foreign = from === "BYN" ? to : to === "BYN" ? from : "",
    unit = foreign || (worth(from) >= worth(to) ? from : to),
    other = unit === from ? to : from,
    per = worth(unit) / worth(other);
  return { unit, other, per, nominal: per < 0.1 ? 100 : 1 };
}
const tidyRate = (v: number) => Number(v.toPrecision(6));
export const appRate = (from: string, to: string): number => {
  const q = quote(from, to);
  return tidyRate(q.per * q.nominal);
};
/** A sum in the other currency by a typed rate, or by the app's exact one. */
export function atRate(k: number, from: string, to: string, rate?: number): number {
  if (from === to) return k;
  const q = quote(from, to),
    per = rate ? rate / q.nominal : q.per;
  return Math.round(from === q.unit ? k * per : k / per);
}
/** The rate two sums stand for. */
export function rateOf(a: number, b: number, from: string, to: string): number {
  const q = quote(from, to);
  return tidyRate((from === q.unit ? b / a : a / b) * q.nominal);
}
export const typedRate = (s: string): number => {
  const v = String(s).replace(/\s/g, "").replace(",", ".");
  return /^\d{1,9}(\.\d{1,8})?$/.test(v) && +v > 0 ? +v : 0;
};
const asTyped = (v: number) => String(v).replace(".", ",");
const cents = (s: string): number => {
  const v = String(s).replace(/\s/g, "").replace(",", ".");
  return /^\d{1,10}(\.\d{1,2})?$/.test(v) ? Math.round(+v * 100) : 0;
};
export const sumText = (k: number) => (k ? asTyped(k / 100) : "");

/** Remembers a rate for the whole app; `by` is a bank's name, "" for a rate typed by hand. */
export function keepRate(cur: string, value: number, by = "") {
  db.rates[cur] = Math.round(value * 1e8) / 1e8;
  db.rateBy = { ...db.rateBy, [cur]: { by, at: Date.now() } };
  save();
}

export type RateLine = HTMLElement & { show(rate?: number): void };
/** "1 $ = [3,2] Br", with a way to make it the app's own rate. */
export function rateLine(
  from: string,
  to: string,
  rate: number | undefined,
  on: (r: number) => void
) {
  const q = quote(from, to),
    input = el("input", {
      inputMode: "decimal",
      autocomplete: "off",
      ariaLabel: T("Курс"),
    }),
    keep = el(
      "button",
      {
        type: "button",
        class: "link",
        onclick: () => {
          const r = typedRate(input.value);
          if (!r) return toast(T("Введите курс"));
          keepRate(q.unit, (r / q.nominal) * worth(q.other));
          keep.hidden = true;
          toast(T("Курс сохранён"));
        },
      },
      T("Сделать курсом приложения")
    );
  const same = () => {
    const r = typedRate(input.value);
    keep.hidden = !r || Math.abs(r - appRate(from, to)) < 1e-9 * r;
  };
  const box = el(
    "div",
    { class: "rate-line" },
    el(
      "label",
      { class: "row" },
      el("span", {}, q.nominal + " " + sym(q.unit) + " ="),
      input,
      el("span", {}, sym(q.other))
    ),
    keep
  ) as unknown as RateLine;
  box.show = r => {
    if (document.activeElement !== input) input.value = asTyped(r || appRate(from, to));
    same();
  };
  input.oninput = () => {
    same();
    const r = typedRate(input.value);
    if (r) on(r);
  };
  box.show(rate);
  return box;
}

export type LinkedSums = HTMLElement & {
  /** after an account or a currency has changed */
  refresh(): void;
  /** the second sum, undefined when both are in one currency */
  second(): number | undefined;
};
/**
 * The second sum of a transfer with the rate, shown only between two currencies. Typing the first sum
 * or the rate works out the second. Typing the second changes the rate, or with `fixRate` the first.
 */
export function linkedSums(o: {
  first: HTMLInputElement;
  second: HTMLInputElement;
  name: () => string;
  curs: () => [string, string];
  fixRate?: boolean;
  changed?: () => void;
}): LinkedSums {
  let pair: string | null = null,
    rate: number | undefined,
    /* the sum typed last stays when the rate changes */
    typedSecond = false,
    line: RateLine | null = null;
  const { first, second } = o,
    box = el("div", { class: "linked-sums" }) as unknown as LinkedSums;
  const fill = () => {
    const [a, b] = o.curs(),
      k = cents(first.value);
    second.value = sumText(k ? atRate(k, a, b, rate) : 0);
  };
  const back = () => {
    const [a, b] = o.curs(),
      k = cents(second.value);
    first.value = sumText(k ? atRate(k, b, a, rate) : 0);
  };
  box.refresh = () => {
    const [a, b] = o.curs(),
      now = a === b ? "" : a + b;
    if (now === pair) return;
    const start = pair === null;
    pair = now;
    rate = undefined;
    typedSecond = false;
    box.hidden = !now;
    if (!now) return void box.replaceChildren();
    const [x, y] = [cents(first.value), cents(second.value)];
    if (start && x && y) rate = rateOf(x, y, a, b);
    else fill();
    line = rateLine(a, b, rate, r => {
      rate = r;
      typedSecond ? back() : fill();
      o.changed?.();
    });
    box.replaceChildren(
      el("label", { class: "field" }, el("small", {}, o.name() + ", " + sym(b)), second),
      el("small", {}, T("Курс")),
      line
    );
  };
  box.second = () => (pair ? cents(second.value) : undefined);
  first.addEventListener("input", () => {
    typedSecond = false;
    if (pair) fill();
    o.changed?.();
  });
  second.addEventListener("input", () => {
    if (!pair) return;
    const [a, b] = o.curs(),
      [x, y] = [cents(first.value), cents(second.value)];
    if (o.fixRate) {
      typedSecond = true;
      back();
    } else if (x && y) {
      rate = rateOf(x, y, a, b);
      line?.show(rate);
    }
    o.changed?.();
  });
  box.refresh();
  return box;
}
