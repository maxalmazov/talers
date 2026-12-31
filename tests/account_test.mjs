/* Instalments, grace periods, deposits, investments: node tests/account_test.mjs */
import assert from "node:assert/strict";
import * as C from "../web/core/accountcalc.ts";

let checks = 0;
const eq = (a, b, what) => {
  assert.deepEqual(a, b, what);
  checks++;
};

/* instalments */
const part = o => ({
  id: "p",
  name: "TV",
  sum: 10000,
  months: 3,
  date: "2027-01-10",
  first: "2027-01-31",
  paid: {},
  ...o,
});
eq(
  C.instalmentRows(part()).map(r => [r.k, r.date, r.sum]),
  [
    [1, "2027-01-31", 3333],
    [2, "2027-02-28", 3333],
    [3, "2027-03-31", 3334],
  ],
  "the last payment takes the rest, the 31st comes back"
);
eq(
  C.instalmentRows(part({ pay: 4000 })).map(r => r.sum),
  [4000, 4000, 2000],
  "the bank's own payment"
);
for (const [sum, months] of [
  [1, 1],
  [99999, 7],
  [123457, 36],
  [500, 120],
])
  eq(
    C.instalmentRows(part({ sum, months })).reduce((s, r) => s + r.sum, 0),
    sum,
    "payments add up to the purchase"
  );
eq(
  [
    C.instalmentFits(10000, 3),
    C.instalmentFits(10000, 3, 5000),
    C.instalmentFits(10000, 3, 3000),
    C.instalmentFits(0, 3),
    C.instalmentFits(100, 0),
    C.instalmentFits(100, 2.5),
    C.instalmentFits(2, 3),
  ],
  [true, false, false, false, false, false, false],
  "what cannot be divided"
);

/* grace periods */
const g = (day, kind, n) => ({ day, due: { kind, n } });
eq(
  C.statements(g(31, "day", 25), "2027-03-10", 3),
  ["2027-02-28", "2027-01-31", "2026-12-31"],
  "the last day of every month"
);
eq(
  C.statements(g(10, "days", 20), "2027-03-10", 2),
  ["2027-02-10", "2027-01-10"],
  "the statement day itself is not closed yet"
);
eq(C.dueOf(g(31, "day", 25), "2027-01-31"), "2027-02-25", "by the 25th of the next month");
eq(
  C.dueOf(g(5, "day", 25), "2027-01-05"),
  "2027-01-25",
  "the same month when the day is still ahead"
);
eq(C.dueOf(g(31, "day", 31), "2027-01-31"), "2027-02-28", "the 31st in February");
eq(C.dueOf(g(10, "days", 20), "2027-01-10"), "2027-01-30", "days after the statement");

/* deposits */
const flat = () => 1000000,
  dep = o => ({ rate: 1200, start: "2027-01-01", end: "2028-01-01", pay: "end", ...o });
eq(
  C.payouts(dep(), flat, "2027-01-01", "2029-01-01"),
  [{ date: "2028-01-01", sum: 120000, balance: 1120000 }],
  "12 % a year at the end"
);
const out = C.payouts(dep({ pay: "out" }), flat, "2027-01-01", "2029-01-01");
eq(
  [out.length, out[0], out[1].sum, out.at(-1).balance],
  [12, { date: "2027-02-01", sum: 10192, balance: 1000000 }, 9205, 1000000],
  "paid out monthly by days, the deposit stays"
);
eq(
  Math.abs(out.reduce((s, x) => s + x.sum, 0) - 120000) <= 12,
  true,
  "a year of payouts is the year's interest"
);
const cap = C.payouts(dep({ pay: "cap" }), flat, "2027-01-01", "2029-01-01");
eq(cap.at(-1).balance > 1126000 && cap.at(-1).balance < 1127500, true, "interest on interest");
eq(
  cap.reduce((s, x) => s + x.sum, 1000000),
  cap.at(-1).balance,
  "what is added is on the deposit"
);
eq(
  C.payouts(dep(), d => (d < "2027-07-02" ? 0 : 1000000), "2027-07-02", "2028-01-01")[0].sum,
  60164,
  "days before the money came bring nothing"
);
eq(
  C.payoutDates(dep({ end: "2027-03-15", pay: "cap" }), "2027-01-01", "2027-12-31"),
  ["2027-02-01", "2027-03-01", "2027-03-15"],
  "the last payout is on the end day"
);
eq(
  C.payouts(dep({ end: undefined }), flat, "2027-01-01", "2028-01-01"),
  [],
  "at the end without an end: nothing to count"
);
eq(C.payouts(dep(), flat, "2028-02-01", "2029-01-01"), [], "a finished deposit");

/* investments */
const h = { id: "h", name: "ETF", qty: 10, cost: 100, price: 120, date: "2027-01-01" };
eq(
  [C.investedIn(h), C.valueOf(h), C.gainOf(h)],
  [100000, 120000, 20000],
  "invested, worth, profit"
);
C.buyMore(h, 10, 140);
eq([h.qty, h.cost, C.gainOf(h)], [20, 120, 0], "the average price");
eq(C.sellPart(h, 5, 150), 15000, "profit of a sale");
eq([h.qty, h.cost], [15, 120], "a sale keeps the average");
eq(C.sellPart(h, 15, 100), -30000, "a loss");
eq(h.qty, 0, "sold out");
const coin = { ...h, qty: 0.1, cost: 3, price: 3 };
C.buyMore(coin, 0.2, 3);
eq([coin.qty, coin.cost], [0.3, 3], "no floating point dust");
/* by hand: the payment is rounded down, the last one takes the rest */
eq(
  C.instalmentRows(part({ sum: 20000 })).map(r => r.sum),
  [6666, 6666, 6668],
  "rounding"
);

/* 10 000 sales of ordinary sums, against exact arithmetic: the profit is what the holding had gained
   less what the rest of it has, each value rounded half up to a kopeck */
let seed = 1;
const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
const exact = (qty, price, per) => {
  const all = BigInt(qty) * BigInt(price) * 100n,
    by = BigInt(per);
  return Number((all * 2n + by) / (by * 2n));
};
let wrong = 0;
for (let i = 0; i < 10000; i++) {
  const per = [1, 10, 100, 1000][i % 4],
    have = 1 + rnd(100000),
    sold = 1 + rnd(have),
    cost = 1 + rnd(100000),
    price = 1 + rnd(100000);
  const gain = q => exact(q, price, per * 100) - exact(q, cost, per * 100);
  const h = { id: "h", name: "x", qty: have / per, cost: cost / 100, price: price / 100 };
  if (C.sellPart(h, sold / per, price / 100) !== gain(have) - gain(have - sold)) wrong++;
}
eq(wrong, 0, "sales to a kopeck");
eq(C.valueOf({ qty: 0.5, price: 2.01 }), 101, "a half is rounded up");

console.log("accounts ok, " + checks + " checks");
