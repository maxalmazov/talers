/* window.Store for running the app in a desktop browser: same contract as Bridge.java.
   Set window.__OLD to a data.json string before this script to simulate an upgrade. */
window.Store = (() => {
  /* window.name survives a reload; sessionStorage of file:// pages does not always */
  let s;
  try {
    s = JSON.parse(window.name);
  } catch (e) {}
  s ??= { db: null, old: window.__OLD || "", base: false, oldDone: false, sql: "" };
  const put = () => (window.name = JSON.stringify(s));
  const log = (window.__log = []);
  /* as Bridge.java: nothing is read, changed or sent out while the PIN is awaited */
  const shut = () => !!s.pin && !s.open;
  return {
    look() {
      const meta = s.db?.meta || {};
      return JSON.stringify(
        Object.fromEntries(
          ["dark", "black", "style", "styles", "ui"].filter(k => meta[k]).map(k => [k, meta[k]])
        )
      );
    },
    dbLoad() {
      if (shut()) return "ERROR";
      /* "damaged": the file was put aside; "unreadable": it opens but cannot be read */
      if (s.damaged) return s.damaged === "damaged" ? "DAMAGED" : "ERROR";
      const d = s.db;
      if (!d || !Object.keys(d.meta).length) return "";
      return JSON.stringify({
        meta: d.meta,
        accounts: d.accounts,
        cats: d.cats,
        tx: Object.values(d.tx).sort((a, b) =>
          a.date < b.date ? -1 : a.date > b.date ? 1 : a.t - b.t
        ),
        rev: s.rev || 1,
      });
    },
    dbWrite(text) {
      if (window.__failWrite || shut() || s.damaged) return "";
      const c = JSON.parse(text);
      /* the same rule as FinanceDb.write: a change made on data that is not current is refused */
      if (s.db && Object.keys(s.db.meta).length && c.base !== (s.rev || 1))
        return JSON.stringify({ ok: false, rev: s.rev || 1 });
      log.push(text);
      s.rev = (s.rev || 1) + 1;
      const d = (s.db ??= { meta: {}, accounts: [], cats: [], tx: {} });
      if (c.accounts) d.accounts = c.accounts;
      if (c.cats) d.cats = c.cats;
      for (const x of c.tx) d.tx[x.id] = x;
      for (const i of c.del) delete d.tx[i];
      Object.assign(d.meta, c.meta);
      for (const k of c.delMeta) delete d.meta[k];
      put();
      return JSON.stringify({ ok: true, rev: s.rev });
    },
    dbSetAside() {
      if (shut()) return false;
      /* a reload of the page is the same process; a restart is tested with the real FinanceDb */
      s.damaged = "";
      s.db = null;
      put();
      return true;
    },
    keepSafety(json) {
      if (shut() || window.__failSafety) return false;
      s.safety = json;
      put();
      return true;
    },
    hasSafety() {
      return !shut() && !!s.safety;
    },
    readSafety() {
      return shut() ? "" : s.safety || "";
    },
    saveDamaged() {
      if (!shut()) (window.__files ??= []).push("talers-damaged.db");
      return true;
    },
    dbRev() {
      return String(s.rev || 1);
    },
    /* always the whole database: the short answer is tested with the real one in sync_test.py */
    dbSince(rev) {
      if (shut()) return "";
      if (rev === this.dbRev()) return JSON.stringify({ rev: s.rev || 1 });
      const all = this.dbLoad();
      return all ? JSON.stringify({ ...JSON.parse(all), full: true }) : '{"empty":true}';
    },
    pcStart(...labels) {
      s.pc = true;
      s.pcSecure = labels[4];
      window.__pcLabels = labels;
      put();
      window.onPc(JSON.parse(this.pcStatus()).url, "123456");
    },
    pcStatus() {
      if (!s.pc || shut()) return "";
      const plain = "http://192.168.0.5:8080";
      return JSON.stringify(
        s.pcSecure
          ? {
              url: "https://192.168.0.5:8443",
              code: "123456",
              first: plain,
              sha1: "AB:CD",
              sha256: "EF:01",
            }
          : { url: plain, code: "123456" }
      );
    },
    pcStop() {
      s.pc = false;
      put();
      window.pcEnded();
    },
    lockNow() {
      s.open = false;
      put();
      window.showLock(false);
    },
    lang() {
      return s.db
        ? JSON.parse(s.db.meta.lang || '""')
        : (/"lang":"(\w+)"/.exec(s.old) || [, ""])[1];
    },
    dbReset() {
      s.db = null;
      put();
    },
    compact() {},
    forget(all) {
      if (all) s.hint = "";
      s.base = false;
      s.old = "";
      s.oldDone = true;
      if (all) s.db = null;
      put();
    },
    oldData() {
      return s.oldDone ? "" : s.old;
    },
    oldSave(t) {
      s.old = t;
      put();
      return true;
    },
    oldDataDone() {
      s.oldDone = true;
      s.old = "";
      put();
    },
    hasBase() {
      return s.base;
    },
    keepBase() {
      s.base = true;
      put();
    },
    setBars() {},
    setBack() {},
    setZoom() {},
    fetchRates() {},
    openUrl() {},
    pickFile() {},
    photoCount() {
      return shut() ? "" : String((window.__photos || []).length);
    },
    missingPhotos(names) {
      return shut()
        ? ""
        : String(JSON.parse(names).filter(n => !(window.__photos || []).includes(n)).length);
    },
    exportPhotos(name) {
      if (!shut()) (window.__files ??= []).push(name);
    },
    pickPhotos() {
      (window.__asked ??= []).push("photos");
    },
    exportFile(name) {
      if (!shut()) (window.__files ??= []).push(name);
    },
    pending() {
      return window.__pending || "";
    },
    setApiKey(k) {
      s.hint = k.slice(-4);
      put();
      return true;
    },
    apiKeyHint() {
      return s.hint || "";
    },
    clearApiKey() {
      s.hint = "";
      put();
    },
    askClaude(id, body) {
      (window.__asked ??= []).push({ id, body: JSON.parse(body) });
    },
    addPhoto(src) {
      window.__photo = src;
    },
    lockStatus() {
      return JSON.stringify({
        pin: !!s.pin,
        bio: !!s.bio,
        canBio: true,
        device: true,
        locked: !!s.pin && !s.open,
      });
    },
    lockSet(p) {
      s.pin = p;
      s.open = true;
      put();
    },
    lockCheck(p) {
      return p === s.pin ? "ok" : "no";
    },
    lockUnlock(p) {
      if (p === s.pin) s.open = true;
      put();
      return this.lockCheck(p);
    },
    lockRemove(p) {
      if (p === s.pin) {
        delete s.pin;
        delete s.bio;
        put();
      }
    },
    lockBio(on) {
      s.bio = on;
      put();
      if (on) window.onBio(true, "enable");
    },
    lockRecover() {
      s.open = true;
      window.onRecover();
    },
    lockPrompt() {
      window.__prompted = (window.__prompted || 0) + 1;
    },
    driveStatus() {
      return JSON.stringify(s.drive || { account: "", every: 0, last: 0, error: "" });
    },
    driveConnect() {
      s.drive = { account: "test@example.com", every: 1, last: 0, error: "" };
      put();
    },
    driveDisconnect() {
      delete s.drive;
      put();
    },
    driveEvery(n) {
      s.drive.every = n;
      put();
    },
    remindersSet(json) {
      if (shut()) return "locked";
      window.__reminders = JSON.parse(json);
      return "";
    },
    remindersAllowed(ask) {
      window.__askedNotifications = (window.__askedNotifications || 0) + (ask ? 1 : 0);
      return !!window.__notificationsOn;
    },
    driveStage(j, o, withMmbak) {
      if (shut()) return "locked";
      if (window.__stageError) return window.__stageError;
      window.__staged = [JSON.parse(j).tx.length, withMmbak];
      return "";
    },
    driveNow() {
      window.__uploads = (window.__uploads || 0) + 1;
    },
    driveList() {
      window.__listed = true;
    },
    driveRestore(i) {
      window.__restored = i;
    },
    photo(n) {
      return "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
    },
    draft() {
      return shut() ? "" : s.draft || "";
    },
    keepDraft(text) {
      if (shut()) return;
      s.draft = text;
      put();
    },
    prunePhotos(j) {
      window.__kept = JSON.parse(j);
    },
    baseRows() {
      return JSON.stringify({
        tx: [],
        accounts: [],
        groups: [],
        cats: [],
        cur: [],
        budgets: [],
        deleted: [],
      });
    },
    exportBackup(n, o) {
      window.__n = n;
      window.__o = o;
    },
  };
})();
