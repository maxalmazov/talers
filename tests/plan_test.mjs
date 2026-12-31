/*
 * The calculation modules of savings goals and the loan planner: node tests/plan_test.mjs
 * Reference values were worked out independently with Python's decimal module (50 digits,
 * half-up rounding per installment); the invariants are checked on many random loans.
 */
import assert from "node:assert/strict";
import * as L from "../web/core/loancalc.ts";
import * as G from "../web/core/goalcalc.ts";

let checks = 0;
const ok = (cond, what) => {
  assert.ok(cond, what);
  checks++;
};
const eq = (a, b, what) => {
  assert.deepEqual(a, b, what);
  checks++;
};
const throws = (f, what) => {
  assert.throws(f, L.LoanError, what);
  checks++;
};
const terms = o => ({
  principal: 10000000,
  rateBp: 1200,
  payments: 12,
  kind: "annuity",
  first: "2027-01-15",
  ...o,
});

/* ---------- loans: reference examples ---------- */
eq(L.annuityPayment(10000000, 1200, 12), 888488, "100 000 at 12 % for 12 months: 8 884,88");
eq(L.annuityPayment(100000000, 700, 360), 665302, "1 000 000 at 7 % for 30 years: 6 653,02");
eq(L.annuityPayment(25000000, 1890, 60), 647139, "250 000 at 18,9 % for 60 months");
let s = L.schedule(terms());
eq(
  [s.interest, s.rows.length, s.rows.at(-1).interest + s.rows.at(-1).principal],
  [661853, 12, 888485],
  "12 % annuity: interest, last payment"
);
s = L.schedule(terms({ principal: 100000000, rateBp: 700, payments: 360 }));
eq(
  [s.interest, s.rows.at(-1).principal, s.rows.at(-1).interest],
  [139509314, 662034, 3862],
  "30-year annuity"
);
s = L.schedule(terms({ principal: 25000000, rateBp: 1890, payments: 60 }));
eq([s.interest, s.rows.at(-1).payment], [13828332, 647131], "18,9 % annuity");
s = L.schedule(terms({ principal: 12000000, kind: "diff" }));
eq(
  [s.interest, s.rows[0].payment, s.rows.at(-1).payment],
  [780000, 1120000, 1010000],
  "differentiated: P·r·(n+1)/2 interest"
);
ok(
  s.rows.every((r, i) => i === 0 || r.payment < s.rows[i - 1].payment),
  "differentiated payments go down"
);
s = L.schedule(terms({ principal: 5000000, rateBp: 0, payments: 7 }));
eq(
  [s.interest, s.rows[0].payment, s.rows.at(-1).payment, s.rows.length],
  [0, 714286, 714284, 7],
  "no interest"
);

/* dates: the payment day, short months take their last day */
s = L.schedule(terms({ first: "2027-01-31", day: 31, payments: 4 }));
eq(
  s.rows.map(r => r.date),
  ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"],
  "payment dates"
);
eq(L.paymentDate("2028-01-31", 1, 31), "2028-02-29", "leap year");

/* fees */
s = L.schedule(terms({ fee: 500, initialFee: 10000 }));
eq(
  [s.fees, s.total, s.rows[0].total],
  [12 * 500 + 10000, 10000000 + 661853 + 16000, 888488 + 500],
  "fees"
);

