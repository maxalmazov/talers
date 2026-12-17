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
  return {
    dbLoad() {
      const d = s.db;
      if (!d || !Object.keys(d.meta).length) return "";
      return JSON.stringify({
        meta: d.meta,
        accounts: d.accounts,
        cats: d.cats,
        tx: Object.values(d.tx).sort((a, b) =>
          a.date < b.date ? -1 : a.date > b.date ? 1 : a.t - b.t
        ),
      });
    },
    dbWrite(text) {
      if (window.__failWrite) return false;
      log.push(text);
      const c = JSON.parse(text),
        d = (s.db ??= { meta: {}, accounts: [], cats: [], tx: {} });
      if (c.accounts) d.accounts = c.accounts;
      if (c.cats) d.cats = c.cats;
      for (const x of c.tx) d.tx[x.id] = x;
      for (const i of c.del) delete d.tx[i];
      Object.assign(d.meta, c.meta);
      for (const k of c.delMeta) delete d.meta[k];
      put();
      return true;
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
    setSql(t) {
      s.sql = t;
    },
    setBars() {},
    setBack() {},
    setZoom() {},
    fetchRates() {},
    openUrl() {},
    pickFile() {},
    exportFile() {},
    pending() {
      return "";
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
      window.__reminders = JSON.parse(json);
      return "";
    },
    remindersAllowed(ask) {
      window.__askedNotifications = (window.__askedNotifications || 0) + (ask ? 1 : 0);
      return !!window.__notificationsOn;
    },
    driveStage(j, o, withMmbak) {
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
