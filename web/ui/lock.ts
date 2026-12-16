import { late, provide } from "../late";
import { DICT, T } from "../i18n";
import { $, native } from "../core/util";
import { card, closePop, closeSheet, el, section, switchRow, toast } from "./dom";

provide({
  get lockSection() {
    return lockSection;
  },
  get lockState() {
    return lockState;
  },
});

/* Entry by PIN or biometrics. Java keeps the PIN hash and counts wrong attempts. */
export const lockState = () =>
  native && native.lockStatus ? JSON.parse(native.lockStatus()) : null;
export let lockPromptDue = false;
export function closeLock() {
  $("lock").hidden = true;
  $("lock").replaceChildren();
  $("lock").dataset.mode = "";
}
/* after unlocking, a computer connection that is still on takes the screen again */
export const unlocked = () => {
  closeLock();
  window.pcResume?.();
};
/* full-screen keypad; done gets four digits and returns a message to stay, or nothing */
export function pinPad(
  mode,
  title,
  done,
  { cancel, bio, forgot } = {} as { cancel?: boolean; bio?: any; forgot?: any }
) {
  let pin = "";
  const box = $("lock"),
    head = el("h2", {}, title),
    dots = el("div", { class: "dots" }, ...[0, 1, 2, 3].map(() => el("i", {}))),
    note = el("small", { class: "lock-note" });
  const paint = () =>
    [...dots.children].forEach((d, i) => (d.className = i < pin.length ? "on" : ""));
  const press = k => {
    if (k === "⌫") pin = pin.slice(0, -1);
    else if (pin.length < 4) pin += k;
    paint();
    if (pin.length < 4) return;
    const entered = pin;
    pin = "";
    setTimeout(() => {
      paint();
      const message = done(entered);
      if (message) note.textContent = message;
    }, 80);
  };
  const key = k => el("button", { type: "button", onclick: () => press(k) }, k);
  if (document.activeElement) document.activeElement.blur();
  box.dataset.mode = mode;
  box.replaceChildren(
    head,
    dots,
    note,
    el(
      "div",
      { class: "pinpad" },
      ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(key),
      bio
        ? el(
            "button",
            { type: "button", class: "bio", ariaLabel: T("Биометрия"), onclick: bio },
            "👆"
          )
        : cancel
          ? el("button", { type: "button", class: "cancel", onclick: closeLock }, T("Отмена"))
          : el("span", {}),
      key("0"),
      key("⌫")
    ),
    ...(forgot
      ? [el("button", { type: "button", class: "forgot", onclick: forgot }, T("Забыли PIN?"))]
      : [])
  );
  box.hidden = false;
}
export const wrongPin = r =>
  r.startsWith("wait:")
    ? T("Слишком много попыток. Подождите, секунд: ") + r.slice(5)
    : T("Неверный PIN-код");
export function showLock(prompt) {
  const s = lockState();
  if (!s || !s.pin) return;
  closePop();
  closeSheet();
  const ask = () => native.lockPrompt(T("Вход в Talers"), T("Ввести PIN-код"));
  pinPad(
    "unlock",
    T("Введите PIN-код"),
    pin => {
      const r = native.lockUnlock(pin);
      if (r === "ok") return unlocked();
      return wrongPin(r);
    },
    {
      bio: s.bio ? ask : null,
      forgot: s.device
        ? () => native.lockRecover(T("Сброс PIN-кода"), T("Подтвердите блокировку телефона"))
        : null,
    }
  );
  lockPromptDue = s.bio && !prompt;
  if (s.bio && prompt) ask();
}
/* called when the app comes back to the screen */
window.lockResume = () => {
  if (lockPromptDue && $("lock").dataset.mode === "unlock") {
    lockPromptDue = false;
    native.lockPrompt(T("Вход в Talers"), T("Ввести PIN-код"));
  }
};
window.onBio = (ok, purpose) => {
  if (purpose === "unlock") {
    if (ok) unlocked();
    return;
  }
  if (ok) toast(T("Биометрия включена"));
  late.draw();
};
/* the phone's screen lock was confirmed: a new PIN is required at once */
window.onRecover = () => newPin("recover");
export function newPin(mode = "new") {
  const options = { cancel: mode === "new" };
  pinPad(
    mode,
    T("Придумайте PIN-код"),
    first => {
      pinPad(
        mode,
        T("Повторите PIN-код"),
        second => {
          if (second !== first) {
            newPin(mode);
            $("lock").querySelector(".lock-note").textContent = T("Не совпали, ещё раз");
            return;
          }
          native.lockSet(second);
          closeLock();
          late.draw();
          toast(T("Вход по PIN-коду включён"));
        },
        options
      );
    },
    options
  );
}
export const withPin = then =>
  pinPad(
    "check",
    T("Введите PIN-код"),
    pin => {
      const r = native.lockCheck(pin);
      if (r !== "ok") return wrongPin(r);
      closeLock();
      then(pin);
    },
    { cancel: true }
  );
