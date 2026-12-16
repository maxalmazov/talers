import { late, provide } from "../late";
import { T } from "../i18n";
import { native } from "../core/util";
import { S, db } from "../core/model";
import { card, confirmBox, el, select, toast } from "../ui/dom";
import { save } from "../data/storage";
import { CHAT, MODELS, ask, clearChat, model } from "../data/assistant";

provide({
  get assistantSettings() {
    return assistantSettings;
  },
  get chatCard() {
    return chatCard;
  },
  get hasKey() {
    return hasKey;
  },
});

export const hasKey = () => !!(native && native.apiKeyHint && native.apiKeyHint());
export let chatDraft = "";
export function chatScreen(v) {
  if (!hasKey())
    v.append(
      card(
        el("h2", {}, T("Помощник Claude")),
        el(
          "small",
          { style: "display:block;margin-bottom:10px" },
          T("Чтобы спрашивать о своих финансах, добавьте ключ API.")
        ),
        el(
          "button",
          {
            class: "main",
            onclick: () => {
              S.tab = "settings";
              S.edited = "assistant";
              late.draw();
            },
          },
          T("Добавить ключ")
        )
      )
    );
  if (!CHAT.log.length)
    v.append(
      card(
        el(
          "small",
          {},
          T(
            "Вопрос, сведения о счетах, бюджете и нужные для ответа записи отправляются в Anthropic. Без вопроса ничего не отправляется."
          )
        ),
        el(
          "div",
          { class: "pills", style: "margin-top:10px" },
          ...[
            T("Сколько я потратил в этом месяце?"),
            T("На чём можно сэкономить?"),
            T("Как идёт бюджет?"),
          ].map(q =>
            el(
              "button",
              {
                class: "pill",
                disabled: !hasKey(),
                onclick: () => {
                  ask(q);
                  late.draw();
                },
              },
              q
            )
          )
        )
      )
    );
  v.append(
    el(
      "div",
      {},
      ...CHAT.log.map(m => el("div", { class: "bubble " + m.who }, m.text)),
      CHAT.busy ? el("div", { class: "bubble assistant" }, T("Думаю…")) : null
    )
  );
  if (!hasKey()) return;
  const input = el("input", { placeholder: T("Спросите о своих финансах"), maxLength: 2000 });
  input.value = chatDraft;
  input.oninput = () => (chatDraft = input.value);
  const send = () => {
    if (!input.value.trim() || CHAT.busy) return;
    ask(input.value);
    chatDraft = "";
    late.draw();
  };
  input.onkeydown = e => {
    if (e.key === "Enter") send();
  };
  v.append(
    el(
      "div",
      { class: "input-row chat-line" },
      input,
      el(
        "button",
        {
          type: "button",
          class: "sq send",
          ariaLabel: T("Отправить"),
          disabled: CHAT.busy,
          onclick: send,
        },
        "➤"
      )
    )
  );
  if (CHAT.log.length)
    v.append(
      el(
        "button",
        {
          class: "link",
          onclick: () => {
            clearChat();
            late.draw();
          },
        },
        T("Новый разговор")
      )
    );
  setTimeout(() => window.scrollTo(0, document.body.scrollHeight));
}
export const chatCard = () =>
  el(
    "div",
    {
      class: "card tap row",
      onclick: () => {
        S.tab = "chat";
        late.draw();
      },
    },
    el("div", { class: "ico" }, "💬"),
    el(
      "div",
      { class: "grow" },
      T("Спросить Claude"),
      el("small", {}, T("Вопросы о ваших расходах и бюджете"))
    ),
    el("small", {}, "›")
  );

/* key and model; the key goes straight to Android and is never read back */
export function assistantSettings(v) {
  const hint = native && native.apiKeyHint ? native.apiKeyHint() : "";
  const key = el("input", { type: "password", placeholder: "sk-ant-…", autocomplete: "off" });
  v.append(
    card(
      el("h2", {}, T("Ключ API Claude")),
      hint
        ? el(
            "div",
            { class: "row item" },
            el("div", { class: "grow" }, T("Ключ сохранён"), el("small", {}, "…" + hint)),
            el(
              "button",
              {
                class: "link",
                onclick: () =>
                  confirmBox(T("Удалить ключ?"), () => {
                    native.clearApiKey();
                    late.draw();
                  }),
              },
              T("Удалить")
            )
          )
        : null,
      key,
      el(
        "button",
        {
          class: "main",
          onclick: () => {
            const k = key.value.trim();
            if (!/^sk-ant-[\w-]{20,}$/.test(k))
              return toast(T("Это не похоже на ключ: он начинается с sk-ant-"));
            if (!native || !native.setApiKey) return toast(T("Только на телефоне"));
            key.value = "";
            toast(native.setApiKey(k) ? T("Ключ сохранён") : T("Не удалось сохранить данные"));
            late.draw();
          },
        },
        T("Сохранить ключ")
      ),
      el(
        "small",
        {},
        T(
          "Ключ создаётся на platform.claude.com. На телефоне он хранится зашифрованным. Запросы оплачиваются с вашего счёта API."
        )
      )
    )
  );
  v.append(
    card(
      el("small", {}, T("Модель")),
      select(model(), MODELS, m => {
        db.model = m;
        save();
      }),
      el("small", {}, T("Haiku дешевле всего, Opus самый сильный и дорогой."))
    )
  );
}
