import { atRate, rateLine, rateOf, sumText } from "../ui/rate-line";
import { alike, mergeRecord } from "../core/merge";
import { NO_RATE, bynOf, makeRecord } from "../core/record";
import { late } from "../late";
import { T } from "../i18n";
import { ADJ, EXP, INC, TRF, native, structuredCopy, uid } from "../core/util";
import {
  A,
  C,
  S,
  aname,
  db,
  hasKids,
  index,
  money,
  root,
  toByn,
  today,
  bynRate,
  followDay,
} from "../core/model";
import { catName, emoji, ordered } from "../core/categories";
import {
  during,
  guessInterest,
  interestLoans,
  loanById,
  loans,
  partName,
  payPartners,
  setTxLoan,
  txLoan,
} from "../core/loans";
import { card, dateField, el, select, toast } from "../ui/dom";
import { accSelect, askDelete } from "../ui/widgets";
import { noteField } from "../ui/notes";
import { calcSheet } from "../ui/calc";
import { descField } from "../ui/details";
import { currencySheet, digits, sym } from "../core/currency";
import { save } from "../data/storage";
import { keepRecord } from "../data/sync";

/* New record */
export function catGrid(f) {
  const uses = {};
  db.tx.slice(-1500).forEach(x => {
    if (x.cat) {
      uses[x.cat] = (uses[x.cat] || 0) + 1;
      const r = root(x.cat);
      if (r !== x.cat) uses[r] = (uses[r] || 0) + 1;
    }
  });
  const order = l => l.sort((a, b) => (uses[b.id] || 0) - (uses[a.id] || 0)),
    arranged = l => ordered(l, (a, b) => (uses[b.id] || 0) - (uses[a.id] || 0));
  const parents = arranged(
      db.cats.filter(c => c.type === f.type && !c.parent && (!c.gone || c.id === root(f.cat)))
    ),
    p = f.cat ? root(f.cat) : f.openCat || "";
  const kidsOf = id =>
    arranged(db.cats.filter(c => c.parent === id && (!c.gone || c.id === f.cat)));
  const shown =
    f.all || parents.length <= 8 ? parents : parents.filter((c, i) => i < 7 || c.id === p);
  const choose = id => {
    f.cat = id;
    late.draw();
  };
  const tile = (c, name, on) =>
    el(
      "button",
      {
        type: "button",
        class: on ? "on" : "",
        onclick: () => {
          if (c.parent || !hasKids(c.id)) return choose(c.id);
          f.openCat = c.id;
          f.cat = "";
          late.draw();
        },
      },
      el(
        "div",
        { class: "ico" },
        emoji(c.id),
        !c.parent && db.cats.some(k => k.parent === c.id && !k.gone) ? el("sup", {}, "＋") : null
      ),
      name
    );
  const items = shown.map(c => tile(c, catName(c), p === c.id));
  const addTile = under =>
    el(
      "button",
      {
        type: "button",
        class: "new-cat",
        onclick: () =>
          late.categorySheet(null, f.type, under, id => {
            f.cat = id;
            f.openCat = under;
            f.all = true;
          }),
      },
      el("div", { class: "ico" }, "＋"),
      under ? T("Подкатегория") : T("Новая")
    );
  if (shown.length < parents.length)
    items.push(
      el(
        "button",
        {
          type: "button",
          onclick: () => {
            f.all = true;
            late.draw();
          },
        },
        el("div", { class: "ico" }, "⋯"),
        T("Все")
      )
    );
  const at = shown.findIndex(c => c.id === p),
    kids = p ? kidsOf(p) : [];
  if (at >= 0 && kids.length)
    items.splice(
      Math.min(items.length, (Math.floor(at / 4) + 1) * 4),
      0,
      el(
        "div",
        { class: "sub" },
        el("small", {}, catName(C[p])),
        el(
          "div",
          { class: "cats" },
          ...kids.map(k => tile(k, catName(k), f.cat === k.id)),
          addTile(p)
        )
      )
    );
  const frequent = order(
    db.cats.filter(c => c.type === f.type && c.parent && !c.gone && uses[c.id])
  ).slice(0, 6);
  return card(
    frequent.length ? el("small", {}, T("Часто")) : null,
    frequent.length
      ? el(
          "div",
          { class: "quick" },
          ...frequent.map(c =>
            el(
              "button",
              {
                type: "button",
                class: "pill" + (f.cat === c.id ? " on" : ""),
                onclick: () => choose(c.id),
              },
              emoji(c.id) + " " + catName(c)
            )
          )
        )
      : null,
    el("div", { class: "cats" }, ...items, shown.length === parents.length ? addTile("") : null)
  );
}
/** Loans a transfer can pay: open, with an account of their own that is still there; and `keep`. */
export const payableLoans = (keep = "") =>
  loans().filter(l => l.acc && A[l.acc] && (l.id === keep || (!l.closed && !A[l.acc].gone)));
