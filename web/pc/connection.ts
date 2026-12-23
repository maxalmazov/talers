import { T } from "../i18n";
import { native } from "../core/util";
import { changesWaiting, retry, saveState, setOnState } from "../data/sync";
import { el, toast } from "../ui/dom";

/*
 * What the user sees of the connection to the phone: a quiet word in the top bar while all is well, a
 * strip when it is not. The page stays usable: changes wait in it and go out by themselves.
 */
export const saveText = () =>
  ({
    saved: T("Сохранено"),
    saving: T("Сохранение…"),
    offline: T("Нет связи"),
    login: T("Нужен код"),
    error: T("Не сохранено"),
  })[saveState];

export const saveMark = el("span", { id: "pc-saved", role: "status" });

function strip(...nodes) {
  let s = document.getElementById("pc-link");
  if (!s) {
    s = el("div", { id: "pc-link", role: "alert" });
    document.body.append(s);
  }
  s.replaceChildren(...nodes);
}
const waits = () => (changesWaiting() ? " " + T("Изменения ждут отправки.") : "");
export function showState() {
  saveMark.textContent = saveText();
  saveMark.dataset.state = saveState;
  if (saveState === "saved" || saveState === "saving") {
    if (saveState === "saved") document.getElementById("pc-link")?.remove();
    return;
  }
  if (saveState === "login") {
    if (document.querySelector("#pc-link input")) return;
    const code = el("input", {
        inputMode: "numeric",
        maxLength: 6,
        placeholder: "000000",
        ariaLabel: T("Код доступа"),
        autocomplete: "off",
      }),
      enter = async () => {
        try {
          if (await native.login(code.value.trim())) return void retry();
          toast(T("Неверный код"));
        } catch {
          toast(T("Нет связи с телефоном"));
        }
        code.select();
      };
    code.onkeydown = e => {
      if (e.key === "Enter") void enter();
    };
    strip(
      el("span", {}, T("Введите код с экрана телефона, чтобы продолжить.") + waits()),
      code,
      el("button", { class: "main", onclick: enter }, T("Войти"))
    );
    return;
  }
  strip(
    el(
      "span",
      {},
      (saveState === "offline"
        ? T("Нет связи с телефоном. Можно продолжать работу, пока эта страница открыта.")
        : T("Телефон не смог сохранить изменения.")) + waits()
    ),
    el("button", { class: "main", onclick: () => retry() }, T("Повторить"))
  );
}
setOnState(showState);
showState();
/* leaving with something that has not reached the phone */
window.addEventListener("beforeunload", e => {
  if (changesWaiting()) e.preventDefault();
});