export function lockSection(v) {
  const s = lockState();
  if (!s) return;
  v.append(
    section(T("Защита")),
    s.pin
      ? card(
          s.canBio
            ? switchRow(
                T("Отпечаток или лицо"),
                T("PIN-код остаётся запасным способом"),
                s.bio,
                on => native.lockBio(on, T("Подтвердите биометрию"), T("Отмена"))
              )
            : el("small", {}, T("Биометрия на этом телефоне недоступна.")),
          el(
            "button",
            { class: "sec", style: "margin-top:8px", onclick: () => withPin(() => newPin()) },
            T("Сменить PIN-код")
          ),
          el(
            "button",
            {
              class: "sec out",
              onclick: () =>
                withPin(pin => {
                  native.lockRemove(pin);
                  late.draw();
                }),
            },
            T("Отключить защиту")
          )
        )
      : card(
          el(
            "small",
            { style: "display:block;margin-bottom:10px" },
            T(
              "Приложение будет спрашивать PIN-код при каждом входе. Забытый PIN можно сбросить, подтвердив блокировку телефона; без неё восстановить нельзя."
            )
          ),
          el("button", { class: "main", onclick: () => newPin() }, T("Включить вход по PIN-коду"))
        )
  );
}
Object.assign(DICT, {
  Защита: ["Security", "Абарона"],
  Биометрия: ["Biometrics", "Біяметрыя"],
  "Слишком много попыток. Подождите, секунд: ": [
    "Too many attempts. Wait, seconds: ",
    "Занадта шмат спроб. Пачакайце, секунд: ",
  ],
  "Неверный PIN-код": ["Wrong PIN", "Няправільны PIN-код"],
  "Вход в Talers": ["Unlock Talers", "Уваход у Talers"],
  "Ввести PIN-код": ["Use PIN", "Увесці PIN-код"],
  "Введите PIN-код": ["Enter PIN", "Увядзіце PIN-код"],
  "Биометрия включена": ["Biometrics on", "Біяметрыя ўключана"],
  "Придумайте PIN-код": ["Choose a PIN", "Прыдумайце PIN-код"],
  "Повторите PIN-код": ["Repeat the PIN", "Паўтарыце PIN-код"],
  "Не совпали, ещё раз": ["They differ, try again", "Не супалі, яшчэ раз"],
  "Вход по PIN-коду включён": ["PIN entry is on", "Уваход па PIN-кодзе ўключаны"],
  "Отпечаток или лицо": ["Fingerprint or face", "Адбітак або твар"],
  "PIN-код остаётся запасным способом": [
    "The PIN stays as a fallback",
    "PIN-код застаецца запасным спосабам",
  ],
  "Подтвердите биометрию": ["Confirm biometrics", "Пацвердзіце біяметрыю"],
  "Биометрия на этом телефоне недоступна.": [
    "Biometrics are not available on this phone.",
    "Біяметрыя на гэтым тэлефоне недаступная.",
  ],
  "Сменить PIN-код": ["Change PIN", "Змяніць PIN-код"],
  "Отключить защиту": ["Turn protection off", "Адключыць абарону"],
  "Приложение будет спрашивать PIN-код при каждом входе. Забытый PIN можно сбросить, подтвердив блокировку телефона; без неё восстановить нельзя.":
    [
      "The app will ask for the PIN each time. A forgotten PIN can be reset by confirming the phone's screen lock; without one it cannot be recovered.",
      "Праграма будзе пытацца PIN-код пры кожным уваходзе. Забыты PIN можна скінуць, пацвердзіўшы блакіроўку тэлефона; без яе аднавіць нельга.",
    ],
  "Включить вход по PIN-коду": ["Turn on PIN entry", "Уключыць уваход па PIN-кодзе"],
  Подкатегория: ["Subcategory", "Падкатэгорыя"],
  Новая: ["New", "Новая"],
});
Object.assign(DICT, {
  "Показать суммы": ["Show amounts", "Паказаць сумы"],
  "Скрыть суммы": ["Hide amounts", "Схаваць сумы"],
});
Object.assign(DICT, {
  "Забыли PIN?": ["Forgot PIN?", "Забылі PIN?"],
  "Сброс PIN-кода": ["Reset PIN", "Скід PIN-кода"],
  "Подтвердите блокировку телефона": [
    "Confirm your screen lock",
    "Пацвердзіце блакіроўку тэлефона",
  ],
});
