import { late } from "../late";
import { T } from "../i18n";
import { EXP, INC } from "../core/util";
import { C, S, aname, cname, db, today } from "../core/model";
import { accIds } from "../core/period";
import { card, closeSheet, confirmBox, dateField, el, sheet } from "../ui/dom";
import { moved, sortRows } from "../ui/sortable";
import { save } from "../data/storage";
import { filters } from "./records";
import { setDrill } from "./stats-history";
import { draw_chart } from "./stats-draw";
import { CATALOG, chartInfo, chartRow, toggleFav } from "./stats-catalog";

export function statsScreen(v) {
  if (S.open === "budget_screen") return late.budgetScreen(v);
  if (S.open === "builder") return late.builder(v);
  db.favs = db.favs.filter(chartInfo);
  if (!S.open) {
    const titles = Object.fromEntries(late.LAYOUTS.stats[1]);
    const section = k => {
      const l = CATALOG[k],
        all = S.more === k;
      return card(
        el("h2", {}, titles[k]),
        ...(all ? l : l.slice(0, 3)).map(chartRow),
        el(
          "button",
          {
            class: "link",
            onclick: () => {
              S.more = all ? "" : k;
              late.draw();
            },
          },
          all ? T("Свернуть") : T("Ещё ") + (l.length - 3)
        )
      );
    };
    const render: any = {
      favs: () =>
        db.favs.length
          ? card(el("h2", {}, T("Избранное")), ...db.favs.map(chartInfo).map(chartRow))
          : null,
    };
    render.my = () =>
      card(
        el("h2", {}, T("Мои графики")),
        ...db.custom.map(g => chartRow(chartInfo(g.id))),
        el(
          "button",
          { class: "main", style: "margin:8px 0 0", onclick: () => late.openBuilder() },
          T("＋ Создать свой график")
        )
      );
    Object.keys(CATALOG).forEach(k => (render[k] = () => section(k)));
    v.append(
      el(
        "div",
        {
          class: "card tap row",
          onclick: () => {
            S.open = "budget_screen";
            S.mode = "month";
            late.draw();
          },
        },
        el("div", { class: "ico" }, "🎯"),
        el("div", { class: "grow" }, T("Бюджеты"), el("small", {}, T("Лимиты по категориям"))),
        el("small", {}, "›")
      )
    );
    return late.blocks(v, "stats", render);
  }
  if (S.chart.startsWith("c:")) {
    const g = db.custom.find(x => x.id === S.chart);
    if (!g) {
      S.open = "";
      return statsScreen(v);
    }
    v.append(
      el(
        "div",
        { class: "pills" },
        el("button", { class: "pill", onclick: () => late.openBuilder(g) }, T("✎ Изменить")),
        el(
          "button",
          {
            class: "pill",
            onclick: () => {
              confirmBox(T("Удалить этот график?"), () => {
                db.custom = db.custom.filter(x => x !== g);
                db.favs = db.favs.filter(x => x !== g.id);
                save();
                S.open = "";
                late.draw();
              });
            },
          },
          T("Удалить")
        )
      )
    );
    const body = el("div", { class: "card" });
    v.append(
      body,
      late.aboutChart(
        T("Ваш график. Считает: ") +
          late.DATAS[g.data].toLowerCase() +
          " (" +
          late.MEASURES[g.measure].toLowerCase() +
          ")" +
          T("; разбивка: ") +
          late.DIMS[g.group][0].toLowerCase() +
          ". " +
          T("Чем выше значение, тем больше вклад этой части.")
      )
    );
    return late.renderCustom(body, g);
  }
  const kind = S.kind === INC ? INC : EXP;
  if (S.cat && (!C[S.cat] || C[S.cat].type !== kind)) S.cat = "";
  const pill = (t, clear) => el("button", { class: "pill on", onclick: clear }, t + " ✕");
  v.append(
    el("small", { style: "display:block;margin-bottom:10px" }, chartInfo(S.chart)[3]),
    S.chart === "loan"
      ? ""
      : el(
          "div",
          { class: "pills" },
          el("button", { class: "pill", onclick: filters }, T("⚙ Фильтры")),
          el(
            "button",
            {
              class: "pill",
              onclick: () => {
                S.kind = kind === EXP ? INC : EXP;
                S.cat = "";
                setDrill("");
                late.draw();
              },
            },
            (kind === EXP ? T("Расходы") : T("Доходы")) + " ⇄"
          ),
          ...lookPills(S.chart),
          S.acc
            ? pill(accIds(S.acc).map(aname).join(", "), () => {
                S.acc = "";
                late.draw();
              })
            : null,
          S.cat
            ? pill(cname(S.cat), () => {
                S.cat = "";
                setDrill("");
                late.draw();
              })
            : null,
          S.nq
            ? pill("«" + S.nq + "»", () => {
                S.nq = "";
                late.draw();
              })
            : null
        )
  );
  const body = el("div", { class: "card" });
  v.append(body);
  draw_chart(body);
  if (late.CHART_INFO[S.chart]) v.append(late.aboutChart(T(late.CHART_INFO[S.chart])));
}
export function canPeriod() {
  return (
    (S.tab === "records" && S.sub !== "find") ||
    S.tab === "records" ||
    (S.tab === "stats" && !!S.open)
  );
}
/** Buttons over a ready chart that change its look: ring or circle, all parts or the main ones. */
export function lookPills(id: string) {
  const flip = (key: string, text: string) =>
      el(
        "button",
        {
          class: "pill",
          onclick: () => {
            if (db[key]) delete db[key];
            else db[key] = true;
            late.save();
            late.draw();
          },
        },
        text + " ⇄"
      ),
    out = [];
  if (id === "donut" || id === "accounts")
    out.push(flip("pieFull", db.pieFull ? T("Круг") : T("Кольцо")));
  if (["stack", "share", "acccat", "acctime", "wdcat"].includes(id))
    out.push(flip("joinSmall", db.joinSmall ? T("Главные и остальное") : T("Показаны все")));
  return out;
}

