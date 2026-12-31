import { rateLine } from "../ui/rate-line";
import { late, provide } from "../late";
import { T } from "../i18n";
import { ADJ, EXP, INC, TRF, uid, readAmount } from "../core/util";
import { A, C, S, aname, db, money, today, followDay } from "../core/model";
import { catName, emoji } from "../core/categories";
import { digits, sym } from "../core/currency";
import { payPartners } from "../core/loans";
import { save } from "../data/storage";
import { closeSheet, confirmBox, el, toast } from "../ui/dom";
import { askDelete, removeRecords } from "../ui/widgets";
import { calcValue } from "../ui/calc";
import { noteSuggestions } from "../ui/notes";
import { tagList, takePhoto } from "../ui/details";
import {
  earlyPart,
  entryDefaults,
  interestPick,
  payNote,
  payableLoans,
  saveEntry,
  twoCurrencies,
  linkRate,
  typedAmount,
  hasAccount,
  fingerprint,
} from "../screens/entry";
import { setOpenEntry } from "../screens/records";
import { draw } from "../main";
import { closePanel, openPanel } from "./panel";
import { accCombo, catChosen, catCombo, frequentCats, pcCombo, typeWord } from "./combo";
import { pcPhoto } from "./bits";

/*
 * Typing records with a keyboard: the amount is an ordinary field that also takes sums (12,5*2+3),
 * Tab goes through the fields, Enter saves, Shift+Enter saves and starts the next one. A form closed
 * half-way is kept and comes back. Checking and saving are the phone's own (screens/entry.ts).
 */

provide({
  get entryPanel() {
    return entryPanel;
  },
});

/** Forms closed before they were saved, by record id; "" is the new one. */
const drafts = new Map<string, any>();
let lastType = EXP;

/** Text of an amount field to minor units: "1 250,5", "12.5*2+3"; null when it is no sum. */
export function sumTyped(text: string): { cents: number; worked: boolean } | null {
  const s = text
    .replace(/[\s ]/g, "")
    .replace(/,/g, ".")
    .replace(/\*|x|х/gi, "×")
    .replace(/[/:]/g, "÷")
    .replace(/[-–—]/g, "−")
    .replace(/^=/, "");
  if (!/^\d*\.?\d+\.?([+−×÷]\d*\.?\d+\.?)*$/.test(s) || s.length > 80) return null;
  const worked = /[+−×÷]/.test(s);
  /* a sum typed as it is: no more places than money has */
  if (!worked && Number.isNaN(readAmount(s.replace(/^\./, "0.").replace(/\.$/, "")))) return null;
  const v = calcValue(s.replace(/(^|[+−×÷])\./g, "$10."));
  if (!(Math.abs(v) < 1e10)) return null;
  return {
    cents: Math.round((v + 1e-9) * 100),
    worked,
  };
}
const asText = (cents: number) =>
  String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") +
  (cents % 100 ? "," + String(cents % 100).padStart(2, "0") : "");

/** Opens the form: a new record with a preset, or a change of an existing one. */
export function entryPanel(id: string | null, preset: Record<string, any> = {}) {
  const key = id || "",
    old = id ? db.tx.find(x => x.id === id) : undefined;
  if (id && !old) return;
  if (!old && !hasAccount())
    return confirmBox(T("Сначала добавьте счёт"), () => {
      S.tab = "settings";
      S.edited = "accs";
      draw();
    });
  const kept = drafts.get(key),
    /* asked for something definite (a day, a category, "income"): that, not the half-typed one */
    back = kept && !Object.keys(preset).length;
  const f = back
    ? kept
    : entryDefaults(old ? { type: old.type } : { type: lastType, ...preset }, old);
  if (!back) {
    f.amt = f.amt && typedAmount(f.amt) ? asText(typedAmount(f.amt)) : f.amt;
    f.toAmt = f.toAmt && typedAmount(f.toAmt) ? asText(typedAmount(f.toAmt)) : f.toAmt;
    Object.defineProperty(f, "start", { value: fingerprint(f), configurable: true });
  }
  drafts.delete(key);
  form(f, id, back, true);
}
export const draftWaits = () => drafts.has("");

