import { provide } from "../late";
import { T } from "../i18n";
import { $, native } from "../core/util";
import { db } from "../core/model";
import { save } from "../data/storage";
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
interface Link {
  url: string;
  code: string;
  /** with encryption: the plain address of the page about the certificate, and its fingerprints */
  first?: string;
  sha1?: string;
  sha256?: string;
}
const status = (): Link | null => {
  const s = native?.pcStatus ? native.pcStatus() : "";
  return s ? JSON.parse(s) : null;
};
function addressSheet({ url, code, first, sha1, sha256 }: Link) {
  sheet(
    T("Откройте на компьютере"),
    el("div", { class: "pc-url" }, url),
    el("small", { class: "pc-label" }, T("Код доступа")),
    el("div", { class: "pc-code" }, code),
    first
      ? el(
          "details",
          { class: "pc-cert" },
          el("summary", {}, T("Первый раз на этом компьютере")),
          el(
            "p",
            { class: "plan-note" },
            T(
              "Откройте на компьютере адрес ниже и установите сертификат телефона, там есть подсказка. Тогда браузер не будет предупреждать. Перед установкой сравните отпечаток."
            )
          ),
          el("div", { class: "pc-url" }, first),
          el("small", { class: "pc-label" }, "SHA-1"),
          el("div", { class: "pc-print" }, sha1),
          el("small", { class: "pc-label" }, "SHA-256"),
          el("div", { class: "pc-print" }, sha256)
        )
      : null,
    el(
      "p",
      { class: "plan-note" },
      T(
        "Телефоном можно пользоваться как обычно: записи появляются на обоих устройствах сами. Код действует один раз. Связь отключается здесь, в уведомлении, кнопкой «Выйти» на компьютере или сама, если на нём полчаса ничего не делать."
      )
    ),
    el(
      "p",
      { class: "plan-note" },
      T("Пока компьютер подключён, PIN-код при возврате в приложение не спрашивается.") +
        " " +
        (first
          ? T("Соединение зашифровано.")
          : T("Только в домашней сети: соединение не шифруется."))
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
  if (!url && code === "tls")
    return notify(
      T(
        "Не удалось создать сертификат для защищённого соединения. Его можно выключить в настройках компьютера."
      )
    );
  if (!url) return notify(T("Нет сети Wi-Fi. Подключите телефон и компьютер к одной сети."));
  if (document.activeElement) (document.activeElement as HTMLElement).blur();
  syncShown();
  addressSheet(status() || { url, code });
};
/* the app was opened, unlocked or asked to connect again while the connection is on */
window.pcResume = (show = false) => {
  syncShown();
  const p = status();
  if (p && show) addressSheet(p);
};
/* a computer has just come in: the code shown is used up */
window.onPcLogin = () => {
  toast(T("Выполнен вход с компьютера"));
  const p = status();
  if (p && !$("sheet").hidden && $("sheet").querySelector(".pc-code")) addressSheet(p);
};
/* the connection ended: here, from the notification, by the computer, after five wrong codes or idle */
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
              onclick: () => addressSheet(status() || p),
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
    T("Отключится сама, если на компьютере полчаса ничего не делать"),
    T("Отключить"),
    T("Вход с компьютера в"),
    !db.pcPlain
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
            { class: "main", onclick: () => addressSheet(status() || p) },
            "💻 " + T("Адрес и код")
          )
        : el("button", { class: "main", onclick: pcStart }, "💻 " + T("Подключить компьютер")),
      p
        ? el(
            "button",
            { class: "sec out", onclick: () => native.pcStop() },
            T("Отключить компьютер")
          )
        : el(
            "label",
            { class: "check" },
            el("input", {
              type: "checkbox",
              checked: !db.pcPlain,
              onchange: e => {
                if (e.target.checked) delete db.pcPlain;
                else db.pcPlain = true;
                save();
              },
            }),
            T("Защищённое соединение (HTTPS)")
          ),
      p
        ? null
        : el(
            "small",
            { class: "plan-note" },
            T(
              "Всё между телефоном и компьютером шифруется. На компьютер один раз ставится сертификат телефона, иначе браузер предупреждает."
            )
          )
    )
  );
}
startSync();
