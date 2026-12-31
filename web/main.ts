import { late, provide } from "./late";
import { T } from "./i18n";
import { $, EXP, MONTHS, isLocked, native, ru, whenUnlocked, zoomed } from "./core/util";
import { S, amountsHidden, db, index, setDb, splitParents, refreshDay } from "./core/model";
import { pkey, range, shiftAnchor, startDay } from "./core/period";
import { closePop, dismissSheet, icon, slideIn, toast, unlessChanged } from "./ui/dom";
import { formChanged, keepDraft, restoreDraft } from "./screens/entry";
import { applyTheme } from "./ui/theme";
import { ensureCurrencies } from "./core/currency";
import { showDamaged } from "./screens/damaged";
import { legacyJson, load, save, storageBroken } from "./data/storage";
import { adoptDetails } from "./data/moneymanager";
import { home } from "./screens/home";
import { closeBalanceTip } from "./screens/records-calendar";
import { marksScreen, records } from "./screens/records";
import { addScreen } from "./screens/entry";
import { accountsScreen } from "./screens/accounts";
import { chart, drill, setChart, setDrill } from "./screens/stats-history";
import { chartName, toggleFav } from "./screens/stats-catalog";
import { canPeriod, periodSheet, statsScreen } from "./screens/stats";
import { LAYOUTS, settings } from "./screens/settings";
import { chatScreen } from "./screens/chat";
import { closeLock, showLock } from "./ui/lock";
import { syncNow } from "./data/sync";
import { navBar } from "./ui/nav";

provide({
  get draw() {
    return draw;
  },
});

