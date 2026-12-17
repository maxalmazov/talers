package by.finance.app;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Iterator;

/**
 * The app's storage. Operations have real columns; accounts, categories and settings are
 * small and stored as JSON. Any field without a column goes to "extra", so nothing is lost.
 */
final class FinanceDb {
    private static final String[] FIELDS = {"id", "date", "t", "type", "acc", "to", "cat", "byn", "amt", "toAmt", "note"};
    private static final String[] COLUMNS = {"id", "date", "t", "type", "acc", "to_acc", "cat", "byn", "amt", "to_amt", "note"};
    private static final boolean[] NUMERIC = {false, false, true, true, false, false, false, true, true, true, false};

    private final SQLiteDatabase db;

    FinanceDb(SQLiteDatabase db) {
        this.db = db;
        db.execSQL("create table if not exists tx(id text primary key, date text, t integer, type integer,"
                + " acc text, to_acc text, cat text, byn integer, amt integer, to_amt integer, note text, extra text)");
        db.execSQL("create index if not exists tx_date on tx(date, t)");
        db.execSQL("create table if not exists accounts(id text primary key, ord integer, data text)");
        db.execSQL("create table if not exists cats(id text primary key, ord integer, data text)");
        db.execSQL("create table if not exists meta(key text primary key, value text)");
    }

    /** Everything as one JSON document, or "" when nothing was ever written. */
    String load() throws JSONException {
        JSONObject meta = new JSONObject();
        Cursor c = db.rawQuery("select key, value from meta", null);
        try {
            while (c.moveToNext()) meta.put(c.getString(0), c.getString(1));
        } finally {
            c.close();
        }
        if (meta.length() == 0) return "";
        return new JSONObject().put("meta", meta).put("accounts", list("accounts")).put("cats", list("cats"))
                .put("tx", operations()).toString();
    }

    /** One setting as stored (JSON text), or null. */
    String meta(String key) {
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

    private JSONArray operations() throws JSONException {
        JSONArray out = new JSONArray();
        Cursor c = db.rawQuery("select id, date, t, type, acc, to_acc, cat, byn, amt, to_amt, note, extra"
                + " from tx order by date, t, rowid", null);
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

    /** Applies the changes since the last save in one transaction. */
    void write(String delta) throws JSONException {
        JSONObject d = new JSONObject(delta);
        db.beginTransaction();
        try {
            if (d.has("accounts")) replaceList("accounts", d.getJSONArray("accounts"));
            if (d.has("cats")) replaceList("cats", d.getJSONArray("cats"));
            JSONArray tx = d.getJSONArray("tx");
            for (int i = 0; i < tx.length(); i++) insert(tx.getJSONObject(i));
            JSONArray del = d.getJSONArray("del");
            for (int i = 0; i < del.length(); i++) db.execSQL("delete from tx where id = ?", new Object[]{del.getString(i)});
            JSONObject meta = d.getJSONObject("meta");
            for (Iterator<String> k = meta.keys(); k.hasNext(); ) {
                String key = k.next();
                db.execSQL("insert or replace into meta(key, value) values(?, ?)", new Object[]{key, meta.getString(key)});
            }
            JSONArray gone = d.getJSONArray("delMeta");
            for (int i = 0; i < gone.length(); i++) db.execSQL("delete from meta where key = ?", new Object[]{gone.getString(i)});
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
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

    void compact() {
        db.execSQL("vacuum");
    }

    void close() {
        db.close();
    }

    void reset() {
        for (String t : new String[]{"tx", "accounts", "cats", "meta"}) db.execSQL("delete from " + t);
    }
}