/** Fills in what a record form does not have yet: from the record being changed, or by habit. */
export function entryDefaults(f, old?: Tx) {
  f.acc ??= old
    ? old.acc
    : (db.accounts.find(a => a.id === db.lastAcc && !a.gone) || db.accounts.find(a => !a.gone)).id;
  f.to ??= old && old.to ? old.to : db.accounts.find(a => !a.gone && a.id !== f.acc)?.id;
  f.cat ??= old ? old.cat : "";
  /* a date nobody chose is today's, also after midnight */
  if (f.date === undefined && !old) f.dateAuto = true;
  f.date ??= old ? old.date : today;
  followDay(f);
  f.note ??= old ? old.note : "";
  f.desc ??= old ? old.desc || "" : "";
  f.tags ??= [...((old && old.tags) || [])];
  f.photos ??= [...((old && old.photos) || [])];
  f.amt ??= old ? String(Math.abs(old.amt) / 100).replace(".", ",") : "";
  f.toAmt ??= old && old.toAmt ? String(old.toAmt / 100).replace(".", ",") : "";
  /* what the form was opened on: another device may change the record meanwhile */
  if (old) f.base ??= structuredCopy(old);
  /* a transfer that pays a loan: which one, and whether it repays early */
  if (f.loan === undefined) {
    const paid = old && old.type === TRF ? txLoan(old) : null;
    f.loan = paid ? paid.loan.id : "";
    f.loanEarly = !!paid?.early;
    const part = paid && paid.loan.marks[old.id]?.early;
    f.loanEarlySum = part ? String(part / 100).replace(".", ",") : "";
    f.loanWas = f.loan;
  }
  /* an expense that is a loan's interest: whose; "" — of none; undefined — not said yet */
  if (!("int" in f)) {
    const here = old && old.type === EXP ? interestLoans(old.cat) : [];
    f.int =
      (old && old.type === EXP && txLoan(old)?.loan.id) ||
      (here.length && here.every(l => l.marks[old.id]?.as === "not") ? "" : undefined);
    f.intWas = f.int;
  }
  return f;
}
/** The loans one interest category is shared by, and the one the form stands on (undefined: cannot tell). */
export function interestChoice(f, cents: number) {
  const here = f.type === EXP && f.cat ? interestLoans(f.cat) : [];
  if (here.length < 2) return null;
  const live = here.filter(l => during(l, f.date) || l.id === f.int),
    among = live.length ? live : here,
    { list, sure } = guessInterest(among, {
      acc: f.acc,
      date: f.date,
      amt: cents,
      byn: Math.round(toByn(cents, f.acc)),
    }),
    said = f.int === "" || among.some(l => l.id === f.int);
  /* one of them still open: nothing to choose from */
  if (among.length < 2 && f.int !== "") return null;
  return {
    among,
    expected: new Map(list.map(g => [g.loan.id, g.expected])),
    guessed: !said && cents > 0 && !!sure,
    value: said ? (f.int as string) : cents > 0 ? sure?.id : undefined,
  };
}
/** "Whose interest is it": the loans of the category as buttons, the likely one already on. */
export function interestPick(f, cents: number, cls: string, redraw: () => void) {
  const c = interestChoice(f, cents);
  if (!c) return null;
  const chip = (id: string, name: string) => {
    const b = el(
      "button",
      {
        type: "button",
        class: cls + (c.value === id ? " on" : ""),
        onclick: () => {
          f.int = id;
          redraw();
        },
      },
      name
    );
    b.setAttribute("aria-pressed", String(c.value === id));
    return b;
  };
  return el(
    "div",
    { class: "entry-loan int-pick" },
    el("small", {}, T("Проценты по какому кредиту")),
    el(
      "div",
      { class: "int-loans" },
      ...c.among.map(l => {
        const want = c.expected.get(l.id) || 0;
        return chip(l.id, l.name + (want ? " · " + money(want, l.cur) : ""));
      }),
      chip("", T("Не по кредиту"))
    ),
    el(
      "small",
      { class: "plan-note" },
      c.guessed
        ? T("Выбрано по графику: ожидаемая сумма ближе всего. Можно поменять.")
        : c.value === undefined
          ? T(
              "Рядом с кредитом — проценты по графику. Без выбора запись попадёт в «Проценты без кредита»."
            )
          : T("Рядом с кредитом — проценты по графику.")
    )
  );
}
/** How much of a transfer repays the loan early, when not all of it. */
export const earlyPart = f => {
  const i = el("input", {
    inputMode: "decimal",
    autocomplete: "off",
    placeholder: T("весь платёж"),
    value: f.loanEarlySum || "",
  });
  i.oninput = () => (f.loanEarlySum = i.value);
  return el("label", { class: "field" }, el("small", {}, T("Из него досрочно")), i);
};
/** A record that is half of a loan payment: the other half and the way to change both. */
export function payNote(x: Tx | undefined, open: () => void) {
  const twins = payPartners(x);
  if (!twins.length) return null;
  return el(
    "div",
    { class: "entry-loan" },
    el(
      "small",
      {},
      T("Часть платежа по кредиту. Вместе с ней: ") +
        twins.map(t => T(partName(t)) + " · " + money(t.amt, A[t.acc]?.cur)).join(", ")
    ),
    el("button", { type: "button", class: "sec", onclick: open }, T("Изменить весь платёж"))
  );
}
/** A typed amount in minor units, 0 when it is not one. */
export const typedAmount = (s): number => {
  s = String(s).replace(/\s/g, "").replace(",", ".");
  return /^\d{1,10}(\.\d{1,2})?$/.test(s) && +s > 0 ? Math.round(+s * 100) : 0;
};
/** Between accounts in different currencies the received amount is typed too. */
export const twoCurrencies = f => f.type === TRF && A[f.to] && A[f.acc].cur !== A[f.to].cur;

