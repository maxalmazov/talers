package by.finance.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;

/** window.Store: everything the web part can ask Android to do. */
final class Bridge {
    private final MainActivity app;
    private final MmBackup backup;
    private final Secret secret;
    private String sqlJson = "";

    Bridge(MainActivity app) {
        this.app = app;
        this.backup = new MmBackup(app);
        this.secret = new Secret(app);
    }

    private FinanceDb db() {
        return FinanceDb.get(app);
    }

    /* storage */

    /** The interface language is needed before the data is loaded. */
    @JavascriptInterface public String lang() {
        try {
            String v = db().meta("lang");
            if (v != null) return v.replace("\"", "");
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"lang\":\"(\\w+)\"").matcher(oldData());
            return m.find() ? m.group(1) : "";
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface public String dbLoad() {
        try { return db().load(); }
        catch (Exception e) { return "ERROR"; }
    }

    /** FinanceDb.write's answer, or "" when saving failed. */
    @JavascriptInterface public String dbWrite(String delta) {
        try { return db().write(delta); }
        catch (Exception e) { return ""; }
    }

    /** The database's current revision, as text: JavaScript gets no long from Java. */
    @JavascriptInterface public String dbRev() {
        return String.valueOf(db().revision());
    }

    /** What changed after a revision; "" when it cannot be read. */
    @JavascriptInterface public String dbSince(String rev) {
        try { return db().since(Long.parseLong(rev)); }
        catch (Exception e) { return ""; }
    }

    @JavascriptInterface public void dbReset() {
        db().reset();
    }

    /** Gives the space of deleted rows back, so nothing of them stays in the file. */
    @JavascriptInterface public void compact() {
        db().compact();
    }

    /**
     * Part of a reset: removes the copies of the user's records the app keeps besides the
     * database (the last Money Manager file, data.json of old versions, temporary files).
     * With everything = true the database and the settings of version 1 go too.
     */
    @JavascriptInterface public synchronized void forget(boolean everything) {
        File dir = app.getFilesDir();
        for (String n : new String[]{"data.json", "data.json.tmp", "data.tmp", "data.before-sqlite.json", "base.mmbak", "base.mmbak.tmp", "base.tmp"})
            new File(dir, n).delete();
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

    /* data.json of versions before 20 */

    private File oldFile() {
        return new File(app.getFilesDir(), "data.json");
    }

    @JavascriptInterface public String oldData() {
        if (!oldFile().exists()) return "";
        try { return new String(Io.readAll(new FileInputStream(oldFile())), "UTF-8"); }
        catch (IOException e) { return "ERROR"; }
    }

    /** Only used if moving to SQLite failed. */
    @JavascriptInterface public boolean oldSave(String s) {
        try { return Io.replace(oldFile(), s.getBytes("UTF-8")); }
        catch (UnsupportedEncodingException e) { return false; }
    }

    /** Kept on the phone as a safety copy. */
    @JavascriptInterface public void oldDataDone() {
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
        return app.pending;
    }

    @JavascriptInterface public boolean hasBase() {
        return backup.hasBase();
    }

    /** Rows of the last Money Manager file: what a new backup is built on. */
    @JavascriptInterface public String baseRows() {
        try { return backup.read(backup.base(), new JSONObject(sqlJson)); }
        catch (Exception e) { throw new RuntimeException(e); }
    }

    /** The file just imported becomes the new base. */
    @JavascriptInterface public void keepBase() {
        if (app.imported != null) backup.keepBase(app.imported);
    }

    @JavascriptInterface public void exportBackup(String name, String ops) {
        try { app.save(name, backup.build(new JSONArray(ops))); }
        catch (Exception e) { throw new RuntimeException(e); }
    }

    byte[] buildBackup(String ops) throws Exception {
        return backup.build(new JSONArray(ops));
    }

    /** A file sent from the computer, treated like one picked on the phone; true for .mmbak. */
    boolean receive(byte[] bytes) throws Exception {
        boolean sqlite = bytes.length > 16 && new String(bytes, 0, 15, "US-ASCII").equals("SQLite format 3");
        app.imported = sqlite ? bytes : null;
        app.pending = sqlite ? readImport(bytes) : new String(bytes, "UTF-8");
        return sqlite;
    }

    /* computer */

    @JavascriptInterface public void pcStart(final String title, final String text, final String stop, final boolean secure) {
        app.runOnUiThread(new Runnable() { public void run() {
            PcService.labels(title, text, stop);
            app.startPc(secure);
        } });
    }

    /** Payment reminders of the coming weeks; "" when kept, otherwise the reason. */
    @JavascriptInterface public String remindersSet(String json) {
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

    @JavascriptInterface public String pcStatus() {
        return PcService.status();
    }

    @JavascriptInterface public void pcStop() {
        app.runOnUiThread(new Runnable() { public void run() { app.stopPc(); } });
    }

    /* files */

    @JavascriptInterface public void pickFile() {
        app.pickFile();
    }

    @JavascriptInterface public void exportFile(String name, String text) {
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
        return secret.set(key);
    }

    /** Only the last four characters ever go back to the page. */
    @JavascriptInterface public String apiKeyHint() {
        String k = secret.get();
        return k.length() < 8 ? "" : k.substring(k.length() - 4);
    }

    @JavascriptInterface public void clearApiKey() {
        secret.clear();
    }

    @JavascriptInterface public void askClaude(final int id, final String body) {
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
        app.addPhoto(source);
    }

    @JavascriptInterface public String photo(String name) {
        return Photos.dataUrl(app, name);
    }

    /** Not while a computer is connected: a form open there may hold a photo no record has yet. */
    @JavascriptInterface public void prunePhotos(String names) {
        if (PcService.active()) return;
        try { Photos.keepOnly(app, new JSONArray(names)); }
        catch (org.json.JSONException ignored) { }
    }

    /* Google Drive */

    @JavascriptInterface public String driveStatus() {
        return DriveSync.status(app);
    }

    @JavascriptInterface public void driveConnect() {
        app.driveConnect();
    }

    @JavascriptInterface public void driveDisconnect() {
        DriveSync.disconnect(app);
    }

    @JavascriptInterface public void driveEvery(int days) {
        DriveSync.schedule(app, days);
    }

    /**
     * Stages the next copy for Google Drive: the records as JSON and, when withMmbak, a Money
     * Manager file built from ops. Returns "" when the copy is staged, otherwise the reason; then
     * nothing changes and the copy staged before stays.
     */
    @JavascriptInterface public String driveStage(String json, String ops, boolean withMmbak) {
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
        new Thread() { public void run() {
            DriveSync.upload(app);
            app.js("window.onDrive()");
        } }.start();
    }

    @JavascriptInterface public void driveList() {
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