/* ---------- floating rate (references from Python's decimal) ---------- */
const up = [{ from: "2027-06-15", rateBp: 1800 }];
s = L.schedule(terms({ rateChanges: up }));
eq(
  [s.interest, s.rows[5].payment, s.rows[6].payment, s.rows.at(-1).payment],
  [753823, 888488, 903816, 903815],
  "12 % to 18 %: payment worked out again"
);
eq(
  [s.rows[5].rateBp, s.rows[6].rateBp],
  [1200, 1800],
  "the new rate from the first period that starts on its date"
);
s = L.schedule(terms({ kind: "diff", rateChanges: up }));
eq(
  [s.interest, s.rows[6].payment, s.rows.at(-1).payment],
  [737500, 908333, 845837],
  "differentiated keeps its principal part"
);
s = L.schedule(
  terms({
    rateChanges: [
      { from: "2027-03-15", rateBp: 900 },
      { from: "2027-09-15", rateBp: 1500 },
    ],
  })
);
eq([s.interest, s.rows[3].payment, s.rows[9].payment], [590627, 877672, 886377], "down then up");
s = L.schedule(terms({ rateChanges: [{ from: "2027-06-16", rateBp: 1800 }] }));
eq(s.rows[6].rateBp, 1200, "a change after a period started waits for the next one");
eq(
  L.schedule(terms({ rateChanges: [{ from: "2027-03-01", rateBp: 1200 }] })).interest,
  661853,
  "a change to the same rate changes nothing"
);
eq(
  L.schedule(terms({ rateChanges: [{ from: "2020-01-01", rateBp: 2400 }] })).rows[0].rateBp,
  2400,
  "a change before the start applies from the start"
);
throws(
  () => L.schedule(terms({ rateChanges: [{ from: "2027-06", rateBp: 1800 }] })),
  "bad change date"
);
throws(
  () => L.schedule(terms({ rateChanges: [{ from: "2027-06-15", rateBp: -5 }] })),
  "negative rate"
);
const stress = L.compare(terms(), [{ name: "base" }, { name: "+6 %", rateChanges: up }]);
eq(stress[1].interestSaved, 661853 - 753823, "a higher rate shows as negative saving");

/* ---------- early repayment ---------- */
const once = { once: [{ n: 3, amount: 1000000 }] };
const term = L.schedule(terms(), { ...once, strategy: "term" }),
  pay = L.schedule(terms(), { ...once, strategy: "payment" });
eq([term.rows.length, term.interest], [11, 570199], "one extra payment, shorter term (reference)");
eq(
  [pay.rows.length, pay.interest, pay.rows[3].payment],
  [12, 611191, 771747],
  "one extra payment, lower payment (reference)"
);
ok(
  term.rows.slice(3, -1).every(r => r.payment === 888488),
  "term strategy keeps the payment"
);
ok(pay.rows.at(-1).date === "2027-12-15", "payment strategy keeps the end date");
ok(term.interest < pay.interest && pay.interest < 661853, "shorter term saves the most interest");
const several = L.schedule(terms(), {
  once: [
    { n: 2, amount: 500000 },
    { n: 5, amount: 700000 },
    { n: 5, amount: 100000 },
  ],
});
eq(several.extra, 1300000, "several one-off payments, two on one date");
const changing = L.schedule(terms({ payments: 36 }), {
  regular: [
    { from: 1, amount: 10000 },
    { from: 6, amount: 30000 },
    { from: 12, amount: 0 },
  ],
});
eq(
  [
    changing.rows[0].extra,
    changing.rows[5].extra,
    changing.rows[10].extra,
    changing.rows[11].extra,
  ],
  [10000, 30000, 30000, 0],
  "a regular extra payment that starts, grows and stops"
);
const big = L.schedule(terms(), { once: [{ n: 2, amount: 99999999 }] });
eq(
  [big.rows.length, big.rows[1].end, big.principal],
  [2, 0, 10000000],
  "an extra payment larger than the debt closes the loan"
);

/* scenario comparison */
const cmp = L.compare(terms({ payments: 24 }), [
  { name: "base" },
  { name: "+100", extra: { regular: [{ from: 1, amount: 10000 }] } },
  { name: "+300", extra: { regular: [{ from: 1, amount: 30000 }] } },
]);
eq([cmp[0].saved, cmp[0].interestSaved], [0, 0], "the baseline against itself");
ok(
  cmp[1].interestSaved > 0 && cmp[2].interestSaved > cmp[1].interestSaved,
  "more extra, more interest saved"
);
ok(
  cmp.every(c => c.costDifference === -c.interestSaved),
  "cost difference is the interest saved (no fees)"
);