/**
 * Keeps the two sums and the rate of a transfer between currencies together: a sum or the rate works
 * out what is received, the received sum works out the rate. Without `changed`: when a form is drawn.
 */
export function linkRate(
  f,
  changed?: "amt" | "toAmt" | "rate",
  read: (s: string, cur: string) => number = s => typedAmount(s)
) {
  if (!twoCurrencies(f)) {
    f.ratePair = "";
    delete f.rate;
    return;
  }
  const [a, b] = [A[f.acc].cur, A[f.to].cur],
    amt = read(f.amt, a),
    got = read(f.toAmt, b),
    pair = a + b;
  if (f.ratePair !== pair) {
    const start = f.ratePair === undefined;
    f.ratePair = pair;
    delete f.rate;
    if (start && amt && got) f.rate = rateOf(amt, got, a, b);
    else if (amt) f.toAmt = sumText(atRate(amt, a, b));
    return;
  }
  if (changed === "toAmt") {
    if (amt && got) f.rate = rateOf(amt, got, a, b);
    else if (got) f.amt = sumText(atRate(got, b, a, f.rate));
  } else if (changed) {
    if (amt) f.toAmt = sumText(atRate(amt, a, b, f.rate));
    else if (changed === "rate" && got) f.amt = sumText(atRate(got, b, a, f.rate));
    else f.toAmt = "";
  }
}

export interface EntryResult {
  /** what is wrong, translated, and the field it is about */
  error?: string;
  field?: "amt" | "toAmt" | "cat" | "to";
  /** the currency whose rate is missing */
  noRate?: string;
  record?: Tx;
  /** changed differently on another device: both versions are kept to choose from */
  clash?: boolean;
}
/**
 * Checks a filled form and records it: the only way the phone's form, the computer's panel and
 * changes in the table make or change a record. `id` is the record being changed; `hold` leaves
 * index() and save() to the caller, who changes many at once.
 */
