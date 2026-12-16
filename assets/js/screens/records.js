"use strict";
function recordList(list, limit) {
  const rows = list.slice().reverse();
  return rows.length ? rows.slice(0, limit).map(record) : [el("small", {}, T("Записей нет"))];
}
/* Screens */
function calendar(v) {
  const popup_ = !window.PC && db.calDay == "popup",
    key = pkey(S.anchor),
    b = pbounds(key),
    list = db.tx.filter(x => between(x, b) && touches(x, S.acc));
  if (!between({ date: S.day }, b)) S.day = between({ date: today }, b) ? today : b[0];
  const short_ = k => {
    if (amountsHidden()) return "•";
    const n = Math.round(k / 100);
    return n >= 100000 ? Math.round(n / 1000) + "k" : String(n);
  };
  const buildGrid = (bb, lst, live) => {
    const g = el("div", { class: "cal" }, ...WD.map(w => el("div", { class: "h" }, w)));
    for (let i = 0; i < (parseD(bb[0]).getDay() + 6) % 7; i++)
      g.append(el("div", { class: "empty" }));
    for (const d = parseD(bb[0]); iso(d) <= bb[1]; d.setDate(d.getDate() + 1)) {
      const k = iso(d),
        l = lst.filter(x => x.date == k),
        i = sum(l, INC),
        e = sum(l, EXP);
      g.append(
        el(
          "div",
          {
            class: (live && S.day == k ? "sel " : "") + (k == today ? "now" : ""),
            onclick: live
              ? () => {
                  S.day = k;
                  draw();
                  if (popup_) dayWindow();
                }
              : null,
          },
          el("span", {}, String(d.getDate())),
          i ? el("small", { class: "in" }, "+" + short_(i)) : null,
          e ? el("small", { class: "out" }, "−" + short_(e)) : null
        )
      );
    }
    return g;
  };
  const grid = buildGrid(b, list, true),
    gridWrap = el("div", { class: "peek-wrap cw" }, grid);
  peek(grid, {
    make: d => {
      const bb = pbounds(pkey(shiftAnchor(d)));
      return buildGrid(
        bb,
        db.tx.filter(x => between(x, bb) && touches(x, S.acc)),
        false
      );
    },
    commit: d => {
      S.anchor = shiftAnchor(d);
      draw();
    },
  });
  const dayCard = () => {
    const day = list.filter(x => x.date == S.day);
    return card(
      el(
        "div",
        { class: "row" },
        el("h2", {}, ru(S.day)),
        el(
          "div",
          { class: "day-sum" },
          el("b", { class: "in" }, "+" + num(sum(day, INC))),
          el("b", { class: "out" }, "−" + num(sum(day, EXP)))
        )
      ),
      ...recordList(day, 500),
      el(
        "button",
        { class: "sec", onclick: () => openEntry(null, { date: S.day }) },
        T("＋ Запись на этот день")
      )
    );
  };
  /* the day's records either under the calendar or in a window over it */
  const shift = (n, still) => {
    const d = parseD(S.day);
    d.setDate(d.getDate() + n);
    S.day = iso(d);
    if (!between({ date: S.day }, b)) S.anchor = S.day;
    S.reopen = true;
    S.slide = still ? 0 : n;
    draw();
  };
  const fixedWin = () => !!db.dayWin && db.dayWin != "auto";
  const dayPane = k => {
    const day = list.filter(x => x.date == k),
      rows = el("div", { class: "day-list" }, ...recordList(day, 500));
    return el(
      "div",
      { class: "day-pane" + (fixedWin() ? " fixed" : "") },
      el(
        "div",
        { class: "row day-title" },
        el(
          "button",
          { type: "button", class: "link", ariaLabel: T("Вчера"), onclick: () => shift(-1) },
          "‹"
        ),
        el("span", {}, ru(k)),
        el(
          "button",
          { type: "button", class: "link", ariaLabel: T("Завтра"), onclick: () => shift(1) },
          "›"
        )
      ),
      el(
        "div",
        { class: "day-body" },
        el(
          "div",
          { class: "row", style: "justify-content:flex-end;margin-bottom:6px" },
          el(
            "div",
            { class: "day-sum" },
            el("b", { class: "in" }, "+" + num(sum(day, INC))),
            el("b", { class: "out" }, "−" + num(sum(day, EXP)))
          )
        ),
        rows,
        el(
          "button",
          { class: "sec", onclick: () => openEntry(null, { date: k }) },
          T("＋ Запись на этот день")
        )
      )
    );
  };
  const dayWindow = () => {
    const pane = dayPane(S.day),
      wrap = el("div", { class: "peek-wrap" }, pane);
    sheet("", wrap);
    $("sheet").firstChild.remove();
    $("sheet").dataset.day = "1";
    $("sheet")._shift = shift;
    if (S.slide) {
      slideIn(pane, S.slide);
      S.slide = 0;
    }
    const nbDay = d => {
      const x = parseD(S.day);
      x.setDate(x.getDate() + d);
      return iso(x);
    };
    peek(pane, {
      skip: e => !!e.target.closest(".swipe,.item"),
      make: d => dayPane(nbDay(d)),
      commit: d => shift(d, true),
    });
    $("sheet").addEventListener(
      "click",
      e => {
        if (e.target.closest(".item.tap,button.sec")) closeSheet();
      },
      { capture: true, once: true }
    );
  };
  const showTot = db.calTotals !== false,
    pk = v.lastElementChild;
  if (!showTot && pk && pk.classList.contains("pick"))
    v.append(el("div", { class: "tot-row pick-row" }, pk, balanceTip()));
  v.append(
    ...(showTot ? [el("div", { class: "tot-row" }, totals(list), balanceTip())] : []),
    gridWrap,
    ...(popup_ ? [] : [dayCard()])
  );
  if (S.reopen) {
    S.reopen = false;
    if (popup_) dayWindow();
  }
}
const calAccounts = () => {
  const live = db.accounts.filter(a => !a.gone && !a.hidden);
  return db.calAccs ? live.filter(a => db.calAccs.includes(a.id)) : live;
};
function chooseCalAccounts() {
  const chosen = new Set(calAccounts().map(a => a.id)),
    bal = balances();
  popup(
    el("h2", {}, T("Какие счета показывать")),
    el(
      "div",
      { class: "choose" },
      ...db.accounts
        .filter(a => !a.gone && !a.hidden)
        .map(a =>
          switchRow(a.name, money(bal[a.id] || 0, a.cur), chosen.has(a.id), on => {
            on ? chosen.add(a.id) : chosen.delete(a.id);
            db.calAccs = [...chosen];
            save();
          })
        )
    ),
    el(
      "button",
      {
        type: "button",
        class: "main",
        onclick: () => {
          closePop();
          draw();
        },
      },
      T("Готово")
    )
  );
}
function balanceTip() {
  const bal = S.balTip ? balances() : null,
    shown = S.balTip ? calAccounts() : [];
  return el(
    "div",
    { class: "bal-wrap" },
    el(
      "button",
      {
        type: "button",
        class: "icon bal-btn" + (S.balTip ? " on" : ""),
        ariaLabel: T("Балансы счетов"),
        onclick: () => {
          S.balTip = !S.balTip;
          draw();
        },
      },
      icon("wallet")
    ),
    S.balTip
      ? el(
          "div",
          { class: "bal-tip" },
          el(
            "div",
            { class: "row" },
            el("b", {}, T("Балансы счетов")),
            el(
              "button",
              {
                type: "button",
                class: "bal-gear",
                ariaLabel: T("Какие счета показывать"),
                onclick: chooseCalAccounts,
              },
              icon("gear")
            )
          ),
          ...(shown.length
            ? shown.map(a =>
                el(
                  "div",
                  { class: "row line" },
                  el("span", {}, a.name),
                  el(
                    "b",
                    { class: (bal[a.id] || 0) < 0 ? "out" : "" },
                    money(bal[a.id] || 0, a.cur)
                  )
                )
              )
            : [el("small", {}, T("Счета не выбраны"))])
        )
      : null
  );
}
Object.assign(DICT, {
  "Балансы счетов": ["Account balances", "Балансы рахункаў"],
  "Какие счета показывать": ["Which accounts to show", "Якія рахункі паказваць"],
  "Счета не выбраны": ["No accounts selected", "Рахункі не выбраны"],
});
/* a tap anywhere else closes the balances; the tap still does what it was meant to do */
function closeBalanceTip() {
  S.balTip = false;
  document.querySelector(".bal-tip")?.remove();
  document.querySelector(".bal-btn")?.classList.remove("on");
}
document.addEventListener(
  "click",
  e => {
    if (S.balTip && !e.target.closest(".bal-wrap,#pop")) closeBalanceTip();
  },
  true
);
function months(v) {
  const y = pkey(S.anchor).slice(0, 4),
    list = db.tx.filter(x => between(x, ybounds(y)) && touches(x, S.acc));
  const keys = [...Array(12)].map((x, i) => y + "-" + pad(i + 1)),
    of = new Map(keys.map(k => [k, []]));
  for (const x of list) of.get(pkey(x.date))?.push(x);
  const now = pkey(today);
  if (S.month?.slice(0, 4) != y)
    S.month =
      now.slice(0, 4) == y ? now : [...keys].reverse().find(k => of.get(k).length) || keys[0];
  const short_ = k => (amountsHidden() ? "•" : Math.round(k / 100).toLocaleString("ru-RU"));
  const grid = el(
    "div",
    { class: "cal year" },
    ...keys.map((k, i) => {
      const l = of.get(k),
        inc = sum(l, INC),
        exp = sum(l, EXP);
      return el(
        "div",
        {
          class: (S.month == k ? "sel " : "") + (k == now ? "now" : ""),
          onclick: () => {
            S.month = k;
            draw();
          },
        },
        el("span", {}, MONTHS[i]),
        inc ? el("small", { class: "in" }, "+" + short_(inc)) : null,
        exp ? el("small", { class: "out" }, "−" + short_(exp)) : null,
        l.length
          ? el("b", { class: inc < exp ? "out" : "" }, "= " + short_(inc - exp))
          : el("small", {}, "—")
      );
    })
  );
  const l = of.get(S.month),
    inc = sum(l, INC),
    exp = sum(l, EXP),
    top = group(
      l.filter(x => x.type == EXP),
      x => root(x.cat)
    ),
    days = () => {
      S.mode = "month";
      S.anchor = pbounds(S.month)[0];
      S.sub = "days";
      if (window.PC) {
        pcPeriod = "month";
        Object.assign(pcR, pcBlank(), S.acc ? { accs: [S.acc] } : {});
      }
      draw();
    };
  const big = l
    .filter(x => x.type == EXP)
    .sort((a, b) => b.byn - a.byn)
    .slice(0, 5);
  v.append(
    el("div", { class: "tot-row" }, totals(list), balanceTip()),
    grid,
    card(
      el(
        "div",
        { class: "row" },
        el("h2", {}, MONTHS[+S.month.slice(5) - 1] + " " + y),
        el(
          "div",
          { class: "day-sum" },
          el("b", { class: "in" }, "+" + num(inc)),
          el("b", { class: "out" }, "−" + num(exp))
        )
      ),
      l.length
        ? el(
            "small",
            {},
            T("Баланс месяца") + ": " + num(inc - exp) + " · " + T("Записей: ") + l.length
          )
        : el("small", {}, T("Записей нет")),
      ...top.slice(0, 6).map(([id, s]) => {
        const bar = el("i");
        bar.style.width = (s / top[0][1]) * 100 + "%";
        return el(
          "div",
          { class: "row item" },
          el("div", { class: "ico" }, emoji(id)),
          el(
            "div",
            { class: "grow" },
            el("div", { class: "row" }, el("span", {}, cname(id)), el("b", {}, num(s))),
            el("div", { class: "progress" }, bar)
          )
        );
      }),
      window.PC && big.length ? el("h2", { class: "big-head" }, T("Крупнейшие расходы")) : null,
      ...(window.PC ? big.map(record) : []),
      l.length
        ? el(
            "button",
            { class: "sec", style: "margin:10px 0 0", onclick: days },
            T("Открыть по дням")
          )
        : null
    )
  );
}
Object.assign(DICT, {
  "Открыть по дням": ["Open by days", "Адкрыць па днях"],
  "Крупнейшие расходы": ["Largest expenses", "Найбуйнейшыя выдаткі"],
  "Записей: ": ["Records: ", "Запісаў: "],
});
/* Records */
function record(x) {
  const title =
    x.type == TRF
      ? aname(x.acc) + " → " + aname(x.to)
      : x.type == ADJ
        ? T("Корректировка баланса")
        : cname(x.cat);
  const cur = A[x.acc] ? A[x.acc].cur : "BYN",
    sign = x.type == INC ? "+" : x.type == EXP ? "−" : "";
  return swipeable(
    el(
      "div",
      { class: "row item tap", onclick: () => openEntry(x) },
      el("div", { class: "ico" }, x.type == TRF ? "🔁" : x.type == ADJ ? "⚖️" : emoji(x.cat)),
      el(
        "div",
        { class: "grow" },
        x.unread ? el("i", { class: "dot" }) : null,
        title,
        x.mark ? " 🔖" : null,
        el(
          "small",
          {},
          [
            x.note,
            x.type < TRF ? aname(x.acc) : null,
            ...tagNames(x).map(n => "#" + n),
            x.photos ? "📎" : null,
          ]
            .filter(Boolean)
            .join(" · ") || T("Перевод")
        )
      ),
      el(
        "div",
        { class: "sum " + (x.type == INC ? "in" : x.type == EXP ? "out" : "") },
        sign + num(x.amt, digits(cur)) + (cur == "BYN" ? "" : " " + sym(cur))
      )
    ),
    x
  );
}
function openEntry(x, preset) {
  S.from_tab = S.tab == "add" ? S.from_tab : S.tab;
  S.edit = x ? x.id : null;
  S.form = x ? { type: x.type } : { type: EXP, ...preset };
  S.tab = "add";
  draw();
}
function dayCards(list, limit) {
  const days = new Map();
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i];
    if (!days.has(x.date)) days.set(x.date, []);
    days.get(x.date).push(x);
  }
  const out = [];
  let n = 0;
  for (const [d, l] of days) {
    if (n >= limit) {
      out.push(
        el(
          "button",
          {
            class: "sec",
            onclick: () => {
              S.shown += 100;
              draw();
            },
          },
          T("Показать ещё")
        )
      );
      break;
    }
    n += l.length;
    const e = sum(l, EXP),
      i = sum(l, INC);
    out.push(
      card(
        el(
          "div",
          { class: "row" },
          el(
            "b",
            {},
            (d == today ? T("Сегодня, ") : "") +
              Number(d.slice(8)) +
              " " +
              MS[+d.slice(5, 7) - 1].toLowerCase() +
              ", " +
              WD[(parseD(d).getDay() + 6) % 7]
          ),
          el("small", {}, [i ? "+" + num(i) : "", e ? "−" + num(e) : ""].join("  "))
        ),
        ...l.map(record)
      )
    );
  }
  return out.length
    ? out
    : [card(el("small", {}, T("Записей за этот период нет. Нажмите ＋, чтобы добавить.")))];
}
function records(v) {
  v.append(
    el(
      "div",
      { class: "seg" },
      ...SUBS2.map(([k, n]) =>
        el(
          "button",
          {
            class: S.sub == k ? "on" : "",
            onclick: () => {
              S.sub = k;
              S.shown = 100;
              draw();
            },
          },
          n
        )
      )
    )
  );
  const marked = db.tx.filter(x => x.mark).length;
  if (marked)
    v.append(
      el(
        "div",
        { class: "pills" },
        el(
          "button",
          {
            class: "pill",
            onclick: () => {
              S.tab = "marks";
              draw();
            },
          },
          "🔖 " + T("Закладки") + " · " + marked
        )
      )
    );
  if (S.sub == "find") return history(v);
  const list = inPeriod();
  if (S.sub == "days")
    return blocks(v, "days", {
      account: accPick,
      totals: () => totalsCard(list),
      list: () => dayCards(list, S.shown),
    });
  if (S.sub == "sum")
    return blocks(v, "sum", {
      totals: () => totalsCard(list),
      compare: () => {
        if (!["week", "month", "year"].includes(S.mode)) return;
        const e = sum(list, EXP),
          pe = sum(inPeriod(range(shiftAnchor(-1))), EXP);
        return card(
          el("h2", {}, T("Расходы против прошлого периода")),
          el(
            "div",
            { class: "row" },
            el("span", {}, num(pe) + " → " + num(e)),
            el(
              "b",
              { class: e > pe ? "out" : "in" },
              pe ? (e >= pe ? "+" : "−") + Math.abs(((e - pe) / pe) * 100).toFixed(0) + "%" : ""
            )
          )
        );
      },
      budget: budgetBlock,
      byacc: () =>
        card(
          el("h2", {}, T("Расходы по счетам")),
          ...group(
            list.filter(x => x.type == EXP),
            x => x.acc
          ).map(([a, s]) =>
            el(
              "div",
              { class: "row item" },
              el("div", { class: "grow" }, A[a] ? A[a].name : "?"),
              el("div", { class: "sum" }, money(s))
            )
          )
        ),
    });
  v.append(accPick());
  (S.sub == "cal" ? calendar : months)(v);
}
function filters() {
  const kind = S.kind == INC ? INC : EXP,
    note = el("input", { placeholder: T("Слово из комментария"), value: S.nq });
  let acc = S.acc,
    cat = S.cat;
  sheet(
    T("Фильтры"),
    accSelect(acc, a => (acc = a), { all: true }),
    catSelect(cat, catsOf(kind), T("Все категории"), c => (cat = c)),
    note,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          S.acc = acc;
          S.cat = cat;
          S.nq = note.value.trim();
          drill = cat && !C[cat].parent ? cat : "";
          closeSheet();
          draw();
        },
      },
      T("Показать")
    )
  );
}
function swipeSettings(v) {
  const acts = ["", "del", "mark", "unread"];
  v.append(
    card(
      ...[
        ["right", T("Свайп вправо")],
        ["left", T("Свайп влево")],
      ].flatMap(([k, n]) => [
        el("small", {}, n),
        select(
          swipes()[k],
          acts.map(a => [a, swipeName(a)]),
          a => {
            db.swipe = { ...swipes(), [k]: a };
            save();
            draw();
          }
        ),
      ])
    )
  );
}
function marksScreen(v) {
  const l = db.tx.filter(x => x.mark).sort((a, b) => b.date.localeCompare(a.date));
  v.append(card(...(l.length ? l.map(record) : [el("small", {}, T("Закладок нет"))])));
}
/* in the day window: the sheet follows a swipe down and slides away; a swipe sideways moves a day back or forward */
(() => {
  const sh = $("sheet"),
    shade = $("shade");
  let s = null,
    drag = false;
  const reset = () => {
    sh.style.transition = sh.style.transform = shade.style.background = "";
  };
  sh.addEventListener(
    "touchstart",
    e => {
      const p = e.touches[0],
        l = e.target.closest(".day-list");
      drag = false;
      s =
        sh.dataset.day && !shade.hidden
          ? [
              p.clientX,
              p.clientY,
              !!e.target.closest(".item"),
              sh.scrollTop + (l ? l.scrollTop : 0),
            ]
          : null;
    },
    { passive: true }
  );
  sh.addEventListener(
    "touchmove",
    e => {
      if (!s) return;
      const p = e.touches[0],
        dx = p.clientX - s[0],
        dy = p.clientY - s[1];
      if (!drag && dy > 14 && dy > Math.abs(dx) * 1.5 && s[3] <= 0) drag = true;
      if (drag) {
        sh.style.transition = "none";
        sh.style.transform = "translateY(" + Math.max(0, dy) + "px)";
        shade.style.background = "rgba(15,16,30," + Math.max(0.05, 0.4 - dy / 900) + ")";
      }
    },
    { passive: true }
  );
  sh.addEventListener(
    "touchend",
    e => {
      if (!s) return;
      const p = e.changedTouches[0],
        dy = p.clientY - s[1];
      s = null;
      if (drag) {
        drag = false;
        if (dy > 90) {
          sh.style.transition = "transform .22s ease-in";
          sh.style.transform = "translateY(110%)";
          shade.style.transition = "background .22s";
          shade.style.background = "rgba(15,16,30,0)";
          setTimeout(() => {
            closeSheet();
            reset();
            shade.style.transition = "";
          }, 220);
        } else {
          sh.style.transition = "transform .3s cubic-bezier(.2,.8,.2,1)";
          sh.style.transform = "";
          shade.style.background = "";
          setTimeout(reset, 320);
        }
        return;
      }
    },
    { passive: true }
  );
  sh.addEventListener("touchcancel", () => {
    if (drag) {
      drag = false;
      reset();
    }
    s = null;
  });
})();
Object.assign(DICT, { Вчера: ["Yesterday", "Учора"], Завтра: ["Tomorrow", "Заўтра"] });
