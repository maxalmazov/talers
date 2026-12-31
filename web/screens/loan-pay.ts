import { atRate, rateLine, rateOf } from "../ui/rate-line";
import { late, provide } from "../late";
import { T } from "../i18n";
import { $, EXP, TRF, ru, uid } from "../core/util";
import {
  A,
  C,
  aname,
  balances,
  bynRate,
  db,
  full,
  hasKids,
  index,
  money,
  today,
} from "../core/model";
import { NO_RATE } from "../core/record";
import { catsOf } from "../core/categories";
import { sym } from "../core/currency";
import { exchange } from "../core/goals";
import {
  type Loan,
  interestBook,
  loanById,
  loanState,
  isFine,
  loanBook,
  loans,
  openLoans,
  markPayment,
  payPartners,
  plannedSplit,
  txLoan,
} from "../core/loans";
import { save } from "../data/storage";
import { closeSheet, dateField, el, markBad, select, sheet, toast } from "../ui/dom";
import { accSelect, catSelect } from "../ui/widgets";
import { entryDefaults, saveEntry } from "./entry";
import { loanForm } from "./loans";
import { parseAmount } from "./goals";

provide({
  get loanPaySheet() {
    return loanPaySheet;
  },
});

/*
 * A loan payment as the bank takes it: one sum, part of it principal, the rest interest. It is
 * written as two ordinary records with the same `pay` mark: a transfer of the principal to the debt
 * account and an expense of the interest. The schedule suggests the parts, the user has the last word.
 */
export interface LoanPayInput {
  loan: Loan;
  date: string;
  acc: string;
  /** minor units of the loan's currency */
  body: number;
  interest: number;
  /** a penalty for being late, on top of the payment */
  fine?: number;
  fineCat?: string;
  /** the part of the principal over the schedule that repays early */
  early: number;
  cat: string;
  note: string;
  /** what the account was charged, minor units of its currency; missing: by the current rate */
  charged?: number;
  /** the records of a payment being changed */
  old?: { body?: Tx; interest?: Tx; fine?: Tx };
}

/** What is wrong with a payment: the field it is about and a translated text; null when nothing is. */
function wrong(p: LoanPayInput): [field: string, text: string] | null {
  const bad = (k: number) => !(Number.isSafeInteger(k) && k >= 0);
  if (!p.loan.acc || !A[p.loan.acc] || A[p.loan.acc].gone)
    return ["debt", T("Сначала укажите счёт долга в условиях кредита")];
  if (bad(p.body)) return ["body", T("Тело: введите сумму, например 12,50")];
  if (bad(p.interest)) return ["interest", T("Проценты: введите сумму, например 12,50")];
  if (bad(p.fine ?? 0)) return ["fine", T("Штраф или пеня: введите сумму, например 12,50")];
  if (!(p.body + p.interest + (p.fine || 0) > 0))
    return ["total", T("Всего: введите сумму больше нуля")];
  if (p.charged !== undefined && !(Number.isSafeInteger(p.charged) && p.charged > 0))
    return ["charged", T("Списано со счёта: введите сумму, например 12,50")];
  if (bad(p.early)) return ["early", T("Из тела досрочно: введите сумму, например 12,50")];
  if (p.early > p.body) return ["early", T("Досрочная часть больше тела платежа")];
  if (!A[p.acc]) return ["acc", T("Со счёта: выберите счёт")];
  if (p.acc === p.loan.acc)
    return ["acc", T("Со счёта: выберите другой счёт, не счёт долга этого кредита")];
  /* both records are checked before either is written */
  if (!bynRate(A[p.acc].cur) && (p.interest || p.fine || !bynRate(A[p.loan.acc].cur)))
    return ["acc", T("Со счёта") + ": " + T(NO_RATE)];
  if (p.interest && (!C[p.cat] || hasKids(p.cat)))
    return ["cat", T("Категория процентов: выберите категорию")];
  if (p.fine && (!C[p.fineCat!] || hasKids(p.fineCat)))
    return ["fineCat", T("Категория штрафа: выберите категорию")];
  return null;
}
/** More principal than the schedule wants, by more than rounding. */
const beyond = (body: number, planned: number) => body - planned > Math.max(100, planned / 100);
const text = (cents: number) => (cents / 100).toFixed(2);

