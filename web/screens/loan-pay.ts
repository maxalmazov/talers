import { late, provide } from "../late";
import { T } from "../i18n";
import { EXP, TRF, ru, uid } from "../core/util";
import { A, C, aname, balances, db, full, hasKids, index, money, today } from "../core/model";
import { catsOf } from "../core/categories";
import { sym } from "../core/currency";
import { exchange } from "../core/goals";
import {
  type Loan,
  interestBook,
  loanById,
  loanState,
  loans,
  markPayment,
  payPartner,
  plannedSplit,
  txLoan,
} from "../core/loans";
import { save } from "../data/storage";
import { closeSheet, dateField, el, select, sheet, toast } from "../ui/dom";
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
  /** the part of the principal over the schedule that repays early */
  early: number;
  cat: string;
  note: string;
  /** what the account was charged, minor units of its currency; missing: by the current rate */
  charged?: number;
  /** the records of a payment being changed */
  old?: { body?: Tx; interest?: Tx };
}

/** What is wrong with a payment, as a translated text, or "". */
function wrong(p: LoanPayInput): string {
  if (!p.loan.acc || !A[p.loan.acc] || A[p.loan.acc].gone)
    return T("Сначала укажите счёт долга в условиях кредита");
  if (
    ![p.body, p.interest].every(k => Number.isSafeInteger(k) && k >= 0) ||
    p.body + p.interest <= 0
  )
    return T("Введите сумму, например 12,50");
  if (p.charged !== undefined && !(Number.isSafeInteger(p.charged) && p.charged > 0))
    return T("Введите сумму, например 12,50");
  if (!A[p.acc]) return T("Выберите счёт");
  if (p.acc === p.loan.acc) return T("Выберите два разных счёта");
  if (p.interest && (!C[p.cat] || hasKids(p.cat))) return T("Выберите категорию процентов");
  return "";
}
/** More principal than the schedule wants, by more than rounding. */
const beyond = (body: number, planned: number) => body - planned > Math.max(100, planned / 100);
const text = (cents: number) => (cents / 100).toFixed(2);

/** Writes the payment: makes or changes its records, both or neither. Returns what is wrong, or "". */
export function saveLoanPay(p: LoanPayInput): string {
  const why = wrong(p);
  if (why) return why;
  const l = p.loan,
    to = l.acc!,
    pay = p.old?.body?.pay || p.old?.interest?.pay || uid(),
    all = p.charged ?? exchange(p.body + p.interest, l.cur, A[p.acc].cur),
    share = Math.round((all * p.body) / (p.body + p.interest)),
    both = p.body > 0 && p.interest > 0;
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
        note: old && p.note === (p.old?.body || p.old?.interest)?.note ? old.note : p.note,
        pay: both ? pay : undefined,
        whole: true,
        ...own,
      },
      old
    );
    return saveEntry(f, old?.id, true);
  };
  const body = write(p.old?.body, share, {
    type: TRF,
    to,
    toAmt: text(exchange(p.body, l.cur, A[to].cur)),
    loan: l.id,
    loanEarly: false,
  });
  if (body?.record && !body.clash && p.early > 0)
    markPayment(l, body.record.id, "early", Math.min(p.early, p.body));
  write(p.old?.interest, all - share, { type: EXP, cat: p.cat, int: l.id });
  if (p.interest && !l.cat) l.cat = p.cat;
  index();
  save();
  return "";
}

