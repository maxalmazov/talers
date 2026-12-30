import { late, provide } from "../late";
import { T } from "../i18n";
import { $, native, runWaiting } from "../core/util";
import { card, el, section, switchRow, toast } from "./dom";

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
/* Everything but the lock is shut: no focus, no touches, nothing for a screen reader. The class
   hides it as well, for a WebView too old to know "inert". */
let watch: MutationObserver | null = null;
function seal(on: boolean) {
  const shut = () => {
    for (const x of document.body.children as HTMLCollectionOf<HTMLElement>)
      if (x.id !== "lock") x.inert = on;
  };
  watch?.disconnect();
  watch = null;
  document.body.classList.toggle("locked", on);
  shut();
  if (!on) return;
  /* the side menu and its tab are added to the page later */
  watch = new MutationObserver(shut);
  watch.observe(document.body, { childList: true });
}
export function closeLock() {
  seal(false);
  $("lock").hidden = true;
  $("lock").replaceChildren();
  $("lock").dataset.mode = "";
}
/* the PIN, a finger or the phone's own lock was right: what waited for it runs */
function entered() {
  closeLock();
  runWaiting();
  dispatchEvent(new Event("unlocked"));
}
/* after unlocking, a computer connection that is still on takes the screen again */
export const unlocked = () => {
  entered();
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
  late.closeDrawer();
  $("toast").hidden = true;
  seal(true);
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
  /* open windows stay, with what is typed in them: the lock hides and shuts them */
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
/* the Android shell calls this when the app comes back from the background */
window.showLock = showLock;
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
          entered();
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
      return undefined;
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
          native.lockNow
            ? el(
                "button",
                { class: "main", style: "margin-top:8px", onclick: () => native.lockNow() },
                "🔒 " + T("Заблокировать сейчас")
              )
            : null,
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
