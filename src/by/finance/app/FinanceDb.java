package by.finance.app;

import android.database.Cursor;
import android.database.DatabaseErrorHandler;
import android.database.sqlite.SQLiteDatabase;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.File;
import java.io.IOException;
import java.util.Iterator;

/**
 * The app's storage. Operations have real columns; accounts, categories and settings are
 * small and stored as JSON. Any field without a column goes to "extra", so nothing is lost.
 *
 * The phone's page and pages open on a computer each hold a copy of the data, so every change
 * gets a revision: "sync" keeps the current one, "changes" the revision that last touched each
 * record, setting and list. A page says which revision its change is based on; when the database
 * has moved on, nothing is written and the page is told, so that it can fetch what is new
 * (since) and merge. One object per process (get), all methods one at a time.
 */
final class FinanceDb {
    private static final String[] FIELDS = {"id", "date", "t", "type", "acc", "to", "cat", "byn", "amt", "toAmt", "note"};
    private static final String[] COLUMNS = {"id", "date", "t", "type", "acc", "to_acc", "cat", "byn", "amt", "to_amt", "note"};
    private static final boolean[] NUMERIC = {false, false, true, true, false, false, false, true, true, true, false};

    private static FinanceDb shared;
    private final SQLiteDatabase db;
    /** The current revision, and the oldest one changes are known from. */
    private volatile long rev;
    private long floor;

    private static final String NAME = "finance.db";
    /** The user chose to go on without the damaged data; the mark goes with the first write. */
    private static boolean chosen;

    /** The database of the app, the same object for every screen and the computer connection. */
    static synchronized FinanceDb get(android.content.Context c) {
        if (shared == null) {
            final File file = c.getApplicationContext().getDatabasePath(NAME);
            // Android's own handler deletes a damaged file; this one puts it aside for the user
            DatabaseErrorHandler keep = new DatabaseErrorHandler() {
                public void onCorruption(SQLiteDatabase damaged) {
                    synchronized (FinanceDb.class) {
                        // one that failed while opening is not open, and is opened again by Android
                        if (damaged.isOpen()) damaged.close();
                        shared = null;
                        chosen = false;
                        setAside(file);
                    }
                }
            };
            shared = new FinanceDb(c.getApplicationContext().openOrCreateDatabase(NAME, android.content.Context.MODE_PRIVATE, null, keep));
        }
        return shared;
    }

    /** Closes and deletes the file; the next get() starts an empty one. */
    static synchronized void drop(android.content.Context c) {
        if (shared != null) shared.close();
        shared = null;
        c.getApplicationContext().deleteDatabase(NAME);
        forgetDamaged(c);
    }

    /** For tests: what a new process starts with. */
    static synchronized void forgetProcess() {
        if (shared != null) shared.close();
        shared = null;
        chosen = false;
    }

    /* A damaged database. The mark stays until the user has chosen and something was written, so
       that the empty database opened in its place is never taken for a new installation. */

    private static File mark(File db) {
        return new File(db.getPath() + ".broken");
    }

    private static File damaged(File db, int n) {
        return new File(db.getPath() + ".damaged-" + n);
    }

