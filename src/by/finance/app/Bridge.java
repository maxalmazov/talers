package by.finance.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;

/**
 * window.Store: everything the web part can ask Android to do. While the phone waits for the PIN the
 * page is refused whatever reads, changes or sends out the user's data: the lock does not depend on
 * the page alone. The computer has an instance of its own (PcApi) with rules of its own.
 */
final class Bridge {
    private final MainActivity app;
    private final MmBackup backup;
    private final Secret secret;
    private final boolean computer;
    // one for both instances: a computer page left open does not send it again after a reconnection
    private static volatile String sqlJson = "";

    Bridge(MainActivity app) {
        this(app, false);
    }

    /** computer: asked by a logged-in computer through PcApi, which the phone's lock does not stop. */
    Bridge(MainActivity app, boolean computer) {
        this.app = app;
        this.computer = computer;
        this.backup = new MmBackup(app);
        this.secret = new Secret(app);
    }

    private FinanceDb db() {
        return FinanceDb.get(app);
    }

    private boolean shut() {
        return !computer && app.locked;
    }

    /* storage */

    /** The interface language is needed before the data is loaded. */
    @JavascriptInterface public String lang() {
        try {
            String v = db().meta("lang");
            if (v != null) return v.replace("\"", "");
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"lang\":\"(\\w+)\"").matcher(readOld());
            return m.find() ? m.group(1) : "";
        } catch (Exception e) {
            return "";
        }
    }

    /** How the app looks, so the lock screen is dressed before the records may be read. */
    @JavascriptInterface public String look() {
        JSONObject o = new JSONObject();
        try {
            for (String k : new String[]{"dark", "black", "style", "styles", "ui"}) {
                String v = db().meta(k);
                if (v != null) o.put(k, v);
            }
        } catch (Exception ignored) { }
        return o.toString();
    }

    @JavascriptInterface public String dbLoad() {
        if (shut()) return "ERROR";
        if (FinanceDb.broken(app)) return "DAMAGED";
        try { return db().load(); }
        catch (Exception e) { return "ERROR"; }
    }

    /** FinanceDb.write's answer, or "" when saving failed. */
    @JavascriptInterface public String dbWrite(String delta) {
        if (shut() || FinanceDb.broken(app)) return "";
        try {
            String answer = db().write(delta);
            if (answer.contains("\"ok\":true")) FinanceDb.written(app);
            return answer;
        } catch (Exception e) { return ""; }
    }

    /** The database's current revision, as text: JavaScript gets no long from Java. */
    @JavascriptInterface public String dbRev() {
        return String.valueOf(db().revision());
    }

    /** What changed after a revision; "" when it cannot be read. */
    @JavascriptInterface public String dbSince(String rev) {
        if (shut() || FinanceDb.broken(app)) return "";
        try { return db().since(Long.parseLong(rev)); }
        catch (Exception e) { return ""; }
    }

    /**
     * The user chose to go on without data that cannot be read: it is put aside, data.json of old
     * versions too, and an empty database takes writes. False when that failed.
     */
    @JavascriptInterface public boolean dbSetAside() {
        if (shut()) return false;
        try {
            if (oldFile().exists() && !oldFile().renameTo(oldDamaged())) return false;
            FinanceDb.startAnew(app);
            return true;
        } catch (RuntimeException e) { return false; }
    }

    /** Offers to save the file put aside, so that it can be sent to be looked at. */
    @JavascriptInterface public boolean saveDamaged() {
        if (shut()) return false;
        File f = FinanceDb.damagedFile(app);
        if (f == null) f = oldDamaged().exists() ? oldDamaged() : oldFile();
        try {
            app.save("talers-damaged.db", Io.readAll(new FileInputStream(f)));
            return true;
        } catch (IOException e) { return false; }
    }

    @JavascriptInterface public void dbReset() {
        if (shut()) return;
        db().reset();
    }

    /** Gives the space of deleted rows back, so nothing of them stays in the file. */
    @JavascriptInterface public void compact() {
        if (shut()) return;
        db().compact();
    }

    /**
     * Part of a reset: removes the copies of the user's records the app keeps besides the
     * database (the last Money Manager file, data.json of old versions, temporary files).
     * With everything = true the database and the settings of version 1 go too, a computer is
     * disconnected and the key of the certificate it was told to trust is destroyed.
     */
    @JavascriptInterface public synchronized void forget(boolean everything) {
        if (shut()) return;
        if (everything) {
            // first: a computer must not read or write while the data is going
            PcService.stop(app);
            PcKeys.forget(app);
        }
        File dir = app.getFilesDir();
        for (String n : new String[]{"data.json", "data.json.tmp", "data.tmp", "data.before-sqlite.json", "before-import.json", "before-import.json.tmp", "base.mmbak", "base.mmbak.tmp", "base.tmp", "draft.json"})
            new File(dir, n).delete();
        oldDamaged().delete();
        FinanceDb.forgetDamaged(app);
        for (String n : new String[]{"import.db", "export.db"}) new File(app.getCacheDir(), n).delete();
        Photos.keepOnly(app, new JSONArray());
        DriveSync.dropStaged(app);
        if (everything) {
            DriveSync.disconnect(app);
            Lock.clear(app);
            app.unlocked();
        }
        app.imported = null;
        app.pending = "";
        if (!everything) return;
        secret.clear();
        FinanceDb.drop(app);
        app.getSharedPreferences("finance", Context.MODE_PRIVATE).edit().clear().commit();
    }

    /* The record form as it is being filled: it outlives the page. */

    private File draftFile() {
        return new File(app.getFilesDir(), "draft.json");
    }

    @JavascriptInterface public synchronized String draft() {
        if (shut() || !draftFile().exists()) return "";
        try { return new String(Io.readAll(new FileInputStream(draftFile())), "UTF-8"); }
        catch (IOException e) { return ""; }
    }

    /** An empty text: there is nothing to keep. */
    @JavascriptInterface public synchronized void keepDraft(String text) {
        if (shut()) return;
        try {
            if (text.isEmpty()) draftFile().delete();
            else Io.write(draftFile(), text.getBytes("UTF-8"));
        } catch (IOException ignored) {
            // the draft is a convenience: the records are not touched
        }
    }

    /* data.json of versions before 20 */

    private File oldFile() {
        return new File(app.getFilesDir(), "data.json");
    }

    @JavascriptInterface public String oldData() {
        return shut() ? "ERROR" : readOld();
    }

    private File oldDamaged() {
        return new File(app.getFilesDir(), "data.json.damaged");
    }

    private String readOld() {
        if (!oldFile().exists()) return "";
        try { return new String(Io.readAll(new FileInputStream(oldFile())), "UTF-8"); }
        catch (IOException e) { return "ERROR"; }
    }

    /** Only used if moving to SQLite failed. */
    @JavascriptInterface public boolean oldSave(String s) {
        if (shut()) return false;
        try { return Io.replace(oldFile(), s.getBytes("UTF-8")); }
        catch (UnsupportedEncodingException e) { return false; }
    }

    /** Kept on the phone as a safety copy. */
    @JavascriptInterface public void oldDataDone() {
        if (shut()) return;
        oldFile().renameTo(new File(app.getFilesDir(), "data.before-sqlite.json"));
    }

    /* Money Manager */

    @JavascriptInterface public void setSql(String s) {
        sqlJson = s;
    }

    String readImport(byte[] bytes) throws Exception {
        return backup.read(bytes, new JSONObject(sqlJson));
    }

    @JavascriptInterface public String pending() {
        return shut() ? "" : app.pending;
    }

    @JavascriptInterface public boolean hasBase() {
        return backup.hasBase();
    }

    /** Rows of the last Money Manager file: what a new backup is built on. */
    @JavascriptInterface public String baseRows() {
        if (shut()) return "";
        try { return backup.read(backup.base(), new JSONObject(sqlJson)); }
        catch (Exception e) { throw new RuntimeException(e); }
    }

    /** The file just imported becomes the new base. */
    @JavascriptInterface public void keepBase() {
        if (!shut() && app.imported != null) backup.keepBase(app.imported);
    }

    @JavascriptInterface public void exportBackup(String name, String ops) {
        if (shut()) return;
        try { app.save(name, backup.build(new JSONArray(ops))); }
        catch (Exception e) { throw new RuntimeException(e); }
    }

    byte[] buildBackup(String ops) throws Exception {
        return backup.build(new JSONArray(ops));
    }

    /* the records as they were before a file replaced them */

    private File safety() {
        return new File(app.getFilesDir(), "before-import.json");
    }

    @JavascriptInterface public boolean keepSafety(String s) {
        if (shut()) return false;
        try { return Io.replace(safety(), s.getBytes("UTF-8")); }
        catch (UnsupportedEncodingException e) { return false; }
    }

    @JavascriptInterface public boolean hasSafety() {
        return !shut() && safety().exists();
    }

    @JavascriptInterface public String readSafety() {
        if (shut()) return "";
        try { return new String(Io.readAll(new FileInputStream(safety())), "UTF-8"); }
        catch (IOException e) { return ""; }
    }

    /** A file sent from the computer, treated like one picked on the phone; true for .mmbak. */
    boolean receive(byte[] bytes) throws Exception {
        boolean sqlite = bytes.length > 16 && new String(bytes, 0, 15, "US-ASCII").equals("SQLite format 3");
        app.imported = sqlite ? bytes : null;
        app.pending = sqlite ? readImport(bytes) : new String(bytes, "UTF-8");
        return sqlite;
    }

    /* computer */

    @JavascriptInterface public void pcStart(final String title, final String text, final String stop,
            final String entered, final boolean secure) {
        if (shut()) return;
        app.runOnUiThread(new Runnable() { public void run() {
            PcService.labels(title, text, stop, entered);
            app.startPc(secure);
        } });
    }

    /** Payment reminders of the coming weeks; "" when kept, otherwise the reason. */
    @JavascriptInterface public String remindersSet(String json) {
        // a locked page has not read the records: its list would replace the good one
        if (shut()) return "locked";
        try {
            Reminders.set(app, json);
            return "";
        } catch (Exception e) {
            return e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
        }
    }

    /** Asks for the notification permission (Android 13+); true when it is already there. */
    @JavascriptInterface public boolean remindersAllowed(final boolean ask) {
        if (android.os.Build.VERSION.SDK_INT < 33) return true;
        boolean ok = app.checkPermission("android.permission.POST_NOTIFICATIONS", android.os.Process.myPid(),
                android.os.Process.myUid()) == android.content.pm.PackageManager.PERMISSION_GRANTED;
        if (!ok && ask) app.runOnUiThread(new Runnable() { public void run() {
            app.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 2);
        } });
        return ok;
    }

    /** Holds the code that lets a computer in: not told while locked. */
    @JavascriptInterface public String pcStatus() {
        return shut() ? "" : PcService.status();
    }

    @JavascriptInterface public void pcStop() {
        app.runOnUiThread(new Runnable() { public void run() { app.stopPc(); } });
    }

    /* files */

    @JavascriptInterface public void pickFile() {
        if (shut()) return;
        app.pickFile();
    }

    @JavascriptInterface public void exportFile(String name, String text) {
        if (shut()) return;
        try { app.save(name, text.getBytes("UTF-8")); }
        catch (UnsupportedEncodingException e) { throw new RuntimeException(e); }
    }

    /* exchange rates */

    @JavascriptInterface public void fetchRates(final String key) {
        final String url = Rates.url(key);
        if (url == null) return;
        new Thread() { public void run() {
            String[] r = rates(key);
            app.js("window.onRates(" + JSONObject.quote(key) + "," + r[0] + "," + JSONObject.quote(r[1]) + ")");
        } }.start();
    }

    /** {"true" or "false", body or error}; blocks. */
    String[] rates(String key) {
        String url = Rates.url(key);
        if (url == null) return new String[]{"false", ""};
        // the bank's own site asks for its cash rates with this request
        String post = "bsb".equals(key)
                ? "{\"type\":\"CASH\",\"bankDepartmentId\":7,\"period\":" + System.currentTimeMillis() + "}" : null;
        try { return new String[]{"true", Rates.download(url, post)}; }
        catch (Exception e) { return new String[]{"false", String.valueOf(e.getMessage())}; }
    }

    @JavascriptInterface public void openUrl(String url) {
        if (url.startsWith("https://www.nbrb.by/") || url.startsWith("https://www.bsb.by/")
                || url.startsWith("https://www.mtbank.by/")) app.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
    }

    /* assistant */

    @JavascriptInterface public boolean setApiKey(String key) {
        return !shut() && secret.set(key);
    }

    /** Only the last four characters ever go back to the page. */
    @JavascriptInterface public String apiKeyHint() {
        if (shut()) return "";
        String k = secret.get();
        return k.length() < 8 ? "" : k.substring(k.length() - 4);
    }

    @JavascriptInterface public void clearApiKey() {
        if (!shut()) secret.clear();
    }

    @JavascriptInterface public void askClaude(final int id, final String body) {
        if (shut()) {
            app.js("window.onClaude(" + id + ",0,'locked')");
            return;
        }
        new Thread() { public void run() {
            String[] r = claude(body);
            app.js("window.onClaude(" + id + "," + r[0] + "," + JSONObject.quote(r[1]) + ")");
        } }.start();
    }

    /** {status, body}; blocks. */
    String[] claude(String body) {
        String key = secret.get();
        try { return key.isEmpty() ? new String[]{"401", ""} : Claude.send(key, body); }
        catch (Exception e) { return new String[]{"0", String.valueOf(e.getMessage())}; }
    }

    /* photos */

    @JavascriptInterface public void addPhoto(String source) {
        if (shut()) return;
        app.addPhoto(source);
    }

    @JavascriptInterface public String photo(String name) {
        return shut() ? "" : Photos.dataUrl(app, name);
    }

    /* a file of their own for the photos: the copies of the records only name them */

    /** A number as text, like everything here: "" while the PIN is awaited. */
    @JavascriptInterface public String photoCount() {
        if (shut()) return "";
        String[] names = Photos.dir(app).list();
        return String.valueOf(names == null ? 0 : names.length);
    }

    /** How many of the named photos are not on this phone. */
    @JavascriptInterface public String missingPhotos(String names) {
        if (shut()) return "";
        try {
            JSONArray all = new JSONArray(names);
            int missing = 0;
            for (int i = 0; i < all.length(); i++)
                if (!new File(Photos.dir(app), all.optString(i)).isFile()) missing++;
            return String.valueOf(missing);
        } catch (org.json.JSONException e) {
            return "";
        }
    }

    @JavascriptInterface public void exportPhotos(String name) {
        if (!shut()) app.savePhotos(name);
    }

    @JavascriptInterface public void pickPhotos() {
        if (!shut()) app.pickPhotos();
    }

    /** Not while a computer is connected: a form open there may hold a photo no record has yet. */
    @JavascriptInterface public void prunePhotos(String names) {
        // a database put aside may name photos the current records do not
        if (shut() || PcService.active() || FinanceDb.hasDamaged(app)) return;
        try { Photos.keepOnly(app, new JSONArray(names)); }
        catch (org.json.JSONException ignored) { }
    }

    /* Google Drive */

    @JavascriptInterface public String driveStatus() {
        return DriveSync.status(app);
    }

    @JavascriptInterface public void driveConnect() {
        if (shut()) return;
        app.driveConnect();
    }

    @JavascriptInterface public void driveDisconnect() {
        if (shut()) return;
        DriveSync.disconnect(app);
    }

    @JavascriptInterface public void driveEvery(int days) {
        if (shut()) return;
        DriveSync.schedule(app, days);
    }

    /**
     * Stages the next copy for Google Drive: the records as JSON and, when withMmbak, a Money
     * Manager file built from ops. Returns "" when the copy is staged, otherwise the reason; then
     * nothing changes and the copy staged before stays.
     */
    @JavascriptInterface public String driveStage(String json, String ops, boolean withMmbak) {
        if (shut()) return "locked";
        try {
            byte[] mmbak = withMmbak ? backup.build(new JSONArray(ops)) : null;
            DriveSync.stage(app, json.getBytes("UTF-8"), mmbak);
            return "";
        } catch (Exception e) {
            String why = e.getMessage() != null && e.getMessage().length() > 0 ? e.getMessage() : e.getClass().getSimpleName();
            DriveSync.prefs(app).edit().putString("error", why).commit();
            return why;
        }
    }

    @JavascriptInterface public void driveNow() {
        if (shut()) return;
        new Thread() { public void run() {
            DriveSync.upload(app);
            app.js("window.onDrive()");
        } }.start();
    }

    @JavascriptInterface public void driveList() {
        if (shut()) return;
        new Thread() { public void run() {
            try {
                String files = DriveSync.with(app, new DriveSync.Task<String>() {
                    public String run(Drive drive) throws Exception { return drive.list(drive.folder()).toString(); }
                });
                app.js("window.onDriveList(" + JSONObject.quote(files) + ")");
            } catch (Exception e) {
                app.js("window.onDriveError(" + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
            }
        } }.start();
    }

    @JavascriptInterface public void driveRestore(final String id) {
        if (shut()) return;
        new Thread() { public void run() {
            try {
                app.load(DriveSync.with(app, new DriveSync.Task<byte[]>() {
                    public byte[] run(Drive drive) throws Exception { return drive.download(id); }
                }));
            } catch (Exception e) {
                app.js("window.onDriveError(" + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
            }
        } }.start();
    }

    /* entry PIN and biometrics */

    @JavascriptInterface public String lockStatus() {
        try {
            return new JSONObject().put("pin", Lock.enabled(app)).put("bio", Lock.biometrics(app))
                    .put("canBio", app.canUseBiometrics()).put("device", app.deviceSecure()).put("locked", app.locked).toString();
        } catch (org.json.JSONException e) {
            return "{}";
        }
    }

    /** A new PIN; an existing one was asked for before (lockCheck). */
    @JavascriptInterface public void lockSet(String pin) {
        if (app.locked) return;
        Lock.set(app, pin);
        hide(true);
    }

    @JavascriptInterface public void lockNow() {
        app.lockNow();
    }

    @JavascriptInterface public String lockCheck(String pin) {
        return Lock.check(app, pin);
    }

    @JavascriptInterface public String lockUnlock(String pin) {
        String r = Lock.check(app, pin);
        if (r.equals("ok")) app.unlocked();
        return r;
    }

    @JavascriptInterface public void lockRemove(String pin) {
        if (app.locked || !Lock.check(app, pin).equals("ok")) return;
        Lock.clear(app);
        hide(false);
    }

    @JavascriptInterface public void lockBio(boolean on, String title, String cancel) {
        if (app.locked) return;
        if (on) app.biometric(title, cancel, "enable");
        else Lock.setBiometrics(app, false);
    }

    @JavascriptInterface public void lockPrompt(String title, String usePin) {
        if (Lock.biometrics(app)) app.biometric(title, usePin, "unlock");
    }

    @JavascriptInterface public void lockRecover(String title, String text) {
        if (Lock.enabled(app)) app.recover(title, text);
    }

    private void hide(final boolean on) {
        app.runOnUiThread(new Runnable() { public void run() { app.hideFromRecents(on); } });
    }

    /* window */

    @JavascriptInterface public void setBars(boolean dark) {
        app.paintBars(dark ? 0xFF101117 : 0xFFF4F5FA, dark);
    }

    @JavascriptInterface public void setBack(String color, boolean dark) {
        try {
            String c = color.length() == 4 ? "#" + color.charAt(1) + color.charAt(1) + color.charAt(2) + color.charAt(2)
                    + color.charAt(3) + color.charAt(3) : color;
            app.paintBars(android.graphics.Color.parseColor(c), dark);
        } catch (IllegalArgumentException ignored) { }
    }

    @JavascriptInterface public void setZoom(int percent) {
        app.zoom(percent);
    }
}