export function periodSheet() {
  if (
    (S.tab === "records" && (S.sub === "cal" || S.sub === "months")) ||
    S.open === "budget_screen"
  )
    return;
  const from = dateField(S.from),
    to = dateField(S.to);
  sheet(
    T("Период"),
    el(
      "div",
      { class: "pills" },
      ...[
        ["week", T("Неделя")],
        ["month", T("Месяц")],
        ["year", T("Год")],
        ["all", T("Всё время")],
      ].map(([m, n]) =>
        el(
          "button",
          {
            class: "pill" + (S.mode === m ? " on" : ""),
            onclick: () => {
              S.mode = m;
              S.anchor = today;
              closeSheet();
              late.draw();
            },
          },
          n
        )
      )
    ),
    el("small", {}, T("Свои даты")),
    from,
    to,
    el(
      "button",
      {
        class: "main",
        onclick: () => {
          S.from = from.value || S.from;
          S.to = to.value || S.to;
          S.mode = "custom";
          closeSheet();
          late.draw();
        },
      },
      T("Показать эти даты")
    )
  );
}
export function favSettings(v) {
  db.favs = db.favs.filter(chartInfo);
  const row = (id, extra?) => {
    const c = chartInfo(id),
      on = db.favs.includes(id);
    return el(
      "div",
      { class: "row item" },
      el("button", {
        class: "switch" + (on ? " on" : ""),
        ariaLabel: c[2],
        onclick: () => {
          if (!on) {
            const l = late.layout("home");
            l.find(x => x.id === "favs").on = true;
            late.setLayout("home", l);
          }
          toggleFav(id);
        },
      }),
      el("div", { class: "grow" }, c[1] + "  " + c[2]),
      ...(extra || [])
    );
  };
  const move = (i, d) => {
    [db.favs[i], db.favs[i + d]] = [db.favs[i + d], db.favs[i]];
    save();
    late.draw();
  };
  if (db.favs.length)
    v.append(
      card(
        el("h2", {}, T("Выбранные")),
        el(
          "small",
          { class: "plan-note" },
          T("Удерживайте строку и перетащите её или нажимайте стрелки.")
        ),
        ...sortRows(
          db.favs.map((id, i) =>
            row(id, [
              el("button", { class: "move", disabled: i === 0, onclick: () => move(i, -1) }, "↑"),
              el(
                "button",
                { class: "move", disabled: i === db.favs.length - 1, onclick: () => move(i, 1) },
                "↓"
              ),
            ])
          ),
          (from, to) => {
            db.favs = moved(db.favs, from, to);
            save();
            late.draw();
          }
        )
      )
    );
  const titles = Object.fromEntries(late.LAYOUTS.stats[1]),
    section = (t, ids) => {
      ids = ids.filter(id => !db.favs.includes(id));
      if (ids.length) v.append(card(el("h2", {}, t), ...ids.map(id => row(id))));
    };
  section(
    T("Мои графики"),
    db.custom.map(g => g.id)
  );
  for (const k in CATALOG)
    section(
      titles[k],
      CATALOG[k].map(c => c[0])
    );
}
/* ===== What every chart shows and how to read it [ru, en, be] ===== */
