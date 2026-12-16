import { late, provide } from "../late";
import { T } from "../i18n";
import { EXP, MONTHS, MS, TRF, pad } from "../core/util";
import { A, C, S, aname, balances, db, money, num, root, toByn } from "../core/model";
import { keyShift, pkey } from "../core/period";
import { catsOf } from "../core/categories";
import { el } from "../ui/dom";
import { catSelect } from "../ui/widgets";
import { save } from "../data/storage";
import { CHART_INFO } from "./stats-info";

provide({
  get loanChart() {
    return loanChart;
  },
});

export function loanSetup() {
  db.loan ??= {
    accs: db.accounts.filter(a => !a.gone && a.name.toLowerCase() === "debt").map(a => a.id),
    cat: db.cats.find(c => c.name.toLowerCase() === "bank commission")?.id || "",
  };
  return db.loan;
}
export function loanChart(body, { show, table, head, bar }) {
  const L_ = loanSetup(),
    accs = L_.accs.filter(id => A[id]),
    cat = C[L_.cat] ? L_.cat : "";
  head(T("Обслуживание кредита"));
  body.append(
    el(
      "div",
      { class: "pills" },
      el(
        "button",
        {
          class: "pill on",
          onclick: () =>
            late.pickMany(
              T("Счета долга"),
              db.accounts.filter(a => !a.gone).map(a => [a.id, aname(a.id)]),
              L_.accs,
              l => {
                L_.accs = l;
                save();
                late.draw();
              }
            ),
        },
        T("Счета долга: ") + (accs.map(id => A[id].name).join(", ") || "—")
      )
    ),
    el("small", {}, T("Категория процентов")),
    catSelect(cat, catsOf(EXP), T("Категория процентов"), v => {
      L_.cat = v;
      save();
      late.draw();
    })
  );
  if (!accs.length || !cat)
    return body.append(el("small", {}, T("Выберите счёт долга и категорию процентов")));
  const principal = x => x.type === TRF && accs.includes(x.to) && !accs.includes(x.acc),
    interest = x => x.type === EXP && (x.cat === cat || root(x.cat) === cat);
  const mine = db.tx.filter(x => principal(x) || interest(x)),
    cur = pkey(S.anchor);
  let keys = [];
  if (S.mode === "year") keys = [...Array(12)].map((_, i) => cur.slice(0, 4) + "-" + pad(i + 1));
  else if (S.mode === "all" && mine.length)
    for (let k = pkey(mine[0].date); k <= pkey(mine[mine.length - 1].date); k = keyShift(k, 1))
      keys.push(k);
  else keys = [...Array(12)].map((_, i) => keyShift(cur, i - 11));
  const sums = f =>
    keys.map(k => mine.reduce((s, x) => (f(x) && pkey(x.date) === k ? s + x.byn : s), 0));
  const p = sums(principal),
    i = sums(interest),
    total = a => a.reduce((s, x) => s + x, 0);
  const bal = balances(),
    left = accs.reduce((s, a) => s + Math.min(0, toByn(bal[a] || 0, a)), 0),
    recent = p.filter(Boolean).slice(-3),
    avg = recent.length ? total(recent) / recent.length : 0;
  show(
    "bar",
    keys.map(k => MS[+k.slice(5) - 1] + " " + k.slice(2, 4)),
    [
      bar(
        T("Тело долга"),
        p.map(x => x / 100),
        "#6c63d9"
      ),
      bar(
        T("Проценты"),
        i.map(x => x / 100),
        "#f08a6b"
      ),
    ],
    { stacked: true, height: 340 }
  );
  table([
    [T("Погашено тела долга"), money(total(p))],
    [T("Уплачено процентов"), money(total(i))],
    [T("Всего на кредит"), money(total(p) + total(i))],
    [T("Остаток долга сейчас"), money(-left)],
    ...(avg
      ? [
          [T("Средний платёж по телу"), money(avg)],
          [T("Примерно осталось месяцев"), String(Math.ceil(-left / avg))],
        ]
      : []),
  ]);
  body.append(
    el(
      "small",
      {},
      T("Показаны 12 месяцев до выбранного; в режимах «Год» и «Всё время» — весь период.")
    )
  );
  table(
    keys
      .map((k, n) =>
        p[n] || i[n]
          ? [
              MONTHS[+k.slice(5) - 1] + " " + k.slice(0, 4),
              money(p[n] + i[n]),
              T("тело ") + num(p[n]) + " · " + T("проценты ") + num(i[n]),
            ]
          : null
      )
      .filter(Boolean)
      .reverse()
  );
}
CHART_INFO.loan = [
  "Сколько уходит на кредит по месяцам: фиолетовое — погашение самого долга (переводы на счёт долга), оранжевое — проценты банку. Чем больше доля фиолетового, тем быстрее тает долг. Срок до погашения — приблизительная оценка по трём последним платежам.",
  "What the loan takes each month: purple is repayment of the debt itself (transfers to the debt account), orange is interest to the bank. The more purple, the faster the debt shrinks. Months left is a rough estimate from the last three payments.",
  "Колькі ідзе на крэдыт па месяцах: фіялетавае — пагашэнне самога доўгу, аранжавае — працэнты банку. Чым больш фіялетавага, тым хутчэй тае доўг. Тэрмін — прыблізная ацэнка па трох апошніх плацяжах.",
];
