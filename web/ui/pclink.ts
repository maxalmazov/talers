import { provide } from "../late";
import { T } from "../i18n";
import { $, native } from "../core/util";
import { db } from "../core/model";
import { startSync, syncNow } from "../data/sync";
import { card, closeSheet, el, notify, section, sheet, toast } from "./dom";
import { showConflicts } from "./conflicts";

provide({
  get pcSection() {
    return pcSection;
  },
  get syncShown() {
    return syncShown;
  },
});

/*
 * The phone's side of working from a computer. The connection lives in the background (PcService);
 * the phone stays usable: the address is in an ordinary window, a small mark in the title bar says
 * that a computer is connected, and what is changed there appears here by itself (data/sync.ts).
 */
const status = (): { url: string; code: string } | null => {
  const s = native?.pcStatus ? native.pcStatus() : "";
  return s ? JSON.parse(s) : null;
};
function addressSheet(url: string, code: string) {
  sheet(
    T("Откройте на компьютере"),
    el("div", { class: "pc-url" }, url),
    el("small", { class: "pc-label" }, T("Код доступа")),
    el("div", { class: "pc-code" }, code),
    el(
      "p",
      { class: "plan-note" },
      T(
        "Телефоном можно пользоваться как обычно: записи появляются на обоих устройствах сами. Связь останется, пока вы не отключите её здесь или в уведомлении."
      )
    ),
    el(
      "p",
      { class: "plan-note" },
      T(
        "Пока компьютер подключён, PIN-код при возврате в приложение не спрашивается. Только в домашней сети: соединение не шифруется."
      )
    ),
    el("button", { type: "button", class: "main", onclick: closeSheet }, T("Продолжить здесь")),
    el(
      "button",
      {
        type: "button",
        class: "sec out",
        onclick: () => {
          closeSheet();
          native.pcStop();
        },
      },
      T("Отключить компьютер")
    )
  );
}
window.onPc = (url, code) => {
  if (!url) return notify(T("Нет сети Wi-Fi. Подключите телефон и компьютер к одной сети."));
  if (document.activeElement) (document.activeElement as HTMLElement).blur();
  syncShown();
  addressSheet(url, code);
};
/* the app was opened, unlocked or asked to connect again while the connection is on */
window.pcResume = (show = false) => {
  syncShown();
  const p = status();
  if (p && show) addressSheet(p.url, p.code);
};
/* the connection was ended here, from the notification or after five wrong codes */
window.pcEnded = () => {
  syncNow();
  syncShown();
  toast(T("Компьютер отключён"));
};
/** The marks in the title bar: a computer is connected, changes wait for a choice. */
export function syncShown() {
  let box = document.getElementById("links");
  if (!box) {
    box = el("div", { id: "links" });
    $("title").after(box);
  }
  const p = window.PC ? null : status(),
    n = (db?.conflicts || []).length;
  box.replaceChildren(
    ...[
      n
        ? el(
            "button",
            {
              class: "icon clash-mark",
              title: T("Выберите версию"),
              ariaLabel: T("Изменено на двух устройствах: {n}", { n }),
              onclick: showConflicts,
            },
            "⚠ " + n
          )
        : null,
      p
        ? el(
            "button",
            {
              class: "icon pc-mark",
              ariaLabel: T("Компьютер подключён"),
              onclick: () => addressSheet(p.url, p.code),
            },
            "💻"
          )
        : null,
    ].filter((x): x is HTMLElement => !!x)
  );
}
export const pcStart = () =>
  native.pcStart(
    T("Компьютер подключён"),
    T("Связь работает, пока вы её не отключите"),
    T("Отключить")
  );
export function pcSection(v) {
  if (!native || !native.pcStart) return;
  const p = status();
  v.append(
    section(T("Компьютер")),
    card(
      el(
        "small",
        { style: "display:block;margin-bottom:10px" },
        T("Все записи и графики в браузере компьютера, по Wi-Fi.")
      ),
      p
        ? el(
            "button",
            { class: "main", onclick: () => addressSheet(p.url, p.code) },
            "💻 " + T("Адрес и код")
          )
        : el("button", { class: "main", onclick: pcStart }, "💻 " + T("Подключить компьютер")),
      p
        ? el(
            "button",
            { class: "sec out", onclick: () => native.pcStop() },
            T("Отключить компьютер")
          )
        : null
    )
  );
}
startSync();
