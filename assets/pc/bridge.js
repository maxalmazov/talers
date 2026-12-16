"use strict";
/* window.Store for a browser on a computer: the same calls, answered by the phone over HTTP. */
window.PC = true;
(() => {
  const page = String(Math.random()).slice(2);
  const lost = () => {
    if (document.getElementById("pc-lost")) return;
    const d = document.createElement("div");
    d.id = "pc-lost";
    d.textContent =
      "Связь с телефоном прервана. Откройте на телефоне «Настройки → Подключить компьютер» и обновите страницу.";
    document.body.append(d);
  };
  const check = (status, text) => {
    if (status !== 200) {
      if (status === 401 || status === 409 || !status) lost();
      throw new Error(text || "HTTP " + status);
    }
    return JSON.parse(text).r;
  };
  /* the app reads and writes its data synchronously, as it does on the phone */
  const call = (m, ...a) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api", false);
    x.setRequestHeader("X-Talers", "1");
    x.setRequestHeader("X-Page", page);
    try {
      x.send(JSON.stringify({ m, a }));
    } catch (e) {
      lost();
      throw e;
    }
    return check(x.status, x.responseText);
  };
  const post = async (url, body) => {
    let r;
    try {
      r = await fetch(url, { method: "POST", headers: { "X-Talers": "1", "X-Page": page }, body });
    } catch (e) {
      lost();
      throw e;
    }
    return check(r.status, await r.text());
  };
  const later = (m, ...a) => post("/api", JSON.stringify({ m, a }));
  const download = (name, blob) => {
    const a = document.createElement("a");
    a.download = name;
    a.href = URL.createObjectURL(blob);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  const choose = (accept, kind, done) => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = accept;
    i.onchange = () => {
      if (i.files[0]) post("/upload?kind=" + kind, i.files[0]).then(done, e => alert(e.message));
    };
    i.click();
  };
  const store = {
    oldData: () => "",
    oldDataDone() {},
    oldSave: () => false,
    setBars() {},
    setBack() {},
    setZoom() {},
    openUrl: url => window.open(url, "_blank", "noopener"),
    fetchRates: key =>
      later("fetchRates", key).then(r => window.onRates(key, r[0] === "true", r[1])),
    askClaude: (id, body) => later("askClaude", body).then(r => window.onClaude(id, +r[0], r[1])),
    exportFile: (name, text) => download(name, new Blob([text])),
    exportBackup: (name, ops) =>
      download(
        name,
        new Blob([Uint8Array.from(atob(call("exportBackup", ops)), c => c.charCodeAt(0))])
      ),
    pickFile: () => choose(".json,.mmbak", "file", sqlite => window.onImport(sqlite)),
    addPhoto: () => choose("image/*", "photo", name => window.onPhoto(name)),
  };
  for (const m of [
    "lang",
    "dbLoad",
    "dbWrite",
    "compact",
    "setSql",
    "pending",
    "hasBase",
    "baseRows",
    "keepBase",
    "photo",
    "prunePhotos",
    "apiKeyHint",
  ])
    store[m] = (...a) => call(m, ...a);
  window.Store = store;
})();