/** Writes the payment: makes or changes its records, both or neither. Returns what is wrong, or "". */
export function saveLoanPay(p: LoanPayInput): string {
  const why = wrong(p);
  if (why) return why[1];
  const l = p.loan,
    to = l.acc!,
    fine = p.fine || 0,
    olds = [p.old?.body, p.old?.interest, p.old?.fine].filter(x => !!x),
    pay = olds.find(x => x.pay)?.pay || uid(),
    whole = p.body + p.interest + fine,
    all = p.charged ?? exchange(whole, l.cur, A[p.acc].cur),
    share = Math.round((all * p.body) / whole),
    shareFine = Math.round((all * fine) / whole),
    linked = [p.body, p.interest, fine].filter(k => k > 0).length > 1;
  const write = (old: Tx | undefined, sum: number, own: Record<string, any>) => {
    if (sum <= 0) {
      if (old) db.tx.splice(db.tx.indexOf(old), 1);
      return null;
    }
    const f = entryDefaults(
      {
        acc: p.acc,
        date: p.date,
        amt: text(sum),
        note: old && p.note === olds[0]?.note ? old.note : p.note,
        pay: linked ? pay : undefined,
        whole: true,
        ...own,
      },
      old
    );
    const done = saveEntry(f, old?.id, true);
    if (done.error) failed ||= done.error;
    return done;
  };
  const before = db.tx.slice();
  let failed = "";
  const body = write(p.old?.body, share, {
    type: TRF,
    to,
    toAmt: text(exchange(p.body, l.cur, A[to].cur)),
    loan: l.id,
    loanEarly: false,
  });
  write(p.old?.interest, all - share - shareFine, { type: EXP, cat: p.cat, int: l.id });
  const penalty = write(p.old?.fine, shareFine, { type: EXP, cat: p.fineCat, int: l.id });
  if (failed) {
    db.tx.splice(0, db.tx.length, ...before);
    index();
    return failed;
  }
  if (body?.record && !body.clash && p.early > 0)
    markPayment(l, body.record.id, "early", Math.min(p.early, p.body));
  if (penalty?.record && !penalty.clash) markPayment(l, penalty.record.id, "fine");
  if (p.interest && !l.cat) l.cat = p.cat;
  index();
  return save() ? "" : T("Не удалось сохранить данные");
}

/** The interest category to start with: the loan's own; of a category with subcategories, the last used. */
function usualCat(l: Loan): string {
  if (l.cat && C[l.cat] && !hasKids(l.cat)) return l.cat;
  const mine = interestBook().by.get(l.id) || [];
  return mine.length ? mine[mine.length - 1].tx.cat || "" : "";
}
/** Where penalties went last time. */
function usualFineCat(): string {
  const all = [...interestBook().by.values()]
    .flat()
    .filter(p => p.fine)
    .sort((a, b) => a.tx.date.localeCompare(b.tx.date));
  return all.pop()?.tx.cat || "";
}

export interface LoanPayPreset {
  loan?: string;
  date?: string;
  /** the payment date of the schedule it is for */
  due?: string;
  acc?: string;
  /** everything paid, minor units of the loan's currency */
  total?: number;
  /** any record of the payment to change */
  record?: Tx;
  done?: () => void;
}