/** The interest category to start with: the loan's own; of a category with subcategories, the last used. */
function usualCat(l: Loan): string {
  if (l.cat && C[l.cat] && !hasKids(l.cat)) return l.cat;
  const mine = interestBook().by.get(l.id) || [];
  return mine.length ? mine[mine.length - 1].tx.cat || "" : "";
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
  const list = loans();
  if (!list.length) return toast(T("Сначала добавьте кредит"));
  const parts = o.record ? [o.record, payPartner(o.record)].filter(x => !!x) : [],
    old = parts.length
      ? { body: parts.find(x => x.type === TRF), interest: parts.find(x => x.type === EXP) }
      : undefined,
    of = old && (txLoan(old.body || old.interest!) || (old.interest && txLoan(old.interest)));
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
    date: old ? (old.body || old.interest)!.date : o.date || today,
    acc:
      (old && (old.body || old.interest)!.acc) ||
      usable(o.acc) ||
      usable(lastFrom?.acc) ||
      usable(db.lastAcc) ||
      db.accounts.find(a => usable(a.id))?.id ||
      "",
    cat: old?.interest?.cat || usualCat(l),
    note: old ? (old.body || old.interest)!.note || "" : l.name,
    noteTyped: !!old,
    early: true,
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
  };
  const settle = (k: Part) => {
    order = [...order.filter(x => x !== k), k];
    const s = sums,
      free = order[0];
    if (free === "total") s.total = s.body + s.interest;
    else {
      const other = free === "body" ? "interest" : "body";
      s[free] = s.total - s[other];
      /* one part cannot be more than the whole: what was typed stays, the other gives way */
      if (s[free] < 0) {
        s[free] = 0;
        if (k === "total") s[other] = s.total;
        else s.total = s[other];
      }
    }
  };
  look();
  if (old) {
    const both = [old.body, old.interest].filter(x => !!x),
      inLoan = (x: Tx) => exchange(x.amt, A[x.acc].cur, l.cur);
    sums.body = old.body ? exchange(old.body.toAmt ?? old.body.amt, A[old.body.to!].cur, l.cur) : 0;
    sums.interest = old.interest ? inLoan(old.interest) : 0;
    sums.total = sums.body + sums.interest;
    typed = both.length > 0;
    /* over the schedule and not marked: the user has said it is no early repayment */
    if (old.body && plan.body > 0 && beyond(sums.body, plan.body))
      st.early = l.marks[old.body.id]?.as === "early";
  } else {
    bySchedule();
    if (o.total && o.total > 0) {
      sums.total = o.total;
      settle("total");
      typed = true;
    }
  }
  let charged: number | undefined =
    old && A[st.acc].cur !== l.cur ? (old.body?.amt || 0) + (old.interest?.amt || 0) : undefined;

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
      i.oninput = () => {
        const v = i.value.trim() ? parseAmount(i.value) : 0;
        typed = true;
        sums[k] = v;
        if (!Number.isNaN(v) && v >= 0) {
          settle(k);
          for (const q of ["body", "interest", "total"] as const)
            if (q !== k) boxes[q].value = shown(sums[q]);
        }
        tell();
      };
      boxes[k] = i;
      return field(name + ", " + sym(l.cur), i);
    };
    const over = () => sums.body - plan.body,
      isOver = () => plan.body > 0 && beyond(sums.body, plan.body);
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
      earlyText = el("span", {}),
      earlyBox = el(
        "label",
        { class: "check" },
        el("input", {
          type: "checkbox",
          checked: st.early,
          onchange: e => (st.early = e.target.checked),
        }),
        earlyText
      ),
      result = el("small", { class: "plan-note", role: "status" });
    const tell = () => {
      hint.textContent = plan.date
        ? T("По графику на {date}: тело {body}, проценты {interest}.", {
            date: ru(plan.date),
            body: money(plan.body, l.cur),
            interest: money(plan.interest, l.cur),
          })
        : T("Графика на эту дату нет: введите суммы сами.");
      reset.hidden =
        !typed || !plan.date || (sums.body === plan.body && sums.interest === plan.interest);
      earlyBox.hidden = !isOver();
      earlyText.textContent = T("{sum} сверх графика — досрочное погашение", {
        sum: money(Math.max(0, over()), l.cur),
      });
      const ok = sums.body >= 0 && sums.interest >= 0 && sums.body + sums.interest > 0;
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
    debit.oninput = () => (charged = debit.value.trim() ? parseAmount(debit.value) : undefined);
    const fresh = () => {
      look();
      if (!typed) bySchedule();
      paint();
    };
    const hasDebt = !!l.acc && !!A[l.acc] && !A[l.acc].gone;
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
        : el("b", {}, "🏦 " + l.name),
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
      accSelect(st.acc, a => {
        st.acc = a;
        charged = undefined;
        paint();
      }),
      el(
        "div",
        { class: "pay-split" },
        part("total", T("Всего")),
        part("body", T("Тело")),
        part("interest", l.fee ? T("Проценты и комиссия") : T("Проценты"))
      ),
      el("div", { class: "pay-hint" }, hint, reset),
      earlyBox,
      foreign ? field(T("Списано со счёта") + ", " + sym(A[st.acc].cur), debit) : null,
      el("small", {}, T("Категория процентов")),
      catSelect(st.cat, catsOf(EXP), T("Категория процентов"), c => {
        st.cat = c;
        tell();
      }),
      field(T("Комментарий"), note),
      result,
      el(
        "button",
        {
          type: "button",
          class: "main",
          onclick: () => {
            const why = saveLoanPay({
              loan: l,
              date: st.date,
              acc: st.acc,
              body: sums.body,
              interest: sums.interest,
              early: st.early && isOver() ? over() : 0,
              cat: st.cat,
              note: st.note.trim(),
              charged,
              old,
            });
            if (why) return toast(why);
            toast(T("Платёж записан: ") + money(sums.body + sums.interest, l.cur));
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
