package by.finance.app;

import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;

/**
 * What the computer may ask the phone for. Deliberately without resets, the PIN, Google Drive
 * changing the Claude key and any
 * SQL of its own (MmSql).
 */
final class PcApi implements WebServer.Api {
    private final MainActivity app;
    private final Bridge b;

    PcApi(MainActivity app, Bridge bridge) {
        this.app = app;
        this.b = bridge;
    }

    public String lang() {
        String l = b.lang();
        return l.equals("en") || l.equals("be") ? l : "ru";
    }

    public byte[] asset(String path) {
        try { return Io.readAll(app.getAssets().open(path)); }
        catch (Exception e) { return null; }
    }

    private static String q(String s) {
        return JSONObject.quote(s);
    }

    public String call(String m, JSONArray a) throws Exception {
        // network requests are slow and must not hold up the data
        if (m.equals("fetchRates")) return new JSONArray(b.rates(a.getString(0))).toString();
        if (m.equals("askClaude")) {
            int no = ClaudeLimit.refusal(a.getString(0));
            return new JSONArray(no == 0 ? b.claude(a.getString(0)) : new String[]{String.valueOf(no), ""}).toString();
        }
        // asked all the time: must not wait for a file being built
        if (m.equals("dbRev")) return q(b.dbRev());
        synchronized (this) {
            switch (m) {
                case "lang": return q(b.lang());
                case "dbLoad": return q(b.dbLoad());
                case "dbWrite": return q(b.dbWrite(a.getString(0)));
                case "dbSince": return q(b.dbSince(a.getString(0)));
                case "compact": b.compact(); return "true";
                case "pending": return q(app.pending);
                case "hasBase": return String.valueOf(b.hasBase());
                case "baseRows": return q(b.baseRows());
                case "keepBase": b.keepBase(); return "true";
                case "keepSafety": return String.valueOf(b.keepSafety(a.getString(0)));
                case "hasSafety": return String.valueOf(b.hasSafety());
                case "readSafety": return q(b.readSafety());
                case "exportBackup": return q(Base64.encodeToString(b.buildBackup(a.getString(0)), Base64.NO_WRAP));
                case "photo": return q(b.photo(a.getString(0)));
                case "apiKeyHint": return q(b.apiKeyHint());
                default: return null;
            }
        }
    }

    public synchronized String upload(String kind, byte[] bytes) throws Exception {
        if (kind.equals("photo")) {
            File file = new File(app.getCacheDir(), "upload.jpg");
            Io.write(file, bytes);
            String name = Photos.add(app, file);
            file.delete();
            return q(name);
        }
        return String.valueOf(b.receive(bytes));
    }

    public void tooManyTries() {
        done();
    }

    public void loggedIn() {
        app.runOnUiThread(new Runnable() { public void run() { PcService.loggedIn(); } });
    }

    public void done() {
        app.runOnUiThread(new Runnable() { public void run() { app.stopPc(); } });
    }
}
