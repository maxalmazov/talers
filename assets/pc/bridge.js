"use strict";
/* window.Store for a browser on a computer: the same calls, answered by the phone over HTTP. Data is
   saved and refreshed without blocking the page (dbSend, dbRevLater, dbSinceLater). */
window.PC = true;
(() => {
  /* a refused or lost request; status 0 is no connection. The page decides what to show. */
  const trouble = (status, text) =>
    Object.assign(new Error(text || (status ? "HTTP " + status : "offline")), { status });
  const check = (status, text) => {
    if (status !== 200) throw trouble(status, text);
    return JSON.parse(text).r;
  };
  /* The phone ends a session nobody works in. The page asks for changes all the time, so every request
     says when its user last did something. */
  let touched = Date.now();
  for (const type of ["pointerdown", "pointermove", "keydown", "wheel"])
    addEventListener(type, () => (touched = Date.now()), { capture: true, passive: true });
  const headers = () => ({ "X-Talers": "1", "X-Idle": String(Math.max(0, Date.now() - touched)) });
  /* Answered while the page waits: reading at start-up, photos and Money Manager files. Saving and
     asking for changes never go this way, see dbSend below. */
  const call = (m, ...a) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api", false);
    for (const [k, v] of Object.entries(headers())) x.setRequestHeader(k, v);
    try {
      x.send(JSON.stringify({ m, a }));
    } catch {
      throw trouble(0);
    }
    return check(x.status, x.responseText);
  };
  const post = async (url, body, limit) => {
    let r, text;
    try {
      r = await fetch(url, {
        method: "POST",
        headers: headers(),
        body,
        signal: limit ? AbortSignal.timeout(limit) : undefined,
      });
      text = await r.text();
    } catch {
      throw trouble(0);
    }
    return check(r.status, text);
  };
  const later = (m, ...a) => post("/api", JSON.stringify({ m, a }));
  const soon = (m, limit, ...a) => post("/api", JSON.stringify({ m, a }), limit);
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
    dbSend: delta => soon("dbWrite", 30000, delta),
    dbRevLater: () => soon("dbRev", 6000),
    dbSinceLater: rev => soon("dbSince", 30000, rev),
    /* the code typed again in the page itself, so that nothing open is lost; true when it was right */
    login: async code => {
      let r;
      try {
        // the page's referrer policy would hide the origin the phone checks
        r = await fetch("/login", {
          method: "POST",
          body: "code=" + code,
          referrerPolicy: "same-origin",
        });
      } catch {
        throw trouble(0);
      }
      // too many wrong codes: none is looked at for a while
      if (r.url.endsWith("?wait")) throw trouble(429);
      return !r.url.endsWith("?wrong");
    },
    /* ends the session and the connection */
    logout: () => post("/logout", "", 6000),
    photoLater: name => later("photo", name),
    prunePhotos() {},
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
    "dbRev",
    "dbSince",
    "compact",
    "setSql",
    "pending",
    "hasBase",
    "baseRows",
    "keepBase",
    "keepSafety",
    "hasSafety",
    "readSafety",
    "photo",
    "apiKeyHint",
  ])
    store[m] = (...a) => call(m, ...a);
  window.Store = store;
})();
