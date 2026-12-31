import { T } from "../i18n";
import { native } from "../core/util";
import { changesWaiting, forgetUnsent, retry, saveState, setOnState, stopSync } from "../data/sync";
import { confirmBox, el, toast } from "../ui/dom";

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
        } catch (e: any) {
          toast(
            e?.status === 429
              ? T("Слишком много неверных кодов. Подождите и попробуйте ещё раз.")
              : T("Нет связи с телефоном")
          );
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
/* the page is left behind: the next person at this computer sees nothing */
let left = false;
async function leave() {
  try {
    await native.logout();
  } catch {
    // the session may still be open: say so rather than pretend
    return toast(T("Нет связи с телефоном"));
  }
  left = true;
  stopSync();
  forgetUnsent();
  /* a new document: the records leave the page's memory too */
  const bye = el(
    "p",
    { id: "pc-left", style: "margin:20vh auto;max-width:30em;padding:0 20px;text-align:center" },
    T("Вы вышли. Чтобы подключиться снова, включите связь с компьютером на телефоне.")
  ).outerHTML;
  const page = `<!doctype html><meta charset="utf-8"><title>Talers</title>${bye}`;
  location.replace(URL.createObjectURL(new Blob([page], { type: "text/html" })));
}
export function logout() {
  if (!changesWaiting()) return void leave();
  confirmBox(T("Не все изменения дошли до телефона и пропадут. Выйти?"), leave);
}
/* leaving with something that has not reached the phone */
window.addEventListener("beforeunload", e => {
  if (!left && changesWaiting()) e.preventDefault();
});
