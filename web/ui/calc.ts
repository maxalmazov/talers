import { DICT, T } from "../i18n";
import { closeSheet, el, sheet, toast } from "./dom";

/* The amount keypad: a calculator whose result goes into the field. Own parser, no eval. */
export const CALC_OPS = "+−×÷";
/* "2+3×4" -> 14; a trailing operator is ignored */
export function calcValue(expr) {
  const parts = expr.replace(/[+−×÷.]+$/, "").match(/\d+(\.\d*)?|[+−×÷]/g);
  if (!parts) return 0;
  const sum = [];
  let op = "+";
  for (const p of parts) {
    if (CALC_OPS.includes(p)) {
      op = p;
      continue;
    }
    const n = Number(p);
    if (op === "×") sum.push(sum.pop() * n);
    else if (op === "÷") sum.push(sum.pop() / n);
    else sum.push(op === "−" ? -n : n);
  }
  return sum.reduce((a, b) => a + b, 0);
}
export function calcPress(expr, key) {
  const last = expr.split(/[+−×÷]/).pop();
  if (key === "AC") return "";
  if (key === "⌫") return expr.slice(0, -1);
  if (CALC_OPS.includes(key)) return expr ? expr.replace(/[+−×÷.]+$/, "") + key : "";
  if (key === ",") return last.includes(".") ? expr : expr + (last ? "." : "0.");
  if (expr.length >= 40 || (last.replace(/\..*/, "").length >= 10 && !last.includes(".")))
    return expr;
  if (/\.\d\d$/.test(last)) return expr;
  if (key === "00") return !last || last === "0" ? expr : calcPress(calcPress(expr, "0"), "0");
  return last === "0" ? expr.slice(0, -1) + key : expr + key;
}
/* a short buzz under the finger */
export const buzz = () => {
  try {
    navigator.vibrate && navigator.vibrate(25);
  } catch {
    // ignore: best effort
  }
};
export function calcSheet(title, start, decimals, done) {
  let expr = String(start || "")
    .replace(/\s/g, "")
    .replace(",", ".");
  if (!/^\d+(\.\d*)?$/.test(expr)) expr = "";
  const show = el("div", { class: "calc-expr" }),
    result = el("div", { class: "calc-result" });
  const round = v => {
    const f = 10 ** decimals;
    return Math.round((v + Math.sign(v) * 1e-9) * f) / f;
  };
  const paint = () => {
    show.textContent = expr.replace(/\./g, ",") || "0";
    const v = calcValue(expr);
    result.textContent = /\d[+−×÷]/.test(expr)
      ? "= " + (isFinite(v) ? String(round(v)).replace(".", ",") : "—")
      : "";
  };
  const finish = () => {
    const v = round(calcValue(expr));
    if (!isFinite(v) || v < 0) return toast(T("Сумма должна быть положительным числом"));
    closeSheet();
    done(v ? String(v).replace(".", ",") : "");
  };
  const press = key => {
    if (key === "=") {
      const v = round(calcValue(expr));
      expr = isFinite(v) && v > 0 ? String(v) : "";
    } else expr = calcPress(expr, key);
    paint();
  };
  const keys = [
    "AC",
    "÷",
    "×",
    "⌫",
    "7",
    "8",
    "9",
    "−",
    "4",
    "5",
    "6",
    "+",
    "1",
    "2",
    "3",
    "=",
    "00",
    "0",
    ",",
  ];
  sheet(
    title,
    show,
    result,
    el(
      "div",
      { class: "calc" },
      ...keys.map(k =>
        el(
          "button",
          {
            type: "button",
            class: /^[\d,]/.test(k) ? "" : "op",
            onclick: () => {
              buzz();
              press(k);
            },
          },
          k
        )
      ),
      el(
        "button",
        {
          type: "button",
          class: "done",
          onclick: () => {
            buzz();
            finish();
          },
        },
        T("Готово")
      )
    )
  );
  paint();
}
Object.assign(DICT, {
  Зачислено: ["Received", "Залічана"],
  "Сумма должна быть положительным числом": [
    "The amount must be a positive number",
    "Сума павінна быць дадатным лікам",
  ],
});
