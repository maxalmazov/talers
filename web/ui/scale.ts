import { LOCALE, T } from "../i18n";
import { closeSheet, el, select, sheet } from "./dom";

/*
 * The scale of a chart's values: from zero (as charts start), close to the data, logarithmic, or
 * between the user's own bounds. Charts without a scale (circles, radar) are left alone.
 */
export interface ChartScale {
  mode: "zero" | "fit" | "log" | "own";
  /** bounds of "own", in the units of the chart; missing: by the data */
  min?: number;
  max?: number;
}
const ROUND = ["doughnut", "pie", "polarArea", "radar"];
export const hasScale = (type: string) => !ROUND.includes(type);
export const scaleModes = (): [string, string][] => [
  ["zero", T("От нуля")],
  ["fit", T("По данным")],
  ["log", T("Логарифмическая")],
  ["own", T("Свои границы")],
];
export const scaleName = (s?: ChartScale) =>
  scaleModes().find(([k]) => k === (s?.mode || "zero"))![1];

/** What is wrong with the bounds, as a translated text, or "". */
export function scaleProblem(s: ChartScale): string {
  if (s.mode !== "own") return "";
  if ([s.min, s.max].some(v => v !== undefined && !Number.isFinite(v)))
    return T("Введите числа, например 500");
  if (s.min === undefined && s.max === undefined) return T("Укажите хотя бы одну границу");
  if (s.min !== undefined && s.max !== undefined && s.min >= s.max)
    return T("Верхняя граница должна быть больше нижней");
  return "";
}
/** A typed bound: undefined when empty, NaN when it is not a number. */
export const readBound = (text: string): number | undefined => {
  const t = text
    .replace(/[\s\u00a0\u202f]/g, "")
    .replace(",", ".")
    .replace("−", "-");
  return t ? (/^-?\d+(\.\d+)?$/.test(t) ? +t : NaN) : undefined;
};

/** Sets the scale into a Chart.js config. */
export function applyScale<X extends { type: string; data: any; options?: any }>(
  config: X,
  s?: ChartScale
): X {
  if (!s || s.mode === "zero" || !hasScale(config.type) || scaleProblem(s)) return config;
  const o = (config.options ??= {}),
    axis = o.indexAxis === "y" ? "x" : "y",
    scale = ((o.scales ??= {})[axis] ??= {}),
    values = config.data.datasets.flatMap(d => d.data).filter(v => typeof v === "number");
  if (s.mode === "log") {
    /* a logarithm has no place for losses: such a chart stays as it was */
    if (values.some(v => v < 0) || !values.some(v => v > 0)) return config;
    delete scale.max;
    Object.assign(scale, {
      type: "logarithmic",
      beginAtZero: false,
      ticks: {
        ...scale.ticks,
        autoSkip: false,
        callback: v =>
          /^[125]/.test(Number(v).toExponential()) && /^\de/.test(Number(v).toExponential())
            ? Number(v).toLocaleString(LOCALE)
            : null,
      },
    });
  } else if (s.mode === "fit") {
    delete scale.max;
    Object.assign(scale, { beginAtZero: false, grace: "5%" });
  } else {
    delete scale.max;
    Object.assign(scale, {
      beginAtZero: false,
      ...(s.min !== undefined ? { min: s.min } : {}),
      ...(s.max !== undefined ? { max: s.max } : {}),
    });
  }
  return config;
}

/** Two fields for the user's own bounds. */
export function scaleBounds(s: ChartScale, on: () => void) {
  const field = (k: "min" | "max", name: string) => {
    const i = el("input", {
      inputMode: "text",
      placeholder: T("по данным"),
      value: s[k] === undefined || Number.isNaN(s[k]) ? "" : String(s[k]).replace(".", ","),
      ariaLabel: name,
    });
    i.oninput = () => {
      s[k] = readBound(i.value);
      if (s[k] === undefined) delete s[k];
      on();
    };
    return el("label", { class: "field" }, el("small", {}, name), i);
  };
  return el("div", { class: "two" }, field("min", T("Снизу")), field("max", T("Сверху")));
}

/** The window for choosing a scale. `on` gets the choice, undefined for the usual one. */
export function scaleSheet(now: ChartScale | undefined, on: (s?: ChartScale) => void) {
  const s: ChartScale = { mode: "zero", ...now },
    error = el("p", { class: "out", hidden: true, role: "alert" }),
    say = el("small", { class: "plan-note" }),
    bounds = el("div", {});
  const about = {
    zero: T("Столбцы и линии начинаются от нуля, их размеры можно сравнивать на глаз."),
    fit: T(
      "Шкала растянута по данным: видны небольшие изменения. Столбец вдвое выше уже не значит вдвое больше."
    ),
    log: T(
      "Каждое деление больше предыдущего в несколько раз: рядом с крупными суммами видны мелкие. Графики с отрицательными значениями остаются обычными."
    ),
    own: T("Всё, что выходит за границы, обрезается. Пустое поле — граница по данным."),
  };
  const paint = () => {
    say.textContent = about[s.mode];
    error.hidden = true;
    bounds.replaceChildren(
      ...(s.mode === "own" ? [scaleBounds(s, () => (error.hidden = true))] : [])
    );
  };
  paint();
  sheet(
    T("Шкала графика"),
    select(s.mode, scaleModes(), v => {
      s.mode = v;
      paint();
    }),
    bounds,
    say,
    error,
    el(
      "button",
      {
        type: "button",
        class: "main",
        onclick: () => {
          const why = scaleProblem(s);
          if (why) {
            error.textContent = why;
            error.hidden = false;
            return;
          }
          closeSheet();
          on(s.mode === "zero" ? undefined : s.mode === "own" ? { ...s } : { mode: s.mode });
        },
      },
      T("Готово")
    )
  );
}
/** The button over a chart that shows the scale and changes it. */
export const scaleButton = (now: ChartScale | undefined, on: (s?: ChartScale) => void) =>
  el(
    "div",
    { class: "scale-row" },
    el(
      "button",
      { type: "button", class: "link", onclick: () => scaleSheet(now, on) },
      T("Шкала: ") + scaleName(now).toLowerCase()
    )
  );