export function saveEntry(f, id?: string | null, hold = false): EntryResult {
  const old: Tx | undefined = id ? db.tx.find(x => x.id === id) : undefined,
    was: Tx | undefined = f.base || old,
    other = twoCurrencies(f),
    amt = typedAmount(f.amt),
    toAmt = other ? typedAmount(f.toAmt) : amt;
  if (!amt) return { error: T("Введите сумму, например 12,50"), field: "amt" };
  if (f.type === TRF && !toAmt)
    return { error: T("Введите сумму, например 12,50"), field: "toAmt" };
  if (f.type < TRF && !f.cat)
    return {
      error: T(f.openCat && hasKids(f.openCat) ? "Выберите подкатегорию" : "Выберите категорию"),
      field: "cat",
    };
  if (f.type < TRF && hasKids(f.cat)) return { error: T("Выберите подкатегорию"), field: "cat" };
  if (f.type === TRF && f.acc === f.to)
    return { error: T("Выберите два разных счёта"), field: "to" };
  const part = f.type === TRF && f.loan && f.loanEarly ? String(f.loanEarlySum || "").trim() : "",
    earlySum = part ? typedAmount(part) : null;
  if (part && !(earlySum > 0 && earlySum <= toAmt))
    return {
      error: T("Досрочная часть должна быть больше нуля и не больше платежа"),
      field: "amt",
    };
  /* the same sum in the same currency keeps the value it had on its day; a value that was taken
     from the other side of an exchange follows that side */
  const from = A[f.acc].cur,
    keep =
      !!was &&
      Math.abs(was.amt) === amt &&
      A[was.acc]?.cur === from &&
      !(f.type === TRF && !bynRate(from) && bynRate(A[f.to].cur) && was.toAmt !== toAmt);
  if (
    !keep &&
    bynOf({ type: f.type, date: f.date, acc: f.acc, amt, to: f.to, toAmt }) === undefined
  )
    return { error: T(NO_RATE), field: "amt", noRate: from };
  const x: any = makeRecord(
    {
      type: f.type,
      date: f.date,
      acc: f.acc,
      amt,
      to: f.to,
      toAmt,
      cat: f.cat,
      note: f.note,
      desc: f.desc,
      tags: f.tags,
      photos: f.photos,
      pay: "pay" in f ? f.pay : was && was.type === f.type ? was.pay : undefined,
    },
    was ? was.id : uid(),
    was ? was.t : Date.now()
  );
  if (was) {
    if (was.mark) x.mark = true;
    if (was.unread) x.unread = true;
  }
  if (f.type === ADJ && was.amt < 0) {
    x.amt = -amt;
    x.byn = -x.byn;
  }
  if (keep) x.byn = was.byn;
  let put: Tx | undefined = x,
    clash = false;
  if (was && !alike(old, f.base ?? old)) {
    const r = mergeRecord(f.base, { ...was, ...x, ...lost(was, x) }, old);
    put = r.value;
    clash = r.clash;
    if (clash) keepRecord(was.id, f.base, x, old);
  }
  /* deleted on another device and not changed here: it stays deleted */
  if (!clash && put) {
    if (old) db.tx[db.tx.indexOf(old)] = put;
    else db.tx.push(put);
    if (put.type === TRF && (f.loan || f.loanWas)) {
      if (f.loan && payableLoans(f.loan).find(l => l.id === f.loan)?.acc === put.to)
        setTxLoan(put, f.loan, !!f.loanEarly, earlySum);
      else if (f.loanWas) setTxLoan(put, "", false);
    }
    if (put.type === EXP) setInterest(put, f, was);
    if (!f.whole && was) moveTwin(was, put);
    db.lastAcc = put.acc;
  }
  if (!hold) {
    index();
    if (!save()) return { error: T("Не удалось сохранить данные"), field: "amt" };
  }
  if (clash) setTimeout(() => late.showConflicts());
  return { record: put, clash };
}
/* whose interest it is, when it was said or when several loans share the category */
function setInterest(put: Tx, f, was?: Tx) {
  const here = interestLoans(put.cat),
    touched =
      !was || ["amt", "date", "cat", "type"].some(k => was[k] !== put[k]) || f.int !== f.intWas;
  if (!touched) return;
  if (f.int) {
    const l = loanById(f.int);
    if (l && (put.pay || (here.includes(l) && (here.length > 1 || f.int !== f.intWas))))
      setTxLoan(put, l.id, false);
  } else if (f.int === "") here.length && setTxLoan(put, "", false);
  else if (!was) {
    /* what the form showed as chosen */
    const id = interestChoice({ ...f, date: put.date, cat: put.cat }, put.amt)?.value;
    if (id) setTxLoan(put, id, false);
  }
}
/* the other half of a loan payment goes along with the date and the account */
function moveTwin(was: Tx, put: Tx) {
  for (const twin of payPartners(put)) {
    if (was.date !== put.date && twin.date === was.date) twin.date = put.date;
    if (
      was.acc !== put.acc &&
      twin.acc === was.acc &&
      twin.to !== put.acc &&
      A[was.acc]?.cur === A[put.acc]?.cur
    )
      twin.acc = put.acc;
  }
}
/* fields the form cleared: named as undefined, so that they do not come back from the old record */
const lost = (was: Tx, x: Tx) =>
  Object.fromEntries(
    ["to", "toAmt", "cat", "desc", "tags", "photos", "pay"]
      .filter(k => k in was && !(k in x))
      .map(k => [k, undefined])
  );

