import { alike, mergeRecord } from "../core/merge";
import { makeRecord } from "../core/record";
import { late } from "../late";
import { T } from "../i18n";
import { ADJ, EXP, INC, TRF, structuredCopy, uid } from "../core/util";
import { A, C, S, aname, db, hasKids, index, money, root, today } from "../core/model";
import { catName, emoji, ordered } from "../core/categories";
import { card, confirmBox, dateField, el, select, toast } from "../ui/dom";
import { accSelect } from "../ui/widgets";
import { noteField } from "../ui/notes";
import { calcSheet } from "../ui/calc";
import { descField } from "../ui/details";
import { digits, sym } from "../core/currency";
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
/** Loans a transfer can pay: those with an account of their own that is still there. */
export const payableLoans = () => late.loanList().filter(l => l.acc && A[l.acc] && !A[l.acc].gone);
/** Fills in what a record form does not have yet: from the record being changed, or by habit. */
export function entryDefaults(f, old?: Tx) {
  f.acc ??= old
    ? old.acc
    : (db.accounts.find(a => a.id === db.lastAcc && !a.gone) || db.accounts.find(a => !a.gone)).id;
  f.to ??= old && old.to ? old.to : db.accounts.find(a => !a.gone && a.id !== f.acc)?.id;
  f.cat ??= old ? old.cat : "";
  f.date ??= old ? old.date : today;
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
    const paid = old && old.type === TRF ? late.txLoan(old) : null;
    f.loan = paid ? paid.loan.id : "";
    f.loanEarly = !!paid?.early;
    f.loanWas = f.loan;
  }
  return f;
}
/** A typed amount in minor units, 0 when it is not one. */
export const typedAmount = (s): number => {
  s = String(s).replace(/\s/g, "").replace(",", ".");
  return /^\d{1,10}(\.\d{1,2})?$/.test(s) && +s > 0 ? Math.round(+s * 100) : 0;
};
/** Between accounts in different currencies the received amount is typed too. */
export const twoCurrencies = f => f.type === TRF && A[f.to] && A[f.acc].cur !== A[f.to].cur;

export interface EntryResult {
  /** what is wrong, translated, and the field it is about */
  error?: string;
  field?: "amt" | "toAmt" | "cat" | "to";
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
    },
    was ? was.id : uid(),
    was ? was.t : Date.now()
  );
  /* the same sum in the same currency keeps the value it had on its day */
  if (was && was.amt === amt && A[was.acc]?.cur === A[f.acc].cur) x.byn = was.byn;
  if (was) {
    if (was.mark) x.mark = true;
    if (was.unread) x.unread = true;
  }
  if (f.type === ADJ && was.amt < 0) {
    x.amt = -amt;
    x.byn = -x.byn;
  }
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
    if (put.type === TRF && payableLoans().length) {
      if (f.loan && payableLoans().find(l => l.id === f.loan)?.acc === put.to)
        late.setTxLoan(put, f.loan, !!f.loanEarly);
      else if (f.loanWas) late.setTxLoan(put, "", false);
    }
    db.lastAcc = put.acc;
  }
  if (!hold) {
    index();
    save();
  }
  if (clash) setTimeout(() => late.showConflicts());
  return { record: put, clash };
}
/* fields the form cleared: named as undefined, so that they do not come back from the old record */
const lost = (was: Tx, x: Tx) =>
  Object.fromEntries(
    ["to", "toAmt", "cat", "desc", "tags", "photos"]
      .filter(k => k in was && !(k in x))
      .map(k => [k, undefined])
  );

export function addScreen(v) {
  const old = S.edit && db.tx.find(x => x.id === S.edit),
    f = entryDefaults(S.form, old || undefined);
  const loanList = payableLoans();
  if (f.type < TRF && f.cat && C[f.cat]?.type !== f.type) f.cat = "";
  const input = (key, props) => {
    const i = el("input", props);
    i.value = f[key];
    i.oninput = () => (f[key] = i.value);
    return i;
  };
  const other = twoCurrencies(f);
  const keypad = (key, title, cur, props) => {
    const i = input(key, { ...props, readOnly: true, inputMode: "none" });
    i.onclick = () =>
      calcSheet(title + ", " + sym(cur), f[key], Math.min(2, digits(cur)), value => {
        f[key] = value;
        late.draw();
      });
    return i;
  };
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
              onchange: e => (f.loanEarly = e.target.checked),
            }),
            T("Досрочное погашение")
          )
        : null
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
    if (r.error) return toast(r.error);
    const x = r.record;
    if (!r.clash && x)
      toast((editing ? T("Сохранено: ") : T("Добавлено: ")) + money(Math.abs(x.amt), A[x.acc].cur));
    if (again) S.form = { type: f.type, acc: f.acc, date: f.date };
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
  late.blocks(v, "entry", {
    amount: () => [
      keypad("amt", T("Сумма"), A[f.acc].cur, {
        className: "amount",
        placeholder:
          (digits(A[f.acc].cur) ? "0," + "0".repeat(digits(A[f.acc].cur)) : "0") +
          " " +
          sym(A[f.acc].cur),
      }),
      other
        ? keypad("toAmt", T("Зачислено"), A[f.to].cur, {
            placeholder: T("Зачислено, ") + sym(A[f.to].cur),
          })
        : null,
    ],
    category: () => (f.type < TRF ? catGrid(f) : null),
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
            if (f.loan && late.loanList().find(l => l.id === f.loan)?.acc !== a) f.loan = "";
            late.draw();
          })
        : null,
      f.type === TRF && loanList.length ? loanBox() : null,
    ],
    date: () => dateField(f.date, v => (f.date = v || today)),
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
                confirmBox(T("Удалить эту запись?"), () => {
                  db.tx.splice(db.tx.indexOf(old), 1);
                  save();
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
}