    /** Renames the database and its side files; nothing is deleted or written over. */
    private static void setAside(File db) {
        try {
            mark(db).createNewFile();
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
        if (!db.exists()) return;
        int n = 1;
        while (damaged(db, n).exists()) n++;
        // a journal left under the old name would be played into the next database
        for (String side : new String[]{"-journal", "-wal", "-shm", ""}) {
            File from = new File(db.getPath() + side);
            if (from.exists() && !from.renameTo(new File(damaged(db, n).getPath() + side)))
                throw new RuntimeException("cannot put aside " + from.getName());
        }
    }

    /** Whether the database was found damaged and the user has not chosen what to do yet. */
    static synchronized boolean broken(android.content.Context c) {
        try {
            get(c);
        } catch (RuntimeException e) {
            // the mark tells whether it was damage
        }
        return !chosen && mark(c.getApplicationContext().getDatabasePath(NAME)).exists();
    }

    /** The user's choice to go on with an empty database, also for one that opens but cannot be read. */
    static synchronized void startAnew(android.content.Context c) {
        File db = c.getApplicationContext().getDatabasePath(NAME);
        if (!mark(db).exists()) {
            if (shared != null) shared.close();
            shared = null;
            setAside(db);
        }
        chosen = true;
    }

    /** After a successful write: the chosen data is on disk. */
    static synchronized void written(android.content.Context c) {
        if (!chosen) return;
        mark(c.getApplicationContext().getDatabasePath(NAME)).delete();
        chosen = false;
    }

    /** The newest file put aside, else the database as it is; null when there is neither. */
    static synchronized File damagedFile(android.content.Context c) {
        File db = c.getApplicationContext().getDatabasePath(NAME);
        int n = 0;
        while (damaged(db, n + 1).exists()) n++;
        if (n > 0) return damaged(db, n);
        return db.exists() ? db : null;
    }

    static synchronized boolean hasDamaged(android.content.Context c) {
        return damaged(c.getApplicationContext().getDatabasePath(NAME), 1).exists();
    }

    /** Part of a reset: the files put aside are copies of the records too. */
    static synchronized void forgetDamaged(android.content.Context c) {
        File db = c.getApplicationContext().getDatabasePath(NAME);
        File[] files = db.getParentFile().listFiles();
        if (files != null) for (File f : files) if (f.getName().startsWith(NAME + ".damaged")) f.delete();
        mark(db).delete();
        chosen = false;
    }

    FinanceDb(SQLiteDatabase db) {
        this.db = db;
        db.execSQL("create table if not exists tx(id text primary key, date text, t integer, type integer,"
                + " acc text, to_acc text, cat text, byn integer, amt integer, to_amt integer, note text, extra text)");
        db.execSQL("create index if not exists tx_date on tx(date, t)");
        db.execSQL("create table if not exists accounts(id text primary key, ord integer, data text)");
        db.execSQL("create table if not exists cats(id text primary key, ord integer, data text)");
        db.execSQL("create table if not exists meta(key text primary key, value text)");
        db.execSQL("create table if not exists sync(key text primary key, value integer)");
        db.execSQL("create table if not exists changes(kind text, id text, rev integer, primary key(kind, id))");
        rev = number("rev");
        floor = number("floor");
        // the clock as the first number: a database started anew is always ahead of the one before
        if (rev == 0) {
            rev = floor = System.currentTimeMillis();
            store("rev", rev);
            store("floor", floor);
        }
    }

    private long number(String key) {
        Cursor c = db.rawQuery("select value from sync where key = ?", new String[]{key});
        try {
            return c.moveToNext() ? c.getLong(0) : 0;
        } finally {
            c.close();
        }
    }

    private void store(String key, long value) {
        db.execSQL("insert or replace into sync(key, value) values(?, ?)", new Object[]{key, value});
    }

    /** Cheap: asked every couple of seconds by every open page. */
    long revision() {
        return rev;
    }

    /** Everything as one JSON document, or "" when nothing was ever written. */
    synchronized String load() throws JSONException {
        JSONObject meta = new JSONObject();
        Cursor c = db.rawQuery("select key, value from meta", null);
        try {
            while (c.moveToNext()) meta.put(c.getString(0), c.getString(1));
        } finally {
            c.close();
        }
        if (meta.length() == 0) return "";
        return new JSONObject().put("meta", meta).put("accounts", list("accounts")).put("cats", list("cats"))
                .put("tx", operations("")).put("rev", rev).toString();
    }

    /** One setting as stored (JSON text), or null. */
    synchronized String meta(String key) {
        Cursor c = db.rawQuery("select value from meta where key = ?", new String[]{key});
        try {
            return c.moveToNext() ? c.getString(0) : null;
        } finally {
            c.close();
        }
    }

    private JSONArray list(String table) throws JSONException {
        JSONArray out = new JSONArray();
        Cursor c = db.rawQuery("select data from " + table + " order by ord", null);
        try {
            while (c.moveToNext()) out.put(new JSONObject(c.getString(0)));
        } finally {
            c.close();
        }
        return out;
    }

    private boolean empty() {
        Cursor c = db.rawQuery("select count(*) from meta", null);
        try {
            return c.moveToNext() && c.getLong(0) == 0;
        } finally {
            c.close();
        }
    }

    /** What changed after a revision, or everything ("full") when that is not known any more. */
    synchronized String since(long from) throws JSONException {
        JSONObject out = new JSONObject().put("rev", rev);
        if (from == rev) return out.toString();
        JSONObject meta = new JSONObject();
        if (from < floor || from > rev) {
            Cursor c = db.rawQuery("select key, value from meta", null);
            try {
                while (c.moveToNext()) meta.put(c.getString(0), c.getString(1));
            } finally {
                c.close();
            }
            // just reset: the phone is about to write a new start
            if (meta.length() == 0) return out.put("empty", true).toString();
            return out.put("full", true).put("meta", meta).put("accounts", list("accounts")).put("cats", list("cats"))
                    .put("tx", operations("")).toString();
        }
        JSONArray del = new JSONArray(), delMeta = new JSONArray();
        Cursor c = db.rawQuery("select kind, id, (select count(*) from tx where tx.id = changes.id) from changes"
                + " where rev > " + from, null);
        try {
            while (c.moveToNext()) {
                String kind = c.getString(0), id = c.getString(1);
                if (kind.equals("accounts") || kind.equals("cats")) out.put(kind, list(kind));
                else if (kind.equals("tx")) {
                    if (c.getLong(2) == 0) del.put(id);
                } else {
                    String v = meta(id);
                    if (v == null) delMeta.put(id);
                    else meta.put(id, v);
                }
            }
        } finally {
            c.close();
        }
        return out.put("tx", operations(" where id in (select id from changes where kind = 'tx' and rev > " + from + ")"))
                .put("del", del).put("meta", meta).put("delMeta", delMeta).toString();
    }

    private JSONArray operations(String where) throws JSONException {
        JSONArray out = new JSONArray();
        Cursor c = db.rawQuery("select id, date, t, type, acc, to_acc, cat, byn, amt, to_amt, note, extra"
                + " from tx" + where + " order by date, t, rowid", null);
        try {
            while (c.moveToNext()) {
                JSONObject x = c.isNull(FIELDS.length) ? new JSONObject() : new JSONObject(c.getString(FIELDS.length));
                for (int i = 0; i < FIELDS.length; i++) {
                    if (c.isNull(i)) continue;
                    if (!NUMERIC[i]) x.put(FIELDS[i], c.getString(i));
                    else if (c.getType(i) == Cursor.FIELD_TYPE_FLOAT) x.put(FIELDS[i], c.getDouble(i));
                    else x.put(FIELDS[i], c.getLong(i));
                }
                out.put(x);
            }
        } finally {
            c.close();
        }
        return out;
    }

    /**
     * Applies a page's changes in one transaction. "base" is the revision they were made on: when
     * it is not the current one nothing is written. Without a base only an empty database is
     * written to (the first start, moving from version 1).
     * Returns {"ok": true or false, "rev": the current revision}.
     */
    synchronized String write(String delta) throws JSONException {
        JSONObject d = new JSONObject(delta);
        boolean fresh = d.has("base") ? d.getLong("base") == rev : empty();
        if (!fresh) return answer(false);
        long next = rev + 1;
        boolean any = false;
        db.beginTransaction();
        try {
            for (String k : new String[]{"accounts", "cats"}) {
                if (!d.has(k)) continue;
                replaceList(k, d.getJSONArray(k));
                any = touch(k, "", next);
            }
            JSONArray tx = d.getJSONArray("tx");
            for (int i = 0; i < tx.length(); i++) {
                insert(tx.getJSONObject(i));
                any = touch("tx", tx.getJSONObject(i).getString("id"), next);
            }
            JSONArray del = d.getJSONArray("del");
            for (int i = 0; i < del.length(); i++) {
                db.execSQL("delete from tx where id = ?", new Object[]{del.getString(i)});
                any = touch("tx", del.getString(i), next);
            }
            JSONObject meta = d.getJSONObject("meta");
            for (Iterator<String> k = meta.keys(); k.hasNext(); ) {
                String key = k.next();
                db.execSQL("insert or replace into meta(key, value) values(?, ?)", new Object[]{key, meta.getString(key)});
                any = touch("meta", key, next);
            }
            JSONArray gone = d.getJSONArray("delMeta");
            for (int i = 0; i < gone.length(); i++) {
                db.execSQL("delete from meta where key = ?", new Object[]{gone.getString(i)});
                any = touch("meta", gone.getString(i), next);
            }
            if (any) store("rev", next);
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        // only now: a failed commit must not leave a revision nobody wrote
        if (any) rev = next;
        return answer(true);
    }

    private String answer(boolean ok) throws JSONException {
        return new JSONObject().put("ok", ok).put("rev", rev).toString();
    }

    private boolean touch(String kind, String id, long at) {
        db.execSQL("insert or replace into changes(kind, id, rev) values(?, ?, ?)", new Object[]{kind, id, at});
        return true;
    }

    private void insert(JSONObject x) throws JSONException {
        Object[] row = new Object[FIELDS.length + 1];
        JSONObject extra = new JSONObject();
        for (Iterator<String> k = x.keys(); k.hasNext(); ) {
            String key = k.next();
            Object v = x.get(key);
            int i = column(key);
            if (i >= 0 && NUMERIC[i] && v instanceof Number) {
                Number n = (Number) v;
                row[i] = n instanceof Integer || n instanceof Long ? (Object) n.longValue() : (Object) n.doubleValue();
            } else if (i >= 0 && !NUMERIC[i] && v instanceof String) {
                row[i] = v;
            } else {
                extra.put(key, v);
            }
        }
        row[FIELDS.length] = extra.length() == 0 ? null : extra.toString();
        StringBuilder names = new StringBuilder(), marks = new StringBuilder();
        for (String n : COLUMNS) {
            names.append(n).append(", ");
            marks.append("?, ");
        }
        db.execSQL("insert or replace into tx(" + names + "extra) values(" + marks + "?)", row);
    }

    private static int column(String field) {
        for (int i = 0; i < FIELDS.length; i++) if (FIELDS[i].equals(field)) return i;
        return -1;
    }

    private void replaceList(String table, JSONArray items) throws JSONException {
        db.execSQL("delete from " + table);
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.getJSONObject(i);
            db.execSQL("insert or replace into " + table + "(id, ord, data) values(?, ?, ?)",
                    new Object[]{o.getString("id"), i, o.toString()});
        }
    }

    synchronized void compact() {
        db.execSQL("vacuum");
    }

    synchronized void close() {
        db.close();
    }

    synchronized void reset() {
        long next = rev + 1;
        db.beginTransaction();
        try {
            for (String t : new String[]{"tx", "accounts", "cats", "meta", "changes"}) db.execSQL("delete from " + t);
            store("rev", next);
            store("floor", next);
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        rev = floor = next;
    }
}
