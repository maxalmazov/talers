import { late, provide } from "../late";
import { N, T } from "../i18n";
import { $, clockText, iso, native, ru } from "../core/util";
import { S, db } from "../core/model";
import { card, closePop, dialog, el, popup, toast } from "../ui/dom";
import { curName, sym } from "../core/currency";
import { save } from "./storage";
import { keepRate, typedRate } from "../ui/rate-line";
import { exportFile } from "./moneymanager";

provide({
  get ratesCard() {
    return ratesCard;
  },
});

/* exchange rates: the only thing the app takes from the internet */
export const RATE_SITES = {
  nbrb: "https://www.nbrb.by/statistics/rates/ratesdaily.asp",
  bsb: "https://www.bsb.by/obmen-valyut",
  mtbank: "https://www.mtbank.by/courses/",
};
export const RATE: {
  busy: Record<string, boolean>;
  error: Record<string, any>;
  raw: Record<string, string>;
} = { busy: {}, error: {}, raw: {} };
export const dec = s => Number(String(s).replace(/\s/g, "").replace(",", "."));
export const sane = (cur, v) => v > 1 && v < 10;
/* first believable buy/sell pair for a currency in the visible text of a page */
export function pairFromText(html, cur) {
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\s+/g, " ");
  const n = "(\\d{1,3}\\.\\d{2,5})";
  /* not UI text: words as they appear on the banks' pages */
  for (const re of [
    cur + "\\s*/\\s*BYN\\s+" + n + "\\s+" + n,
    cur + "\\D{0,40}?[Пп]окупка\\s*" + n + "\\s*[Пп]родажа\\s*" + n,
    cur + "\\s+" + n + "\\s+" + n,
  ])
    for (const m of text.matchAll(new RegExp(re, "g"))) {
      const b = +m[1],
        s = +m[2];
      if (sane(cur, b) && sane(cur, s) && s >= b && s < b * 1.2) return [b, s];
    }
  return null;
}
export function pairFromXml(xml, cur) {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  for (const e of doc.getElementsByTagName("*")) {
    const f = {};
    for (const a of e.attributes) f[a.name.toLowerCase()] = a.value.trim();
    for (const c of e.children)
      if (!c.children.length) f[c.tagName.toLowerCase()] = c.textContent.trim();
    const keys = Object.keys(f),
      to = keys.find(k => /to$|codeto|target/.test(k)),
      buy = keys.find(k => /purchase|buy/.test(k)),
      sell = keys.find(k => /sale|sell/.test(k));
    if (!buy || !sell) continue;
    if (
      !keys.some(k => k !== to && (f[k] === cur || f[k] === cur + "/BYN")) ||
      (to && f[to] !== "BYN")
    )
      continue;
    let b = dec(f[buy]),
      s = dec(f[sell]);
    if (cur === "RUB" && b < 0.2) {
      b *= 100;
      s *= 100;
    }
    if (sane(cur, b) && sane(cur, s)) return [b, s];
  }
  return null;
}
export function pairFromBsb(body, cur) {
  let list;
  try {
    const d = JSON.parse(body);
    list = d.rates || (d.data && d.data.rates);
  } catch (e) {
    return null;
  }
  for (const r of Array.isArray(list) ? list : []) {
    const names = [r?.buyCurrencyName, r?.sellCurrencyName].map(x => String(x || "").toUpperCase());
    if (!names.includes(cur) || !names.includes("BYN")) continue;
    let v = [dec(r.scaledBuyAmount ?? r.buyAmount), dec(r.scaledSellAmount ?? r.sellAmount)];
    if (cur === "RUB" && v[0] < 0.2) v = v.map(x => x * 100);
    v = v.map(x => Math.round(x * 1e4) / 1e4).sort((a, b) => a - b);
    if (v.every(x => sane(cur, x))) return v;
  }
  return null;
}
export function loadRates(force) {
  if (!native || !native.fetchRates) return;
  const c = (db.rc ??= {});
  if (!force && c.v === 3 && Date.now() - (c.tried || 0) < 18e5) return;
  c.v = 3;
  c.tried = Date.now();
  save();
  for (const k of ["nbrb_usd", "nbrb_eur", "nbrb_rub", "bsb", "mtbank"]) {
    RATE.busy[k] = true;
    delete RATE.error[k];
    delete RATE.error.mtbank;
    delete RATE.raw[k];
    native.fetchRates(k);
  }
}
window.onRates = (key, ok, body) => {
  if (!db) return;
  const c = (db.rc ??= {});
  RATE.busy[key] = false;
  if (key === "mtbank") {
    const r = ok && {
      usd: pairFromXml(body, "USD"),
      eur: pairFromXml(body, "EUR"),
      rub: pairFromXml(body, "RUB"),
    };
    if (!r || (!r.usd && !r.rub)) {
      RATE.busy.mtbank_page = true;
      native.fetchRates("mtbank_page");
      RATE.raw.mtbank = ok ? body : "";
      return;
    }
    c.mtbank = { ...r, at: Date.now() };
  } else if (!ok) {
    const k = key === "mtbank_page" ? "mtbank" : key;
    RATE.error[k] = T("Нет связи с сайтом") + (body ? " (" + body.slice(0, 80) + ")" : "");
    if (k === "bsb") RATE.raw.bsb = body;
  } else if (key === "bsb" || key === "mtbank_page") {
    const bank = key === "bsb" ? "bsb" : "mtbank",
      parse = key === "bsb" ? pairFromBsb : pairFromText,
      r = { usd: parse(body, "USD"), eur: parse(body, "EUR"), rub: parse(body, "RUB") };
    if (r.usd || r.rub) c[bank] = { ...r, at: Date.now() };
    else {
      RATE.error[bank] = T("Не удалось распознать ответ сайта");
      RATE.raw[bank] = (RATE.raw[bank] || "") + "\n\n" + body;
    }
  } else {
    try {
      const d = JSON.parse(body),
        cur = key.slice(5),
        scale = cur === "rub" ? 100 : 1,
        v = (d.Cur_OfficialRate / d.Cur_Scale) * scale;
      /* a number far from any rate these currencies have had: not the answer expected */
      if (!sane(cur.toUpperCase(), v)) throw 0;
      c.nbrb = { ...c.nbrb, [cur]: v, date: d.Date.slice(0, 10), at: Date.now() };
    } catch (e) {
      RATE.error[key] = T("Не удалось распознать ответ сайта");
    }
  }
  save();
  if (
    (S.tab === "home" || (S.tab === "settings" && S.edited === "rates")) &&
    $("shade").hidden &&
    $("pop").hidden
  )
    late.draw();
};
/* rates: one card, three tabs */
export const CURS = [
  ["usd", "USD"],
  ["eur", "EUR"],
  ["rub", "RUB"],
];
export function bankRates() {
  const c = db.rc || {},
    out = [];
  for (const [k, cur] of CURS) {
    const per = cur === "RUB" ? 100 : 1,
      list = [];
    if (c.nbrb?.[k]) list.push([T("Нацбанк"), c.nbrb[k] / per]);
    for (const [b, n] of [
      ["bsb", N("БСБ")],
      ["mtbank", N("МТБ")],
    ]) {
      const p = c[b]?.[k];
      if (p)
        list.push(
          [T(n) + " · " + T("покупка"), p[0] / per],
          [T(n) + " · " + T("продажа"), p[1] / per]
        );
    }
    out[cur] = list;
  }
  return out;
}
/** Every currency's rate: typed by hand or taken from a bank. In the general settings and on its own page. */
export function ratesCard() {
  const all = bankRates(),
    curs = Object.keys(db.cur).filter(c => c !== "BYN");
  const row = (c: string) => {
    const nominal = db.rates[c] && db.rates[c] < 0.1 ? 100 : 1,
      shown = () =>
        db.rates[c] ? String(+(db.rates[c] * nominal).toPrecision(8)).replace(".", ",") : "",
      i = el("input", {
        inputMode: "decimal",
        autocomplete: "off",
        value: shown(),
        ariaLabel: T("Курс") + ", " + curName(c),
      }),
      from = el("small", {}),
      tell = () => {
        const x = db.rateBy?.[c];
        from.textContent =
          curName(c) +
          (x ? " · " + (x.by || T("введён вручную")) + ", " + ru(iso(new Date(x.at))) : "");
      };
    i.onchange = () => {
      const n = typedRate(i.value);
      if (!n) {
        i.value = shown();
        return toast(T("Введите курс"));
      }
      keepRate(c, n / nominal);
      tell();
      toast(T("Курс сохранён"));
    };
    tell();
    const l = all[c] || [];
    return el(
      "div",
      { class: "rate-line" },
      from,
      el(
        "label",
        { class: "row" },
        el("span", {}, nominal + " " + sym(c) + " ="),
        i,
        el("span", {}, sym("BYN"))
      ),
      all[c]
        ? el(
            "button",
            {
              type: "button",
              class: "link",
              onclick: () => {
                if (!l.length) {
                  loadRates(true);
                  return dialog(T("Курсы ещё не загружены"));
                }
                popup(
                  el(
                    "div",
                    { class: "options" },
                    ...l.map(([n, val]) =>
                      el(
                        "button",
                        {
                          type: "button",
                          class: "rate-option",
                          onclick: () => {
                            keepRate(c, val, n);
                            closePop();
                            late.draw();
                          },
                        },
                        el("span", {}, n),
                        el("b", {}, val.toFixed(c === "RUB" ? 6 : 4) + " Br")
                      )
                    )
                  )
                );
              },
            },
            T("Выбрать из банков")
          )
        : null
    );
  };
  return card(
    el("h2", {}, T("Курсы для пересчёта")),
    el("small", {}, T("Введите свой курс или возьмите у банка. Он действует во всём приложении.")),
    ...curs.map(row)
  );
}
export function rateSettings(v) {
  loadRates(false);
  const box = ratesCard();
  box.append(
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          if (!native || !native.fetchRates) return toast(T("Только на телефоне"));
          loadRates(true);
          late.draw();
        },
      },
      T("Загрузить курсы")
    )
  );
  v.append(box);
}
export function ratesBlock() {
  loadRates(false);
  const c = db.rc || {},
    k = db.rtab || "nbrb",
    f = v => (v ? v.toFixed(4) : "—");
  const when = t =>
    t ? T("Получено: ") + ru(iso(new Date(t))).slice(0, 5) + " " + clockText(new Date(t)) : "";
  const line = (label, ...vals) =>
    el("div", { class: "rate" }, el("span", {}, label), ...vals.map(x => el("b", {}, x)));
  const busy =
    k === "nbrb"
      ? CURS.some(([x]) => RATE.busy["nbrb_" + x])
      : RATE.busy[k] || RATE.busy[k + "_page"];
  const err =
    k === "nbrb" ? CURS.map(([x]) => RATE.error["nbrb_" + x]).find(Boolean) : RATE.error[k];
  const d = c[k] || {};
  let body;
  if (k === "nbrb")
    body = [
      ...[
        ["usd", N("Доллар США, за 1")],
        ["eur", N("Евро, за 1")],
        ["rub", N("Российский рубль, за 100")],
      ]
        .filter(x => late.wc("rates").curs.includes(x[0]))
        .map(([x, n]) => line(T(n), f(d[x]))),
      d.date ? el("small", {}, T("Официальный курс Нацбанка РБ") + " · " + ru(d.date)) : null,
      late.wc("rates").use && d.usd && d.rub
        ? el(
            "button",
            {
              class: "link",
              onclick: () => {
                for (const [c, r] of [
                  ["USD", d.usd],
                  ["RUB", d.rub / 100],
                  ["EUR", d.eur],
                ] as [string, number][])
                  if (r) keepRate(c, r, T("Нацбанк"));
                toast(T("Курсы обновлены"));
                late.draw();
              },
            },
            T("Использовать курс НБРБ в итогах")
          )
        : null,
    ];
  else
    body = [
      el(
        "div",
        { class: "rate head" },
        el("span", {}),
        el("small", {}, T("Банк покупает")),
        el("small", {}, T("Банк продаёт"))
      ),
      ...CURS.filter(x => late.wc("rates").curs.includes(x[0])).map(([x, n]) =>
        line(x === "rub" ? "100 " + sym("RUB") : sym(n), f(d[x]?.[0]), f(d[x]?.[1]))
      ),
      el("small", {}, when(d.at)),
    ];
  return card(
    el(
      "div",
      { class: "row rates-head" },
      el("h2", {}, T("Курсы валют")),
      el(
        "button",
        {
          class: "move",
          ariaLabel: T("Обновить"),
          onclick: () => {
            if (!native || !native.fetchRates) return toast(T("Только на телефоне"));
            loadRates(true);
            late.draw();
          },
        },
        "⟳"
      )
    ),
    el(
      "div",
      { class: "seg" },
      ...[
        ["nbrb", T("Нацбанк")],
        ["bsb", T("БСБ")],
        ["mtbank", T("МТБ")],
      ].map(([id, n]) =>
        el(
          "button",
          {
            class: k === id ? "on" : "",
            onclick: () => {
              db.rtab = id;
              save();
              late.draw();
            },
          },
          n
        )
      )
    ),
    ...body,
    busy
      ? el("small", {}, T("Загрузка…"))
      : err
        ? el("small", { class: "out", style: "display:block" }, err)
        : null,
    err && k !== "nbrb"
      ? el(
          "div",
          { class: "pills", style: "margin:6px 0 0" },
          el(
            "button",
            { class: "pill on", onclick: () => openSite(RATE_SITES[k]) },
            T("Открыть сайт")
          ),
          RATE.raw[k]
            ? el(
                "button",
                { class: "pill on", onclick: () => exportFile(k + "-response.txt", RATE.raw[k]) },
                T("Сохранить ответ сайта")
              )
            : null
        )
      : null
  );
}
export const openSite = u => (native && native.openUrl ? native.openUrl(u) : window.open(u));