/* the form on the screen; drafts and it follow the day */
let shown: any;
addEventListener("newday", () => {
  for (const f of [...drafts.values(), shown]) {
    if (!f) continue;
    const untouched = f.start === fingerprint(f);
    followDay(f);
    if (untouched) Object.defineProperty(f, "start", { value: fingerprint(f), configurable: true });
  }
  const input = document.querySelector<HTMLInputElement>('#pc-panel [data-field="date"] input');
  if (input && shown?.dateAuto) input.value = shown.date;
});

function form(f, id: string | null, back = false, opened = false) {
  shown = f;
  const errors: Record<string, HTMLElement> = {};
  const again = (focus?: string) => {
    form(f, id);
    if (focus) at(focus)?.focus();
  };
  const at = (name: string) =>
    document.querySelector<HTMLInputElement>(`#pc-panel [data-field="${name}"] input`);
  const field = (name: string, label: string, wide: boolean, ...body) => {
    const error = el("small", { class: "field-error", role: "alert", hidden: true });
    errors[name] = error;
    const box = el(
      "div",
      { class: "pf" + (wide ? " wide" : "") },
      el("span", { class: "pf-label" }, label),
      ...body,
      error
    );
    box.dataset.field = name;
    return box;
  };
  const cents = (s: string) => sumTyped(s)?.cents || 0,
    boxes: Partial<Record<"amt" | "toAmt", HTMLInputElement>> = {};
  /* the sums and the rate that were not typed follow the one that was */
  const follow = (name: "amt" | "toAmt" | "rate") => {
    linkRate(f, name, cents);
    for (const k of ["amt", "toAmt"] as const) if (k !== name && boxes[k]) boxes[k].value = f[k];
    if (name !== "rate") rates?.show(f.rate);
  };
  /* between currencies the pennies of a rate stay, whatever the currency shows */
  const settled = (s: string) => {
    if (twoCurrencies(f) && typedAmount(s)) return asText(typedAmount(s));
    const r = sumTyped(s);
    return r && r.cents ? asText(r.cents) : s;
  };
  linkRate(f, undefined, cents);
  const rates = twoCurrencies(f)
    ? rateLine(A[f.acc].cur, A[f.to].cur, f.rate, r => {
        f.rate = r;
        follow("rate");
      })
    : null;
  const amount = (name: "amt" | "toAmt", label: string, cur: string) => {
    const worked = el("span", { class: "worked" }),
      input = el("input", {
        type: "text",
        inputMode: "decimal",
        autocomplete: "off",
        value: f[name],
        placeholder: digits(cur) ? "0," + "0".repeat(Math.min(2, digits(cur))) : "0",
        ariaLabel: label + ", " + cur,
        title: T("Можно считать прямо здесь: 12,5*2+3"),
      });
    const hint = () => {
      const s = sumTyped(input.value);
      worked.textContent = s?.worked ? "= " + asText(s.cents) : "";
    };
    input.oninput = () => {
      f[name] = input.value;
      errors[name].hidden = true;
      if (rates) follow(name);
      hint();
      paintInterest();
    };
    input.onblur = () => {
      f[name] = input.value = settled(input.value);
      hint();
    };
    boxes[name] = input;
    hint();
    return field(
      name,
      label,
      name === "amt" && !twoCurrencies(f),
      el("div", { class: "sum-in" }, input, worked, el("span", { class: "cur" }, sym(cur)))
    );
  };
  const cur = A[f.acc].cur || "BYN",
    note = pcCombo({
      label: T("Комментарий"),
      placeholder: T("Магазин, за что"),
      value: f.note,
      free: true,
      typed: t => (f.note = t.slice(0, 200)),
      find: q =>
        q
          ? noteSuggestions(q, f.type, f.cat).map(s => ({
              id: s.cat,
              label: s.note,
              hint: s.cat ? emoji(s.cat) + " " + catName(C[s.cat]) : "",
            }))
          : [],
      pick: x => {
        f.note = x.label;
        /* the usual category of this comment, only when none is chosen */
        if (x.id && !f.cat && f.type < TRF) {
          f.cat = x.id;
          again("note");
        }
      },
    }),
    date = el("input", { type: "date", value: f.date, required: true, ariaLabel: T("Дата") });
  note.input.maxLength = 200;
  date.onchange = () => {
    f.date = date.value || today;
    delete f.dateAuto;
    paintInterest();
  };
  const desc = el("textarea", {
    rows: 2,
    maxLength: 2000,
    value: f.desc,
    placeholder: T("Подробности, номер чека"),
    ariaLabel: T("Описание"),
  });
  desc.oninput = () => (f.desc = desc.value);

  const type =
    f.type === ADJ
      ? null
      : field(
          "type",
          T("Вид"),
          true,
          el(
            "div",
            { class: "seg", role: "radiogroup", ariaLabel: T("Вид") },
            ...[EXP, INC, TRF].map(t => {
              const b = el(
                "button",
                {
                  type: "button",
                  class: f.type === t ? "on" : "",
                  onclick: () => {
                    f.type = t;
                    if (C[f.cat]?.type !== t) f.cat = "";
                    again();
                    /* the keyboard stays on the choice */
                    document.querySelector<HTMLElement>("#pc-panel [data-field=type] .on")?.focus();
                  },
                },
                typeWord(t)
              );
              /* one stop for Tab, arrows change the choice */
              b.tabIndex = f.type === t ? 0 : -1;
              b.onkeydown = e => {
                const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
                if (!d) return;
                e.preventDefault();
                const all = [EXP, INC, TRF],
                  to = all[(all.indexOf(t) + d + 3) % 3];
                (b.parentElement.children[all.indexOf(to)] as HTMLElement).click();
              };
              b.setAttribute("role", "radio");
              b.setAttribute("aria-checked", String(f.type === t));
              return b;
            })
          )
        );
  const category =
    f.type < TRF
      ? field(
          "cat",
          T("Категория"),
          true,
          catCombo(f.type, f.cat, c => {
            f.cat = c;
            errors.cat.hidden = true;
            paintOften();
            paintInterest();
          }),
          el("div", { class: "often" }),
          el("div", { class: "whose" })
        )
      : null;
  const paintOften = () =>
    category?.querySelector(".often").replaceChildren(
      ...frequentCats(f.type, 6).map(c =>
        el(
          "button",
          {
            type: "button",
            tabIndex: -1,
            class: "chip" + (f.cat === c ? " on" : ""),
            onclick: () => {
              f.cat = c;
              errors.cat.hidden = true;
              (category.querySelector(".combo") as any).set(catChosen(c));
              paintOften();
              paintInterest();
            },
          },
          emoji(c) + " " + catName(C[c])
        )
      )
    );
  paintOften();
  /* several loans with one interest category: whose interest this is */
  const paintInterest = () =>
    category
      ?.querySelector(".whose")
      .replaceChildren(
        ...[
          interestPick(f, sumTyped(String(f.amt || ""))?.cents || 0, "chip", paintInterest),
        ].filter(Boolean)
      );
  paintInterest();
  /* principal and interest in one window; this form is given up for it */
  const wholePay = (o: Parameters<typeof late.loanPaySheet>[0]) => {
    done = true;
    closePanel();
    late.loanPaySheet(o);
  };
  const half = payNote(id ? db.tx.find(x => x.id === id) : undefined, () =>
    wholePay({ record: db.tx.find(x => x.id === id) })
  );
  if (half) half.classList.add("wide");
  const loans = payableLoans(f.loan),
    pays =
      f.type === TRF && loans.length
        ? field(
            "loan",
            T("Кредит"),
            true,
            id
              ? null
              : el(
                  "button",
                  {
                    type: "button",
                    class: "chip",
                    onclick: () =>
                      wholePay({
                        loan: f.loan || undefined,
                        total: loans.some(l => l.cur !== cur)
                          ? 0
                          : sumTyped(String(f.amt || ""))?.cents || 0,
                        date: f.date,
                        acc: f.acc,
                      }),
                  },
                  T("Внести платёж: тело и проценты")
                ),
            check(T("Перевод по кредиту"), !!f.loan, on => {
              f.loan = on ? (loans.find(l => l.acc === f.to) || loans[0]).id : "";
              if (on) f.to = loans.find(l => l.id === f.loan).acc;
              again();
            }),
            f.loan
              ? pcCombo({
                  label: T("Кредит"),
                  value: loans.find(l => l.id === f.loan)?.name || "",
                  find: q =>
                    loans
                      .filter(l => l.name.toLowerCase().includes(q.toLowerCase()))
                      .map(l => ({ id: l.id, label: l.name, hint: aname(l.acc) })),
                  pick: x => {
                    f.loan = x.id;
                    f.to = loans.find(l => l.id === x.id).acc;
                    again("loan");
                  },
                })
              : null,
            f.loan
              ? check(T("Досрочное погашение"), !!f.loanEarly, on => {
                  f.loanEarly = on;
                  again("loan");
                })
              : null,
            f.loan && f.loanEarly ? earlyPart(f) : null
          )
        : null;
  const from = field(
    "acc",
    f.type === TRF ? T("Со счёта") : T("Счёт"),
    false,
    accCombo(f.acc, a => {
      f.acc = a;
      again(f.type === TRF ? "to" : "date");
    })
  );
  const to =
    f.type === TRF
      ? field(
          "to",
          T("На счёт"),
          false,
          accCombo(
            f.to,
            a => {
              f.to = a;
              if (f.loan && loans.find(l => l.id === f.loan)?.acc !== a) f.loan = "";
              again("date");
            },
            T("На счёт")
          )
        )
      : null;
  const tags = field(
    "tags",
    T("Теги"),
    true,
    el(
      "div",
      { class: "tag-in" },
      ...f.tags
        .map(t => tagList().find(x => x.id === t))
        .filter(Boolean)
        .map(t =>
          el(
            "button",
            {
              type: "button",
              class: "chip on",
              title: T("Убрать"),
              onclick: () => {
                f.tags = f.tags.filter(x => x !== t.id);
                again("tags");
              },
            },
            "#" + t.name + " ✕"
          )
        ),
      tagCombo(t => {
        if (!f.tags.includes(t)) f.tags.push(t);
        again("tags");
      }, f.tags)
    )
  );
  const photos = field(
    "photos",
    T("Фото"),
    true,
    el(
      "div",
      { class: "thumbs" },
      ...f.photos.map(n =>
        el(
          "span",
          { class: "thumb" },
          pcPhoto(n),
          el(
            "button",
            {
              type: "button",
              class: "drop-f",
              ariaLabel: T("Убрать фото"),
              onclick: () => {
                f.photos = f.photos.filter(x => x !== n);
                again();
              },
            },
            "✕"
          )
        )
      ),
      el(
        "button",
        {
          type: "button",
          class: "chip",
          onclick: () => takePhoto(f, "gallery", () => again()),
        },
        "📎 " + T("Добавить фото")
      )
    )
  );
  const body = el(
    "form",
    { class: "pc-entry", onsubmit: e => e.preventDefault() },
    back
      ? el(
          "div",
          { class: "draft-note" },
          el("span", {}, T("Незаконченная запись возвращена.")),
          el(
            "button",
            {
              type: "button",
              class: "link",
              onclick: () => {
                closePanel();
                drafts.delete(id || "");
                entryPanel(id);
              },
            },
            T("Начать заново")
          )
        )
      : null,
    half,
    amount("amt", T("Сумма"), cur),
    twoCurrencies(f) ? amount("toAmt", T("Зачислено"), A[f.to].cur) : null,
    rates ? field("rate", T("Курс"), true, rates) : null,
    type,
    category,
    from,
    to,
    field("date", T("Дата"), !!to, date),
    pays,
    field("note", T("Комментарий"), true, note),
    field("desc", T("Описание"), true, desc),
    tags,
    photos
  );
  const submit = (more: boolean) => {
    for (const k of ["amt", "toAmt"] as const) {
      f[k] = settled(String(f[k] || ""));
    }
    Object.values(errors).forEach(x => (x.hidden = true));
    const r = saveEntry({ ...f }, id);
    if (r.error) {
      const e = errors[r.field] || errors.amt;
      e.textContent = r.error;
      e.hidden = false;
      return at(r.field)?.focus();
    }
    const x = r.record;
    if (!id) lastType = f.type;
    done = true;
    if (x && !r.clash)
      toast((id ? T("Сохранено: ") : T("Добавлено: ")) + money(Math.abs(x.amt), A[x.acc].cur));
    if (more) {
      const next = entryDefaults({
        type: f.type,
        acc: f.acc,
        to: f.to,
        date: f.date,
        dateAuto: f.dateAuto,
      });
      Object.defineProperty(next, "start", { value: fingerprint(next), configurable: true });
      form(next, null, false, true);
    } else if (id && x) late.recordPanel(x.id);
    else closePanel();
    draw();
    /* drawing the page must not take the keyboard from the amount */
    if (more) at("amt")?.focus();
  };
  let done = false;
  body.onkeydown = e => {
    if (e.key !== "Enter" || e.isComposing) return;
    const t = e.target as HTMLElement,
      strong = e.ctrlKey || e.metaKey;
    if (t.tagName === "BUTTON" && !strong) return;
    if (t.tagName === "TEXTAREA" && !strong) return;
    e.preventDefault();
    t.blur();
    submit(e.shiftKey);
  };
  openPanel({
    key: id ? "edit:" + id : "new",
    title: id ? T("Изменить запись") : T("Новая запись"),
    body: [body],
    foot: [
      el(
        "button",
        { type: "button", class: "main", title: "Enter", onclick: () => submit(false) },
        T("Сохранить")
      ),
      id
        ? el(
            "button",
            { type: "button", class: "sec", onclick: () => late.recordPanel(id) },
            T("Отмена")
          )
        : el(
            "button",
            { type: "button", class: "sec", title: "Shift+Enter", onclick: () => submit(true) },
            T("Сохранить и ещё")
          ),
      el("small", { class: "keys" }, id ? "Enter" : "Enter · Shift+Enter"),
    ],
    leave: () => {
      if (done || fingerprint(f) === f.start || drafts.get(id || "") === f) return;
      if (id && !db.tx.some(x => x.id === id)) return;
      drafts.set(id || "", f);
      if (!id) toast(T("Черновик сохранён. N — вернуться к нему."));
    },
  });
  if (opened) at("amt")?.select();
}
function check(label: string, on: boolean, change: (on: boolean) => void) {
  const c = el("input", { type: "checkbox", checked: on });
  c.onchange = () => change(c.checked);
  return el("label", { class: "check" }, c, label);
}
/** Finds a tag or makes a new one by its name. */
export function tagCombo(pick: (id: string) => void, used: string[] = []) {
  return pcCombo({
    label: T("Теги"),
    placeholder: T("Добавить тег"),
    free: true,
    empties: true,
    find: q => {
      const n = q.replace(/^#/, "").toLowerCase(),
        l = tagList().filter(t => !used.includes(t.id) && t.name.toLowerCase().includes(n)),
        exact = tagList().some(t => t.name.toLowerCase() === n);
      return [
        ...l.slice(0, 30).map(t => ({ id: t.id, label: "#" + t.name })),
        ...(n && !exact
          ? [{ id: "+" + q.replace(/^#/, "").trim(), label: T("Новый тег") + " #" + n, icon: "＋" }]
          : []),
      ];
    },
    pick: x => {
      if (!x.id.startsWith("+")) return pick(x.id);
      const t = { id: uid(), name: x.id.slice(1, 41) };
      (db.tags ??= []).push(t);
      save();
      pick(t.id);
    },
  });
}
/** Deletes records after asking; the panel about one of them closes. */
export function askDeleteRecords(ids: string[], after?: () => void) {
  if (!ids.length) return;
  const one = ids.length === 1 ? db.tx.find(x => x.id === ids[0]) : undefined;
  if (payPartners(one).length)
    return askDelete(one, () => {
      after?.();
      draw();
    });
  confirmBox(
    ids.length === 1 ? T("Удалить эту запись?") : T("Удалить записей: {n}?", { n: ids.length }),
    () => {
      const gone = new Set(ids);
      removeRecords(
        db.tx.filter(x => gone.has(x.id)),
        T("Удалено: {n}", { n: ids.length }),
        () => {
          after?.();
          draw();
        }
      );
    }
  );
}

/* every "new record" and every record opened anywhere in the app lands here on a computer */
setOpenEntry((x, preset?) => {
  closeSheet();
  if (x) late.recordPanel(x.id);
  else entryPanel(null, preset);
});
