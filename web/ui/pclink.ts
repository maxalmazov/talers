import { provide } from "../late";
import { DICT, T } from "../i18n";
import { $, native } from "../core/util";
import { card, el, notify, section } from "./dom";
import { lockState } from "./lock";

provide({
  get pcSection() {
    return pcSection;
  },
});

/* The phone's side of working from a computer: the screen with the address and the code. */
window.onPc = (url, code) => {
  if (!url) return notify(T("Нет сети Wi-Fi. Подключите телефон и компьютер к одной сети."));
  if (document.activeElement) document.activeElement.blur();
  const box = $("lock");
  box.dataset.mode = "pc";
  box.replaceChildren(
    el("h2", {}, T("Откройте на компьютере")),
    el("div", { class: "pc-url" }, url),
    el("small", {}, T("Код доступа")),
    el("div", { class: "pc-code" }, code),
    el(
      "p",
      { class: "lock-note pc-note" },
      T(
        "Экран можно выключить, а приложение свернуть: связь останется, пока вы не отключите её здесь или в уведомлении. Только в домашней сети: соединение не шифруется."
      )
    ),
    el(
      "button",
      { type: "button", class: "main", onclick: () => native.pcStop() },
      T("Отключить компьютер")
    )
  );
  box.hidden = false;
};
/* the connection lives on in the background: show it again after the app was reopened or unlocked */
window.pcResume = () => {
  const s = native && native.pcStatus ? native.pcStatus() : "",
    l = lockState();
  if (s && !(l && l.locked)) {
    const p = JSON.parse(s);
    window.onPc?.(p.url, p.code);
  }
};
export const pcStart = () =>
  native.pcStart(
    T("Компьютер подключён"),
    T("Связь работает, пока вы её не отключите"),
    T("Отключить")
  );
export function pcSection(v) {
  if (!native || !native.pcStart) return;
  v.append(
    section(T("Компьютер")),
    card(
      el(
        "small",
        { style: "display:block;margin-bottom:10px" },
        T("Все записи и графики в браузере компьютера, по Wi-Fi.")
      ),
      el("button", { class: "main", onclick: pcStart }, "💻 " + T("Подключить компьютер"))
    )
  );
}
Object.assign(DICT, {
  "Нет сети Wi-Fi. Подключите телефон и компьютер к одной сети.": [
    "No Wi-Fi. Connect the phone and the computer to the same network.",
    "Няма сеткі Wi-Fi. Падключыце тэлефон і камп'ютар да адной сеткі.",
  ],
  "Откройте на компьютере": ["Open on your computer", "Адкрыйце на камп'ютары"],
  "Код доступа": ["Access code", "Код доступу"],
  "Экран можно выключить, а приложение свернуть: связь останется, пока вы не отключите её здесь или в уведомлении. Только в домашней сети: соединение не шифруется.":
    [
      "You can turn the screen off or leave the app: the link stays until you disconnect it here or in the notification. Home networks only: the connection is not encrypted.",
      "Экран можна выключыць, а праграму згарнуць: сувязь застанецца, пакуль вы не адключыце яе тут або ў апавяшчэнні. Толькі ў хатняй сетцы: злучэнне не шыфруецца.",
    ],
  "Компьютер подключён": ["Computer connected", "Камп'ютар падключаны"],
  "Связь работает, пока вы её не отключите": [
    "The link works until you turn it off",
    "Сувязь працуе, пакуль вы яе не адключыце",
  ],
  Отключить: ["Disconnect", "Адключыць"],
  "Отключить компьютер": ["Disconnect the computer", "Адключыць камп'ютар"],
  Компьютер: ["Computer", "Камп'ютар"],
  "Все записи и графики в браузере компьютера, по Wi-Fi.": [
    "All records and charts in your computer's browser, over Wi-Fi.",
    "Усе запісы і графікі ў браўзеры камп'ютара, па Wi-Fi.",
  ],
  "Подключить компьютер": ["Connect a computer", "Падключыць камп'ютар"],
});