const USER =
  "type acc to cat date note desc tags photos amt toAmt loan loanEarly loanEarlySum int".split(" ");
/** What the user can fill in a record form, to tell whether it was changed. */
export const fingerprint = f => JSON.stringify(USER.map(k => f[k] ?? ""));
/* a date nobody chose moves to the new day by itself: not a change */
const typedIn = f => fingerprint(f.dateAuto ? { ...f, date: "" } : f);
/** The record form on the screen holds something that leaving it would lose. */
export const formChanged = () =>
  S.tab === "add" && !!S.form?.opened && S.form.opened !== typedIn(S.form);
/* Android may build the screen anew: what is in the form is kept by the app's own side, which gives
   it back only after the PIN. The computer has its drafts. */
let keptDraft: string | undefined;
export function keepDraft() {
  if (window.PC || !db || !native?.keepDraft) return;
  const text = formChanged()
    ? JSON.stringify({ form: S.form, opened: S.form.opened, edit: S.edit, from: S.from_tab })
    : "";
  if (text !== keptDraft) native.keepDraft((keptDraft = text));
}
export function restoreDraft() {
  if (window.PC) return;
  try {
    const d = JSON.parse(native?.draft?.() || "null");
    /* the record or the account may be gone since */
    if (!d || !A[d.form.acc] || (d.edit && !db.tx.some(x => x.id === d.edit))) return;
    Object.defineProperty(d.form, "opened", { value: d.opened });
    Object.assign(S, { form: d.form, edit: d.edit, from_tab: d.from, tab: "add" });
  } catch {
    // an unreadable draft is left out
  }
}
addEventListener("input", keepDraft);
addEventListener("pagehide", keepDraft);
document.addEventListener("visibilitychange", keepDraft);
/** A record has to be on an account; false when there is none left. */
export const hasAccount = () => db.accounts.some(a => !a.gone);
export function addScreen(v) {
  if (!S.edit && !hasAccount()) {
    v.append(
      card(
        el("p", {}, T("Сначала добавьте счёт")),
        el(
          "button",
          {
            type: "button",
            class: "main",
            onclick: () => {
              S.tab = "settings";
              S.edited = "accs";
              late.draw();
            },
          },
          T("Добавить счёт")
        )
      )
    );
    return;
  }
  const old = S.edit && db.tx.find(x => x.id === S.edit),
    f = entryDefaults(S.form, old || undefined);
  const loanList = payableLoans(f.loan);
  if (f.type < TRF && f.cat && C[f.cat]?.type !== f.type) f.cat = "";
  const input = (key, props) => {
    const i = el("input", props);
    i.value = f[key];
    i.oninput = () => (f[key] = i.value);
    return i;
  };
  const other = twoCurrencies(f);
  linkRate(f);
  const keypad = (key, title, cur, props) => {
    const i = input(key, { ...props, readOnly: true, inputMode: "none" });
    i.dataset.sum = key;
    i.onclick = () =>
      /* two digits whatever the currency shows: the sum is kept as it was typed */
      calcSheet(title + ", " + sym(cur), f[key], 2, value => {
        f[key] = value;
        linkRate(f, key);
        late.draw();
      });
    return i;
  };
  /* the bank takes principal and interest at once: a window that writes both */
  const wholePay = () =>
    el(
      "button",
      {
        type: "button",
        class: "sec",
        onclick: () =>
          late.loanPaySheet({
            loan: f.loan || f.int || interestChoice(f, typedAmount(f.amt))?.value || undefined,
            total: loanList.some(l => l.cur !== A[f.acc].cur) ? 0 : typedAmount(f.amt),
            date: f.date,
            acc: f.acc,
            done,
          }),
      },
      T("Внести платёж: тело и проценты")
    );
  function loanBox() {
    const pick = (id: string) => {
      f.loan = id;
      const l = loanList.find(x => x.id === id);
      if (l) f.to = l.acc;
      late.draw();
    };
    return el(
      "div",
      { class: "entry-loan" },
      old ? null : wholePay(),
      el(
        "label",
        { class: "check" },
        el("input", {
          type: "checkbox",
          checked: !!f.loan,
          onchange: e => pick(e.target.checked ? loanList[0].id : ""),
        }),
        T("Перевод по кредиту")
      ),
      f.loan
        ? select(
            f.loan,
            loanList.map(l => [l.id, l.name + " · " + aname(l.acc)]),
            pick
          )
        : null,
      f.loan
        ? el(
            "label",
            { class: "check" },
            el("input", {
              type: "checkbox",
              checked: !!f.loanEarly,
              onchange: e => {
                f.loanEarly = e.target.checked;
                late.draw();
              },
            }),
            T("Досрочное погашение")
          )
        : null,
      f.loan && f.loanEarly ? earlyPart(f) : null
    );
  }
  const done = () => {
    S.edit = null;
    S.form = { type: EXP };
    S.tab = S.from_tab || "home";
  };
  const submit = again => {
    const editing = !!S.edit,
      r = saveEntry(f, S.edit);
    if (r.noRate) currencySheet(r.noRate);
    if (r.error) return toast(r.error);
    const x = r.record;
    if (!r.clash && x)
      toast((editing ? T("Сохранено: ") : T("Добавлено: ")) + money(Math.abs(x.amt), A[x.acc].cur));
    if (again) S.form = { type: f.type, acc: f.acc, date: f.date, dateAuto: f.dateAuto };
    else done();
    late.draw();
  };
  if (!old || old.type !== ADJ)
    v.append(
      el(
        "div",
        { class: "seg" },
        ...[
          [EXP, T("Расход")],
          [INC, T("Доход")],
          [TRF, T("Перевод")],
        ].map(([t, n]) =>
          el(
            "button",
            {
              class: f.type === t ? "on" : "",
              onclick: () => {
                f.type = t;
                f.cat = "";
                f.openCat = "";
                f.all = false;
                late.draw();
              },
            },
            n
          )
        )
      )
    );
  const half = payNote(old || undefined, () => late.loanPaySheet({ record: old, done }));
  if (half) v.append(half);
  late.blocks(v, "entry", {
    amount: () => [
      keypad("amt", T("Сумма"), A[f.acc].cur, {
        className: "amount",
        placeholder:
          (digits(A[f.acc].cur) ? "0," + "0".repeat(digits(A[f.acc].cur)) : "0") +
          " " +
          sym(A[f.acc].cur),
      }),
      other ? el("small", {}, T("Зачислено") + ", " + sym(A[f.to].cur)) : null,
      other
        ? keypad("toAmt", T("Зачислено"), A[f.to].cur, {
            placeholder: T("Зачислено, ") + sym(A[f.to].cur),
          })
        : null,
      other
        ? rateLine(A[f.acc].cur, A[f.to].cur, f.rate, r => {
            f.rate = r;
            linkRate(f, "rate");
            document
              .querySelectorAll<HTMLInputElement>("[data-sum]")
              .forEach(i => (i.value = f[i.dataset.sum!]));
          })
        : null,
    ],
    category: () =>
      f.type < TRF
        ? [catGrid(f), interestPick(f, typedAmount(f.amt), "pill", () => late.draw())]
        : null,
    account: () => [
      accSelect(f.acc, a => {
        f.acc = a;
        late.draw();
      }),
      f.type === TRF ? el("small", {}, T("↓ на счёт")) : null,
      f.type === TRF
        ? accSelect(f.to, a => {
            f.to = a;
            /* a loan's payments go to its own account only */
            if (f.loan && loans().find(l => l.id === f.loan)?.acc !== a) f.loan = "";
            late.draw();
          })
        : null,
      f.type === TRF && loanList.length ? loanBox() : null,
    ],
    date: () =>
      dateField(f.date, v => {
        f.date = v || today;
        delete f.dateAuto;
        if (interestChoice(f, 1)) late.draw();
      }),
    note: () => noteField(f),
    desc: () => descField(f),
  });
  v.append(
    el(
      "div",
      { class: "actions" },
      el(
        "button",
        { class: "main", onclick: () => submit(false) },
        old ? T("Сохранить") : T("Добавить")
      ),
      old
        ? el(
            "button",
            {
              class: "sec out",
              onclick: () => {
                askDelete(old, () => {
                  done();
                  late.draw();
                });
              },
            },
            T("Удалить")
          )
        : el("button", { class: "sec", onclick: () => submit(true) }, T("Продолжить"))
    )
  );
  /* as it was opened, after the screen has filled in what it does by itself */
  if (!("opened" in f)) Object.defineProperty(f, "opened", { value: typedIn(f) });
}
