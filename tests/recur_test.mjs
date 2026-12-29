/* Dates of recurring payments: node tests/recur_test.mjs */
import assert from "node:assert/strict";
import * as R from "../web/core/recurcalc.ts";

let checks = 0;
const eq = (a, b, what) => {
  assert.deepEqual(a, b, what);
  checks++;
};
const ok = (c, what) => {
  assert.ok(c, what);
  checks++;
};
const rule = o => ({ unit: "month", every: 1, start: "2027-01-31", ...o });

/* months: never 30 days */
eq(
  R.dates(rule(), "2027-01-01", "2027-06-30"),
  ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30"],
  "the 31st: last day of shorter months, back to the 31st"
);
eq(
  R.dates(rule({ start: "2028-01-31" }), "2028-02-01", "2028-02-29"),
  ["2028-02-29"],
  "leap February"
);
eq(
  R.dates(rule({ start: "2027-01-05" }), "2027-01-01", "2027-03-31"),
  ["2027-01-05", "2027-02-05", "2027-03-05"],
  "the 5th"
);
eq(
  R.dates(rule({ start: "2027-01-10", day: { kind: "last" } }), "2027-01-01", "2027-04-30"),
  ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"],
  "last day"
);
eq(
  R.dates(rule({ start: "2027-01-10", day: { kind: "day", day: 30 } }), "2027-01-01", "2027-03-31"),
  ["2027-01-30", "2027-02-28", "2027-03-30"],
  "a fixed day"
);
eq(
  R.dates(
    rule({ start: "2027-01-01", day: { kind: "weekday", nth: 1, weekday: 0 } }),
    "2027-01-01",
    "2027-04-30"
  ),
  ["2027-01-04", "2027-02-01", "2027-03-01", "2027-04-05"],
  "first Monday"
);
eq(
  R.dates(
    rule({ start: "2027-01-01", day: { kind: "weekday", nth: -1, weekday: 4 } }),
    "2027-01-01",
    "2027-03-31"
  ),
  ["2027-01-29", "2027-02-26", "2027-03-26"],
  "last Friday"
);
eq(
  R.dates(
    rule({ start: "2027-01-01", day: { kind: "weekday", nth: 4, weekday: 6 } }),
    "2027-02-01",
    "2027-02-28"
  ),
  ["2027-02-28"],
  "fourth Sunday"
);
eq(
  R.dates(
    rule({ start: "2027-01-20", day: { kind: "weekday", nth: 1, weekday: 0 } }),
    "2027-01-01",
    "2027-02-28"
  ),
  ["2027-02-01"],
  "a weekday before the start is not taken"
);
eq(
  R.dates(rule({ every: 2, start: "2027-01-15" }), "2027-01-01", "2027-07-31"),
  ["2027-01-15", "2027-03-15", "2027-05-15", "2027-07-15"],
  "every two months"
);
eq(
  R.dates(rule({ every: 3, start: "2026-11-30" }), "2027-01-01", "2027-12-31"),
  ["2027-02-28", "2027-05-30", "2027-08-30", "2027-11-30"],
  "quarterly from the 30th"
);
eq(
  R.dates(rule({ every: 6, start: "2027-03-31" }), "2027-01-01", "2028-12-31"),
  ["2027-03-31", "2027-09-30", "2028-03-31", "2028-09-30"],
  "every six months"
);

/* years */
eq(
  R.dates({ unit: "year", every: 1, start: "2027-01-15" }, "2027-01-01", "2029-12-31"),
  ["2027-01-15", "2028-01-15", "2029-01-15"],
  "every year on 15 January"
);
eq(
  R.dates({ unit: "year", every: 1, start: "2028-02-29" }, "2028-01-01", "2032-12-31"),
  ["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"],
  "29 February"
);

/* days and weeks */
eq(
  R.dates({ unit: "day", every: 1, start: "2027-03-26" }, "2027-03-26", "2027-03-30"),
  ["2027-03-26", "2027-03-27", "2027-03-28", "2027-03-29", "2027-03-30"],
  "daily across a DST change"
);
eq(
  R.dates({ unit: "day", every: 10, start: "2027-01-01" }, "2027-01-01", "2027-02-15"),
  ["2027-01-01", "2027-01-11", "2027-01-21", "2027-01-31", "2027-02-10"],
  "every 10 days"
);
eq(
  R.dates({ unit: "week", every: 2, start: "2027-01-06", weekday: 0 }, "2027-01-01", "2027-02-15"),
  ["2027-01-11", "2027-01-25", "2027-02-08"],
  "every two weeks on Monday"
);
eq(
  R.dates({ unit: "week", every: 1, start: "2027-01-06" }, "2027-01-01", "2027-01-31"),
  ["2027-01-06", "2027-01-13", "2027-01-20", "2027-01-27"],
  "weekly on the start's weekday"
);
eq(R.weekday("2027-01-04"), 0, "4 January 2027 is a Monday");

/* boundaries */
eq(
  R.dates(rule({ start: "2027-01-05", end: "2027-03-05" }), "2027-01-01", "2027-12-31").length,
  3,
  "end date inclusive"
);
eq(
  R.dates(rule({ start: "2027-01-05", count: 4 }), "2027-03-01", "2027-12-31"),
  ["2027-03-05", "2027-04-05"],
  "count, counted from the start"
);
eq(R.nextDate(rule({ start: "2027-01-05" }), "2027-02-06"), "2027-03-05", "next date");
eq(R.nextDate(rule({ start: "2027-01-05", end: "2027-02-05" }), "2027-02-06"), null, "ended");

/* idempotent: any split of a period gives the same dates as the whole */
const rules = [
  rule(),
  rule({ start: "2026-05-31", every: 2 }),
  rule({ start: "2026-01-01", day: { kind: "weekday", nth: -1, weekday: 2 } }),
  { unit: "week", every: 3, start: "2026-02-03", weekday: 5 },
  { unit: "day", every: 7, start: "2025-12-30", count: 40 },
  { unit: "year", every: 2, start: "2024-02-29" },
];
for (const r of rules) {
  const whole = R.dates(r, "2026-01-01", "2030-12-31");
  const parts = [];
  for (let y = 2026; y <= 2030; y++) parts.push(...R.dates(r, y + "-01-01", y + "-12-31"));
  eq(parts, whole, "split equals whole: " + JSON.stringify(r));
  eq(R.dates(r, "2026-01-01", "2030-12-31"), whole, "asking again gives the same");
  ok(
    whole.every((d, i) => i === 0 || d > whole[i - 1]) && whole.every(R.isDate),
    "ordered, real dates"
  );
}
/* a daily rule asked far ahead: skipping ahead gives the dates walking would */
const far = { unit: "day", every: 3, start: "2000-01-01" };
eq(
  R.dates(far, "2026-12-01", "2026-12-10"),
  R.dates({ ...far, count: 100000 }, "2026-12-01", "2026-12-10"),
  "skip ahead"
);

/* invalid rules give nothing and say why */
eq(R.checkRepeat(rule({ every: 0 })), ["every"], "every 0");
eq(R.checkRepeat(rule({ start: "2027-02-30" })), ["start"], "no such date");
eq(R.checkRepeat(rule({ end: "2026-01-01" })), ["end"], "end before start");
eq(R.checkRepeat(rule({ day: { kind: "weekday", nth: 5, weekday: 0 } })), ["day"], "fifth weekday");
eq(R.dates(rule({ every: 0 }), "2027-01-01", "2027-12-31"), [], "invalid: no dates");

console.log(checks + " checks");
console.log("recurring dates: ok");