/* invalid input */
throws(() => L.schedule(terms({ principal: 0 })), "zero principal");
throws(() => L.schedule(terms({ principal: 12.5 })), "fractional minor units");
throws(() => L.schedule(terms({ rateBp: -1 })), "negative rate");
throws(() => L.schedule(terms({ payments: 0 })), "no payments");
throws(() => L.schedule(terms({ first: "15.01.2027" })), "bad date");
throws(() => L.schedule(terms({ kind: "balloon" })), "unknown kind");
throws(() => L.schedule(terms(), { once: [{ n: 1, amount: -5 }] }), "negative extra");
eq(L.divRound(-5, 2), -3, "rounding: half away from zero (negative)");
eq(L.divRound(5, 2), 3, "rounding: half away from zero");
eq(L.divRound(4, 3), 1, "rounding down below half");

/* invariants on random loans */
let seed = 42;
const rnd = n => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed % n;
};
for (let k = 0; k < 400; k++) {
  const t = terms({
    principal: 1000 + rnd(500000000),
    rateBp: rnd(4) === 0 ? 0 : rnd(5000),
    payments: 1 + rnd(240),
    kind: rnd(2) ? "annuity" : "diff",
    fee: rnd(3) ? 0 : rnd(5000),
    rateChanges: rnd(2)
      ? [{ from: L.paymentDate("2027-01-15", rnd(30), 15), rateBp: rnd(5000) }]
      : [],
  });
  const x = {
    strategy: rnd(2) ? "term" : "payment",
    regular: rnd(2) ? [{ from: 1 + rnd(12), amount: rnd(200000) }] : [],
    once: rnd(2) ? [{ n: 1 + rnd(24), amount: rnd(5000000) }] : [],
  };
  let plain, extra;
  try {
    plain = L.schedule(t);
    extra = L.schedule(t, x);
  } catch (e) {
    if (e instanceof L.LoanError && /cover interest/.test(e.message)) continue; // tiny payment on a huge rate
    throw e;
  }
  for (const sch of [plain, extra]) {
    for (const r of sch.rows) {
      ok(
        r.end >= 0 && r.principal >= 0 && r.principal + r.extra <= r.begin,
        "principal never negative, never more than owed"
      );
      ok(r.begin === r.principal + r.extra + r.end, "begin = principal + extra + end");
      ok(r.total === r.principal + r.interest + r.extra + r.fee, "installment total");
    }
    ok(sch.rows.at(-1).end === 0, "the last installment closes the loan");
    ok(sch.principal === t.principal, "all principal repaid");
    ok(
      sch.total === sch.principal + sch.interest + sch.fees,
      "total = principal + interest + fees"
    );
    ok(
      sch.rows.every((r, i) => i === 0 || r.begin === sch.rows[i - 1].end),
      "balances chain"
    );
  }
  ok(extra.interest <= plain.interest, "extra payments never add interest");
  if (t.rateChanges.length) {
    const higher = L.schedule({
      ...t,
      rateChanges: t.rateChanges.map(c => ({ ...c, rateBp: c.rateBp + 100 })),
    });
    ok(
      higher.interest >= plain.interest || t.rateChanges[0].from > plain.last,
      "a higher floating rate never costs less"
    );
  }
  ok(extra.rows.length <= plain.rows.length, "extra payments never lengthen the loan");
}

/* ---------- goals ---------- */
const goal = o => ({
  id: "g",
  name: "Trip",
  target: 100000,
  cur: "BYN",
  created: "2026-01-01",
  status: "active",
  moves: [],
  ...o,
});
const mv = (date, amount) => ({ id: date + amount, date, amount });
eq(G.monthsBetween("2027-01-31", "2027-02-28"), 1, "31 January to 28 February is one month");
eq(G.monthsBetween("2027-03-01", "2027-03-16"), 15 / 31, "a part of March");
eq(G.monthsBetween("2027-01-15", "2028-01-15"), 12, "a year");
eq(G.monthsBetween("2027-05-01", "2027-04-01"), 0, "the past");