/* Shell */
export const TABS: Record<string, any[]> = {
  home: [T("Главная"), "home"],
  records: [T("Записи"), "list"],
  add: ["", "plus"],
  stats: [T("Графики"), "chart"],
  accounts: [T("Счета"), "wallet"],
  payments: [T("Платежи"), "cal"],
  goals: [T("Цели"), "target"],
  loans: [T("Кредиты"), "loan"],
};
export const SCREENS: Record<string, (v: HTMLElement) => void> = {
  home,
  records,
  stats: statsScreen,
  accounts: accountsScreen,
  add: addScreen,
  settings,
  chat: chatScreen,
  marks: marksScreen,
  payments: v => late.paymentsScreen(v),
  goals: v => late.goalsScreen(v),
  loans: v => late.loansScreen(v),
};
export function draw() {
  if (chart) {
    chart.destroy();
    setChart(null);
  }
  late.dropLoanCharts();
  const back = track();
  if (!(S.tab === "records" && S.sub === "cal")) S.balTip = false;
  const view = [S.tab, S.sub, S.open, S.edited].join(),
    y = window.scrollY,
    same = (draw as any).view === view;
  (draw as any).view = view;
  if (S.tab === "records" && S.sub === "cal") S.mode = "month";
  if (S.tab === "records" && S.sub === "months") S.mode = "year";
  if (S.open === "budget_screen") S.mode = "month";
  $("period").hidden = !canPeriod();
  const r = range(),
    mk = pkey(S.anchor),
    short_ = d => ru(d).slice(0, 5);
  $("plabel").textContent =
    S.mode === "month"
      ? MONTHS[+mk.slice(5) - 1] +
        " " +
        mk.slice(0, 4) +
        (startDay() > 1 ? " · " + short_(r[0]) + "–" + short_(r[1]) : "")
      : S.mode === "year"
        ? mk.slice(0, 4)
        : S.mode === "all"
          ? T("Всё время")
          : ru(r[0]).slice(0, 5) + " – " + ru(r[1]);
  $("prev").style.visibility = $("next").style.visibility = ["week", "month", "year"].includes(
    S.mode
  )
    ? ""
    : "hidden";
  const inner =
    S.tab === "add" ||
    S.tab === "marks" ||
    S.tab === "chat" ||
    S.tab === "settings" ||
    S.tab === "goals" ||
    S.tab === "loans" ||
    (S.tab === "stats" && !!S.open);
  $("back").hidden = !(inner || (HIST.length && S.tab === "records" && S.acc));
  $("back").replaceChildren(icon("back"));
  $("title").textContent =
    S.tab === "add"
      ? S.edit
        ? T("Запись")
        : T("Новая запись")
      : S.tab === "marks"
        ? T("Закладки")
        : S.tab === "chat"
          ? T("Помощник")
          : S.tab === "settings"
            ? S.edited === "cats"
              ? T("Категории")
              : S.edited === "favs"
                ? T("Графики на главной")
                : S.edited === "swipe"
                  ? T("Свайпы по записям")
                  : S.edited === "accs"
                    ? T("Счета и их настройки")
                    : S.edited === "capital"
                      ? T("Капитал")
                      : S.edited === "rates"
                        ? T("Курсы для пересчёта")
                        : S.edited === "curs"
                          ? T("Валюты")
                          : S.edited === "design"
                            ? T("Оформление")
                            : S.edited === "about"
                              ? T("О приложении")
                              : S.edited === "reset"
                                ? T("Сброс")
                                : S.edited === "general"
                                  ? T("Основные")
                                  : S.edited === "calendar"
                                    ? T("Календарь")
                                    : S.edited === "backup"
                                      ? T("Резервные копии")
                                      : S.edited === "lock"
                                        ? T("Защита входа")
                                        : S.edited === "drive"
                                          ? T("Google Диск")
                                          : S.edited === "pc"
                                            ? T("Компьютер")
                                            : S.edited === "navbar"
                                              ? T("Нижнее меню")
                                              : S.edited === "assistant"
                                                ? T("Помощник Claude")
                                                : S.edited
                                                  ? LAYOUTS[S.edited][0]
                                                  : T("Настройки")
            : S.tab === "stats" && S.open
              ? S.open === "budget_screen"
                ? T("Бюджеты")
                : S.open === "builder"
                  ? T("Конструктор")
                  : chartName(S.chart)
              : S.tab === "goals" && S.goal
                ? late.goalName(S.goal)
                : S.tab === "loans" && S.loan
                  ? late.loanName(S.loan)
                  : TABS[S.tab][0];
  const act = $("action"),
    fav = S.tab === "stats" && S.open && S.open !== "budget_screen" && S.open !== "builder";
  act.hidden = !fav;
  if (fav) {
    act.replaceChildren(icon("star"));
    act.setAttribute("aria-label", T("В избранное"));
    const on = db.favs.includes(S.chart);
    act.style.color = on ? "#f2a93b" : "";
    act.querySelector("svg").style.fill = on ? "currentColor" : "none";
    act.onclick = () => {
      toggleFav(S.chart);
      toast(db.favs.includes(S.chart) ? T("Добавлено в избранное") : T("Убрано из избранного"));
    };
  }
  const gear = $("gear");
  gear.hidden = ["add", "settings", "chat"].includes(S.tab);
  gear.replaceChildren(icon("gear"));
  gear.setAttribute("aria-label", T("Настройки"));
  gear.onclick = () => {
    S.tab = "settings";
    S.edited = "";
    draw();
  };
  const eye = $("eye"),
    masked = !!db.hide;
  eye.hidden = ["add", "settings", "chat"].includes(S.tab);
  eye.replaceChildren(icon(masked ? "eyeOff" : "eye"));
  eye.setAttribute("aria-label", masked ? T("Показать суммы") : T("Скрыть суммы"));
  eye.onclick = () => {
    db.hide = !db.hide;
    save();
    /* the reminders carry sums only while these are shown */
    late.syncReminders();
    draw();
  };
  $("tabs").hidden = S.tab === "add";
  navBar();
  const v = $("view");
  v.style.minHeight = v.offsetHeight + "px";
  v.replaceChildren();
  SCREENS[S.tab](v);
  v.style.minHeight = "";
  v.classList.remove("enter");
  if (!same) {
    void v.offsetWidth;
    v.classList.add("enter");
  }
  window.scrollTo(0, same ? y : (back ?? 0));
  (draw as any).snap = snap();
  keepDraft();
}
/* Android back button; false means "leave the app" */
$("back").onclick = goBack;
$("plabel").onclick = periodSheet;
$("prev").onclick = () => {
  S.anchor = shiftAnchor(-1);
  draw();
};
$("next").onclick = () => {
  S.anchor = shiftAnchor(1);
  draw();
};
export let touch = null;
document.addEventListener("contextmenu", e => {
  const r = e.target.closest(".row.tap");
  if (r && !e.target.closest("button,input,[data-widget]")) {
    e.preventDefault();
    r.click();
  }
});
document.addEventListener(
  "touchstart",
  e => {
    const p = e.touches[0];
    touch =
      e.touches.length > 1 ||
      zoomed() ||
      e.target.closest(".heat,canvas,input,select,#shade,#pop,.swipe,nav,.cal")
        ? null
        : [p.clientX, p.clientY];
  },
  { passive: true }
);
document.addEventListener("touchend", e => {
  if (!touch || $("period").hidden || !["week", "month", "year"].includes(S.mode)) return;
  const p = e.changedTouches[0],
    dx = p.clientX - touch[0],
    dy = p.clientY - touch[1];
  if (Math.abs(dx) > 80 && Math.abs(dy) < 40) {
    S.anchor = shiftAnchor(dx < 0 ? 1 : -1);
    draw();
    slideIn($("view"), dx < 0 ? 1 : -1);
  }
});
/* screen history for the back button */
export const HIST = [];
export let goingBack = false;
export const snap = () => ({
  tab: S.tab,
  sub: S.sub,
  open: S.open,
  edited: S.edited,
  chart: S.chart,
  mode: S.mode,
  anchor: S.anchor,
  from: S.from,
  to: S.to,
  acc: S.acc,
  cat: S.cat,
  nq: S.nq,
  kind: S.kind,
  q: S.q,
  shown: S.shown,
  more: S.more,
  day: S.day,
  goal: S.goal,
  loan: S.loan,
  drill,
});
export const navKey = s =>
  [
    s.tab,
    s.tab === "stats" ? s.open : "",
    s.tab === "stats" && s.open && s.open !== "budget_screen" && s.open !== "builder"
      ? s.chart
      : "",
    s.tab === "stats" && s.open ? s.drill : "",
    s.tab === "settings" ? s.edited : "",
    s.tab === "goals" ? s.goal || "" : "",
    s.tab === "loans" ? s.loan || "" : "",
  ].join("|");
