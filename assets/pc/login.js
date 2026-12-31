if (location.search === "?wrong") document.getElementById("bad").hidden = false;
if (location.search === "?wait") document.getElementById("wait").hidden = false;
// the phone says which language the app speaks
const texts = {
  en: [
    "Enter the code from the phone's screen. It changes after every login.",
    "Wrong code",
    "Too many wrong codes. Wait and enter the code again.",
    "Log in",
  ],
  be: [
    "Увядзіце код з экрана тэлефона. Пасля кожнага ўваходу код мяняецца.",
    "Няправільны код",
    "Занадта шмат няправільных кодаў. Пачакайце і ўвядзіце код яшчэ раз.",
    "Увайсці",
  ],
}[document.documentElement.lang];
if (texts)
  ["p:not([id])", "#bad", "#wait", "button"].forEach(
    (where, i) => (document.querySelector(where).textContent = texts[i])
  );