let p = G.measure(goal({ date: "2027-01-01" }), 40000, "2026-07-01");
eq(
  [p.remaining, p.percent, p.daysLeft, p.perMonth, p.overdue],
  [60000, 40, 184, 10000, false],
  "six months to go"
);
eq(p.perWeek, Math.ceil(60000 / (184 / 7)), "per week");
p = G.measure(goal({ date: "2026-07-20" }), 40000, "2026-07-01");
eq([p.allByDate, p.perMonth], [true, 60000], "less than a month left: everything by the date");
p = G.measure(goal({ date: "2026-06-01" }), 40000, "2026-07-01");
eq(
  [p.overdue, p.perMonth, p.perWeek],
  [true, null, null],
  "overdue: no negative or misleading amounts"
);
p = G.measure(goal({ date: "2027-01-01" }), 150000, "2026-07-01");
eq([p.reached, p.remaining, p.percent, p.perMonth], [true, 0, 150, null], "exceeded target");
p = G.measure(goal({ status: "completed", date: "2026-06-01" }), 50000, "2026-07-01");
eq([p.perMonth, p.overdue], [null, false], "completed: nothing required, not overdue");
p = G.measure(goal({ status: "paused", date: "2027-01-01" }), 0, "2026-07-01");
eq(p.perMonth, null, "paused: nothing required");
p = G.measure(goal({ target: 0 }), 0, "2026-07-01");
eq([p.percent, p.reached], [0, false], "no target");
p = G.measure(goal(), -500, "2026-07-01");
ok(p.saved === 0 && p.percent === 0, "progress never negative");

/* saving rate and forecast */
eq(G.savingRate([], "2026-07-01"), null, "no history, no rate");
eq(G.savingRate([mv("2026-06-20", 5000)], "2026-07-01"), null, "too short a history");
eq(
  G.savingRate([mv("2026-02-01", 30000), mv("2026-04-01", 30000)], "2026-07-01"),
  60000 / 150,
  "rate since the first move"
);
eq(
  G.savingRate([mv("2025-12-01", 30000), mv("2026-04-01", 30000)], "2026-07-01"),
  30000 / 180,
  "rate over the last 180 days"
);
eq(
  G.savingRate([mv("2025-01-01", 900000), mv("2026-05-01", 18000)], "2026-07-01"),
  18000 / 180,
  "old savings do not count"
);
eq(
  G.savingRate([mv("2026-02-01", 30000), mv("2026-05-01", -40000)], "2026-07-01"),
  null,
  "net withdrawal: no forecast"
);
p = G.measure(
  goal({ date: "2026-12-31", moves: [mv("2026-02-01", 30000), mv("2026-04-01", 30000)] }),
  60000,
  "2026-07-01"
);
eq(
  [p.forecast, p.onTrack],
  [G.addDays("2026-07-01", 100), true],
  "forecast at the recent rate: 40 000 at 400 a day"
);
p = G.measure(
  goal({ date: "2026-08-01", moves: [mv("2026-02-01", 30000), mv("2026-04-01", 30000)] }),
  60000,
  "2026-07-01"
);
eq(p.onTrack, false, "behind");
p = G.measure(goal({ moves: [mv("2026-06-25", 30000)] }), 30000, "2026-07-01");
eq([p.forecast, p.onTrack], [null, null], "no forecast without history");

/* linked goals share one account without counting money twice */
const a = goal({ id: "a", acc: "card", moves: [mv("2026-01-01", 60000)] }),
  b = goal({ id: "b", acc: "card", moves: [mv("2026-01-01", 40000), mv("2026-02-01", -10000)] });
eq(G.covered([a, b], 200000), { a: 60000, b: 30000 }, "enough money: every allocation covered");
eq(
  G.covered([a, b], 45000),
  { a: 30000, b: 15000 },
  "money spent: shared out, never more than the balance"
);
eq(G.covered([a, b], -100), { a: 0, b: 0 }, "a negative balance covers nothing");
eq(G.freeToAllocate([a, b], 100000), 10000, "what is left to set aside");
eq(G.freeToAllocate([a, b], 50000), 0, "never below zero");
for (let k = 0; k < 300; k++) {
  const goals = [...Array(1 + rnd(5))].map((_, i) =>
      goal({ id: "x" + i, moves: [mv("2026-01-01", rnd(100000))] })
    ),
    bal = rnd(300000) - 50000,
    c = G.covered(goals, bal),
    total = Object.values(c).reduce((s, v) => s + v, 0);
  ok(total <= Math.max(0, bal), "allocations never exceed the balance");
  ok(
    Object.values(c).every(v => v >= 0),
    "never negative"
  );
  ok(
    goals.every(g => c[g.id] <= G.movesTotal(g)),
    "never more than allocated"
  );
}
eq(
  G.movesTotal({ moves: [mv("2026-01-01", 100), mv("2026-01-02", -300)] }),
  0,
  "moves never go below zero"
);