export function track(): number | undefined {
  const prev = (draw as any).snap,
    now = snap();
  if (!prev || goingBack || navKey(prev) === navKey(now)) return undefined;
  const i = HIST.findIndex(h => navKey(h) === navKey(now));
  if (i >= 0) {
    const left = HIST[i];
    HIST.length = i;
    /* a form that was saved or deleted: the list it was opened from stays where it was */
    if (prev.tab === "add" && ["tab", "sub", "open", "edited"].every(k => left[k] === now[k]))
      return left.y as number;
  } else if (prev.tab !== "add" && !(prev.tab === "stats" && prev.open === "builder"))
    HIST.push({ ...prev, y: window.scrollY });
  return undefined;
}
export function goBack() {
  if (late.closeDrawer()) return true;
  if (!$("lock").hidden) {
    if (["unlock", "recover"].includes($("lock").dataset.mode)) return false;
    closeLock();
    return true;
  }
  if (!$("pop").hidden) {
    closePop();
    return true;
  }
  if (!$("shade").hidden) {
    dismissSheet();
    return true;
  }
  if (S.balTip) {
    closeBalanceTip();
    return true;
  }
  if (formChanged()) {
    unlessChanged(true, () => {
      S.form = { type: EXP };
      goBack();
    });
    return true;
  }
  let h = HIST.pop();
  if (!h) {
    if (S.tab === "home") return false;
    h = { tab: "home", open: "", edited: "", y: 0 };
  }
  if (S.tab === "add") {
    S.edit = null;
    S.form = { type: EXP };
  }
  const { y, drill: d, ...state } = h;
  Object.assign(S, state);
  setDrill(d || "");
  goingBack = true;
  draw();
  goingBack = false;
  window.scrollTo(0, y || 0);
  return true;
}
window.goBack = goBack; // the Android shell calls this on the Back button
/* The lock screen takes the colors of the records' settings before the records may be read. */
function dressLock() {
  try {
    const look = JSON.parse(native.look?.() || "{}"),
      d: any = {};
    for (const k in look) d[k] = JSON.parse(look[k]);
    setDb(d);
    applyTheme();
  } catch {
    // the lock in the default colors
  }
  setDb(undefined);
}
function start() {
  load();
  /* nothing is filled in or written over records that could not be read */
  if (storageBroken && native) {
    applyTheme();
    showDamaged();
    return;
  }
  db.budgets ??= {};
  db.favs ??= ["donut", "flow", "balance"];
  db.custom ??= [];
  index();
  if (splitParents()) save();
  index();
  ensureCurrencies();
  save();
  adoptDetails();
  restoreDraft();
  /* photos no record refers to any more; never for an empty database, which may have lost them */
  if (native && native.prunePhotos && !storageBroken && !legacyJson && db.tx.length)
    native.prunePhotos(
      JSON.stringify([...db.tx.flatMap(x => x.photos || []), ...(S.form?.photos || [])])
    );
  applyTheme();
  draw();
  window.pcResume?.();
  /* reminders of recurring payments: notifications on the phone, a notice on the computer */
  late.syncReminders();
  if (window.PC) late.computerReminder();
}
/* midnight passed while the app was open, or before it was looked at again */
function newDay() {
  if (!db || isLocked() || !refreshDay()) return;
  dispatchEvent(new Event("newday"));
  /* what is being typed in the settings and the chat is not drawn over */
  if (S.tab !== "settings" && S.tab !== "chat") draw();
  late.syncReminders();
  if (window.PC) late.computerReminder();
}
setInterval(newDay, 30_000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") newDay();
});
addEventListener("focus", newDay);
/* what was put off while the app was locked */
function catchUp() {
  if (!db) return;
  newDay();
  syncNow();
  save();
  late.syncReminders();
}
/* the lock comes first: it must be up even when the records cannot be read or drawn */
if (isLocked()) {
  dressLock();
  showLock(true);
}
addEventListener("unlocked", catchUp);
/* the records are read after the PIN */
whenUnlocked(start);
/* a value axis would give the hidden amounts away */
Chart.register({
  id: "hideAmounts",
  beforeLayout(c) {
    for (const s of Object.values(c.scales) as any[])
      if (s.type === "linear" || s.type === "radialLinear")
        s.options.ticks.display = !amountsHidden();
  },
});

export function setDraw(value: typeof draw) {
  // @ts-expect-error -- the computer page replaces this function
  draw = value;
}