/** The window of a loan payment: the whole sum and its two parts, any of them can be typed. */
export function loanPaySheet(o: LoanPayPreset = {}) {
  const list = o.record ? loans() : openLoans();
  if (!list.length) return toast(T("Сначала добавьте кредит"));
  const parts = o.record ? [o.record, ...payPartners(o.record)] : [],
    old = parts.length
      ? {
          body: parts.find(x => x.type === TRF),
          interest: parts.find(x => x.type === EXP && !isFine(x)),
          fine: parts.find(x => x.type === EXP && isFine(x)),
        }
      : undefined,
    first = old && (old.body || old.interest || old.fine),
    of = parts.map(x => txLoan(x)).find(x => !!x);
  /* the other half written on its own that day belongs to the same payment */
  let joined: Tx | undefined;
  if (old && of && !(old.body && old.interest)) {
    const book = old.body ? interestBook() : loanBook();
    joined = (book.by.get(of.loan.id) || []).find(
      p => !p.fine && !p.tx.pay && p.tx.date === o.record!.date && p.tx.acc === o.record!.acc
    )?.tx;
    if (joined) {
      old[old.body ? "interest" : "body"] = joined;
      parts.push(joined);
    }
  }
  const soonest = () => {
    const bal = balances(),
      next = (l: Loan) => loanState(l, bal).next?.date || "9";
    return [...list].sort((a, b) => next(a).localeCompare(next(b)))[0];
  };
  let l = of?.loan || loanById(o.loan || "") || soonest();
  const lastFrom = [...db.tx]
    .reverse()
    .find(x => x.type === TRF && x.to === l.acc && x.acc !== l.acc);
  const usable = (a?: string) => (a && A[a] && !A[a].gone && a !== l.acc ? a : "");
  const st = {
    date: first ? first.date : o.date || today,
    acc:
      first?.acc ||
      usable(o.acc) ||
      usable(lastFrom?.acc) ||
      usable(db.lastAcc) ||
      db.accounts.find(a => usable(a.id))?.id ||
      "",
    cat: old?.interest?.cat || usualCat(l),
    note: first ? first.note || "" : l.name,
    noteTyped: !!old,
    /* the part of the principal repaid early; null: what is over the schedule */
    early: null as number | null,
    fine: old?.fine ? exchange(old.fine.amt, A[old.fine.acc].cur, l.cur) : 0,
    fineCat: old?.fine?.cat || usualFineCat(),
    fineOpen: !!old?.fine,
  };
  /* oldest first: typing one of the three works out the one typed longest ago */
  type Part = "body" | "interest" | "total";
  let order: Part[] = ["body", "interest", "total"],
    typed = false;
  const sums: Record<Part, number> = { body: 0, interest: 0, total: 0 };
  let plan = { date: "", body: 0, interest: 0 };
  const look = () => (plan = plannedSplit(l, st.date, old ? st.date : o.due));
  const bySchedule = () => {
    sums.interest = plan.interest;
    sums.body = plan.body;
    sums.total = plan.body + plan.interest;
    order = ["body", "interest", "total"];
    typed = false;
    st.early = null;
  };
  /* the sums before the field in hand was touched: every key is worked out from them, not from the last one */
  let was = { ...sums },
    wasOrder = [...order];
  const settle = (k: Part) => {
    order = [...order.filter(x => x !== k), k];
    const s = sums,
      free = order[0];
    if (free === "total") s.total = s.body + s.interest;
    else {
      const other = free === "body" ? "interest" : "body";
      s[free] = s.total - s[other];
      /* a part over the whole makes the whole bigger; a whole under the interest is all interest */
      if (s[free] < 0) {
        if (k === "total") {
          s[free] = 0;
          s[other] = s.total;
        } else {
          s[free] = was[free];
          s.total = s.body + s.interest;
        }
      }
    }
  };
  look();
  if (old) {
    const inLoan = (x: Tx) => exchange(x.amt, A[x.acc].cur, l.cur);
    sums.body = old.body ? exchange(old.body.toAmt ?? old.body.amt, A[old.body.to!].cur, l.cur) : 0;
    sums.interest = old.interest ? inLoan(old.interest) : 0;
    sums.total = sums.body + sums.interest;
    typed = true;
    /* over the schedule and not marked: the user has said it is no early repayment */
    if (old.body && plan.body > 0 && beyond(sums.body, plan.body)) st.early = 0;
    const said = (loanBook().by.get(l.id) || []).find(p => p.tx === old.body)?.early;
    if (said) st.early = said;
  } else {
    bySchedule();
    if (o.total && o.total > 0) {
      sums.total = o.total;
      settle("total");
      typed = true;
    }
  }
  let charged: number | undefined =
    old && A[st.acc].cur !== l.cur ? parts.reduce((s, x) => s + x.amt, 0) : undefined;

  let chargedTyped = charged !== undefined,
    rate: number | undefined;
  /* the principal still owed, the payment being changed not counted; null when nothing says */
  const owedNow = (): number | null => {
    const bal = balances(),
      st = loanState(l, bal);
    /* a debt account nothing was ever written on does not say what is owed */
    if (st.owedFrom === "account" && bal[l.acc!] === undefined) return null;
    const back =
      old?.body && of?.loan === l
        ? exchange(old.body.toAmt ?? old.body.amt, A[old.body.to!].cur, l.cur)
        : 0;
    return st.owed + back;
  };
  const paint = () => {
    const boxes = {} as Record<Part, HTMLInputElement>;
    const shown = (k: number) => (Number.isNaN(k) ? "" : String(k / 100).replace(".", ","));
    const field = (name: string, input: HTMLElement) =>
      el("label", { class: "field" }, el("small", {}, name), input);
    const part = (k: Part, name: string) => {
      const i = el("input", {
        inputMode: "decimal",
        autocomplete: "off",
        value: shown(sums[k]),
        ariaLabel: name + ", " + sym(l.cur),
      });
      i.dataset.part = k;
      i.onfocus = () => {
        was = { ...sums };
        wasOrder = [...order];
      };
      i.oninput = () => {
        const v = i.value.trim() ? parseAmount(i.value) : 0;
        typed = true;
        sums[k] = v;
        if (!Number.isNaN(v) && v >= 0) {
          Object.assign(sums, was, { [k]: v });
          order = [...wasOrder];
          settle(k);
          for (const q of ["body", "interest", "total"] as const)
            if (q !== k) boxes[q].value = shown(sums[q]);
        }
        tell();
      };
      boxes[k] = i;
      return field(name + ", " + sym(l.cur), i);
    };
    const ahead = l.earlyStrategy === "ahead",
      over = () => sums.body - plan.body,
      isOver = () => !!plan.date && (plan.body > 0 || ahead) && beyond(sums.body, plan.body);
    const earlyOf = () => st.early ?? (isOver() ? over() : 0);
    const hint = el("small", { class: "plan-note" }),
      reset = el(
        "button",
        {
          type: "button",
          class: "link",
          onclick: () => {
            bySchedule();
            paint();
          },
        },
        T("Вернуть по графику")
      ),
      early = el("input", { inputMode: "decimal", autocomplete: "off", placeholder: "0" }),
      earlyText = el("small", { class: "plan-note" }),
      earlyBox = el("div", {}, field(T("Из тела досрочно") + ", " + sym(l.cur), early), earlyText),
      aheadNote = el("small", { class: "plan-note" }),
      over_ = el("small", { class: "plan-note out", role: "alert" }),
      result = el("small", { class: "plan-note", role: "status" });
    early.dataset.part = "early";
    early.oninput = () => {
      st.early = early.value.trim() ? parseAmount(early.value) : 0;
      typed = true;
      tell();
    };
    const tell = () => {
      if (rates && !chargedTyped) {
        charged = whole() > 0 ? atRate(whole(), l.cur, debitCur, rate) : undefined;
        debit.value = charged ? shown(charged) : "";
      }
      hint.textContent = plan.date
        ? T("По графику на {date}: тело {body}, проценты {interest}.", {
            date: ru(plan.date),
            body: money(plan.body, l.cur),
            interest: money(plan.interest, l.cur),
          })
        : T("Графика на эту дату нет: введите суммы сами.");
      reset.hidden =
        !typed ||
        !plan.date ||
        (sums.body === plan.body && sums.interest === plan.interest && !st.early);
      earlyBox.hidden = ahead;
      const owed = owedNow();
      over_.hidden = !(owed !== null && sums.body > owed);
      over_.textContent = over_.hidden
        ? ""
        : T("Тело больше остатка долга {debt} на {over}: долг уйдёт в минус.", {
            debt: money(owed!, l.cur),
            over: money(sums.body - owed!, l.cur),
          });
      if (st.early === null) early.value = isOver() ? shown(over()) : "";
      else if (document.activeElement !== early) early.value = st.early ? shown(st.early) : "";
      aheadNote.hidden = !ahead || !isOver();
      aheadNote.textContent = T(
        "{sum} сверх графика пойдёт в счёт следующих платежей: их тело станет меньше.",
        { sum: money(Math.max(0, over()), l.cur) }
      );
      earlyText.textContent =
        earlyOf() > sums.body
          ? T("Досрочная часть больше тела платежа")
          : earlyOf() > 0
            ? T("По графику {body}, досрочно {early}.", {
                body: money(sums.body - earlyOf(), l.cur),
                early: money(earlyOf(), l.cur),
              })
            : isOver()
              ? T("Сверх графика {sum}. Без отметки остаток графика не пересчитается.", {
                  sum: money(over(), l.cur),
                })
              : "";
      const ok =
        sums.body >= 0 && sums.interest >= 0 && sums.body + sums.interest + (st.fine || 0) > 0;
      result.textContent = !ok
        ? ""
        : [
            sums.body
              ? T("перевод {sum} на «{acc}»", {
                  sum: money(sums.body, l.cur),
                  acc: l.acc && A[l.acc] ? aname(l.acc) : "?",
                })
              : "",
            sums.interest
              ? T("расход {sum} в «{cat}»", {
                  sum: money(sums.interest, l.cur),
                  cat: C[st.cat] ? full(st.cat) : "?",
                })
              : "",
            st.fine > 0
              ? T("штраф {sum} в «{cat}»", {
                  sum: money(st.fine, l.cur),
                  cat: C[st.fineCat] ? full(st.fineCat) : "?",
                })
              : "",
          ]
            .filter(Boolean)
            .join(" + ");
    };
    const note = el("input", { maxLength: 200, value: st.note, ariaLabel: T("Комментарий") });
    note.oninput = () => {
      st.note = note.value;
      st.noteTyped = true;
    };
    const foreign = !!A[st.acc] && A[st.acc].cur !== l.cur,
      debit = el("input", {
        inputMode: "decimal",
        value: charged === undefined ? "" : shown(charged),
        placeholder: T("по текущему курсу"),
        ariaLabel: T("Списано со счёта"),
      });
    const whole = () => sums.body + sums.interest + (st.fine || 0),
      debitCur = A[st.acc]?.cur || l.cur;
    /* by the rate until the sum taken from the account is typed, then the rate follows it */
    const rates = foreign
      ? rateLine(debitCur, l.cur, charged ? rateOf(charged, whole(), debitCur, l.cur) : rate, r => {
          rate = r;
          chargedTyped = false;
          tell();
        })
      : null;
    debit.oninput = () => {
      charged = debit.value.trim() ? parseAmount(debit.value) : undefined;
      chargedTyped = charged !== undefined;
      if (charged! > 0 && whole() > 0) rates?.show(rateOf(charged!, whole(), debitCur, l.cur));
    };
    const fine = el("input", {
      inputMode: "decimal",
      autocomplete: "off",
      value: st.fine ? shown(st.fine) : "",
      placeholder: "0",
    });
    fine.dataset.part = "fine";
    fine.oninput = () => {
      st.fine = fine.value.trim() ? parseAmount(fine.value) : 0;
      tell();
    };
    const fresh = () => {
      look();
      if (!typed) bySchedule();
      paint();
    };
    const hasDebt = !!l.acc && !!A[l.acc] && !A[l.acc].gone;
    const accPick = accSelect(st.acc, a => {
        st.acc = a;
        charged = rate = undefined;
        chargedTyped = false;
        paint();
      }),
      catPick = catSelect(st.cat, catsOf(EXP), T("Категория процентов"), c => {
        st.cat = c;
        tell();
      }),
      fineCatPick = catSelect(st.fineCat, catsOf(EXP), T("Категория штрафа"), c => {
        st.fineCat = c;
        tell();
      });
    /* where each complaint of wrong() is shown */
    const place = (k: string): Element | null =>
      (
        ({
          debt: $("sheet").querySelector(".entry-loan"),
          body: boxes.body.closest(".field"),
          interest: boxes.interest.closest(".field"),
          total: boxes.total.closest(".field"),
          fine: fine.closest(".field"),
          charged: debit.closest(".field"),
          early: early.closest(".field"),
          acc: accPick,
          cat: catPick,
          fineCat: fineCatPick,
        }) as Record<string, Element | null>
      )[k];
    sheet(
      old ? T("Платёж по кредиту") : T("Внести платёж"),
      list.length > 1 && !old
        ? select(
            l.id,
            list.map(x => [x.id, x.name]),
            id => {
              l = loanById(id)!;
              st.cat = usualCat(l) || st.cat;
              if (st.acc === l.acc) st.acc = usable(db.accounts.find(a => usable(a.id))?.id);
              if (!st.noteTyped) st.note = l.name;
              fresh();
            }
          )
        : el("b", { class: "pay-loan" }, "🏦 " + l.name),
      joined
        ? el(
            "small",
            { class: "plan-note" },
            T("За этот день найдена вторая часть платежа, {sum}: при сохранении они свяжутся.", {
              sum: money(joined.amt, A[joined.acc]?.cur),
            })
          )
        : null,
      hasDebt
        ? null
        : el(
            "div",
            { class: "entry-loan" },
            el("p", {}, T("Сначала укажите счёт долга в условиях кредита")),
            el(
              "button",
              { type: "button", class: "sec", onclick: () => loanForm(l) },
              T("Изменить")
            )
          ),
      el("small", {}, T("Дата")),
      dateField(st.date, d => {
        st.date = d || today;
        o.due = undefined;
        fresh();
      }),
      el("small", {}, T("Со счёта")),
      accPick,
      el(
        "div",
        { class: "pay-split" },
        part("total", T("Всего")),
        part("body", T("Тело")),
        part("interest", l.fee ? T("Проценты и комиссия") : T("Проценты"))
      ),
      el("div", { class: "pay-hint" }, hint, reset),
      over_,
      earlyBox,
      aheadNote,
      ...(st.fineOpen
        ? [field(T("Штраф или пеня") + ", " + sym(l.cur), fine), fineCatPick]
        : [
            el(
              "div",
              { class: "link-row" },
              el(
                "button",
                {
                  type: "button",
                  class: "link",
                  onclick: () => {
                    st.fineOpen = true;
                    st.fineCat ||= st.cat;
                    paint();
                  },
                },
                T("＋ Штраф за просрочку")
              )
            ),
          ]),
      foreign ? field(T("Списано со счёта") + ", " + sym(A[st.acc].cur), debit) : null,
      rates,
      el("small", {}, T("Категория процентов")),
      catPick,
      field(T("Комментарий"), note),
      result,
      el(
        "button",
        {
          type: "button",
          class: "main",
          onclick: () => {
            const input = {
                loan: l,
                date: st.date,
                acc: st.acc,
                body: sums.body,
                interest: sums.interest,
                fine: st.fine,
                fineCat: st.fineCat,
                early: ahead ? 0 : earlyOf(),
                cat: st.cat,
                note: st.note.trim(),
                charged,
                old,
              },
              problem = wrong(input);
            if (problem) {
              markBad([[place(problem[0]), problem[1]]]);
              return toast(problem[1]);
            }
            const why = saveLoanPay(input);
            if (why) return toast(why);
            toast(T("Платёж записан: ") + money(sums.body + sums.interest + st.fine, l.cur));
            closeSheet();
            o.done?.();
            late.draw();
          },
        },
        old ? T("Сохранить") : T("Внести платёж")
      )
    );
    tell();
  };
  paint();
}