/* paid ahead: twice the principal now, interest only next, then the schedule as if nothing happened */
{
  const t = {
      principal: 1200000,
      rateBp: 1200,
      payments: 12,
      kind: "annuity",
      first: "2026-02-10",
      day: 10,
    },
    base = L.schedule(t).rows,
    x = L.schedule(t, { strategy: "ahead", once: [{ n: 3, amount: base[3].principal }] });
  eq(x.rows.length, 12, "ahead: the term stays");
  eq(x.rows[2].end, base[3].end, "ahead: the balance of the next payment already");
  eq(x.rows[3].principal, 0, "ahead: interest only");
  eq(
    x.rows[3].interest,
    L.monthInterest(base[3].end, 1200),
    "ahead: interest on what is really owed"
  );
  eq(
    x.rows.slice(4).map(r => r.payment),
    base.slice(4).map(r => r.payment),
    "ahead: later payments as before"
  );
  eq(
    base.reduce((s, r) => s + r.interest, 0) - x.interest,
    base[3].interest - x.rows[3].interest,
    "ahead: a month's interest is saved"
  );
  /* one and a half: half of the next principal is left */
  const h = L.schedule(t, {
    strategy: "ahead",
    once: [{ n: 1, amount: Math.round(base[1].principal / 2) }],
  });
  eq(
    h.rows[1].principal,
    base[1].principal - Math.round(base[1].principal / 2),
    "ahead: the rest of the next principal"
  );
  /* a plan that starts later keeps to the contract through its targets */
  const late = L.schedule(
    {
      ...t,
      principal: base[5].end,
      payments: 8,
      first: base[4].date,
      targets: base.slice(4).map(r => r.end),
    },
    { strategy: "ahead" }
  );
  eq(
    late.rows.slice(0, 3).map(r => r.principal),
    [0, 0, base[6].principal],
    "ahead: targets of the contract"
  );
  for (let k = 0; k < 200; k++) {
    const kind = rnd(2) ? "annuity" : "diff",
      n = 2 + rnd(60),
      p = {
        principal: 10000 + rnd(9000000),
        rateBp: rnd(3000),
        payments: n,
        kind,
        first: "2026-01-31",
        day: 31,
      },
      once = [...Array(rnd(5))].map(() => ({ n: 1 + rnd(n), amount: rnd(p.principal) })),
      a = L.schedule(p, { strategy: "ahead", once }),
      b = L.schedule(p);
    eq(a.principal, p.principal, "ahead: repays exactly the principal");
    ok(a.rows.length <= n && a.interest <= b.interest, "ahead: never longer or dearer");
    ok(
      a.rows.every((r, i) => r.end <= b.rows[i].end && r.principal >= 0),
      "ahead: never behind the schedule"
    );
  }
}
console.log(checks + " checks");
/* by hand: a month from the end of February returns to the 31st */
assert.equal(L.paymentDate("2027-02-28", 1, 31), "2027-03-31");
/* by hand: 12 parts of 1000.00, 2500.00 early with the second: the part stays, the term is 10 */
s = L.schedule(terms({ principal: 1200000, rateBp: 0, payments: 12, kind: "diff" }), {
  strategy: "term",
  once: [{ n: 2, amount: 250000 }],
});
assert.deepEqual(
  s.rows.map(r => r.principal),
  [...Array(9).fill(100000), 50000]
);
/* by hand: what is put aside each month is rounded up, so that the goal is reached */
const aim = { target: 100000, status: "active", date: "2027-03-10", moves: [] };
assert.equal(G.measure(aim, 0, "2026-12-10").perMonth, 33334);

console.log("plan: ok");
