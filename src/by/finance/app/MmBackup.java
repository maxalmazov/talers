package by.finance.app;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;

/** Money Manager .mmbak files: reading one, remembering it, and writing a new one. */
final class MmBackup {
    private final Context context;

    MmBackup(Context context) {
        this.context = context;
    }

    private File baseFile() {
        return new File(context.getFilesDir(), "base.mmbak");
    }

    boolean hasBase() {
        return baseFile().exists();
    }

    void keepBase(byte[] bytes) {
        if (!Io.replace(baseFile(), bytes)) throw new RuntimeException("base");
    }

    /** The last imported file; before the first import, an empty template with the same schema. */
    byte[] base() throws IOException {
        return Io.readAll(hasBase() ? new FileInputStream(baseFile()) : context.getAssets().open("template.mmbak"));
    }

    private static JSONArray query(SQLiteDatabase db, String sql) {
        Cursor c = db.rawQuery(sql, null);
        try {
            JSONArray rows = new JSONArray();
            while (c.moveToNext()) {
                JSONArray r = new JSONArray();
                for (int i = 0; i < c.getColumnCount(); i++) r.put(c.isNull(i) ? "" : c.getString(i));
                rows.put(r);
            }
            return rows;
        } finally {
            c.close();
        }
    }

    /** Reads a Money Manager backup; the SQL lives in data/moneymanager.js so both sides stay in step. */
    String read(byte[] bytes, JSONObject sql) throws Exception {
        File f = new File(context.getCacheDir(), "import.db");
        Io.write(f, bytes);
        SQLiteDatabase db = SQLiteDatabase.openDatabase(f.getPath(), null, SQLiteDatabase.OPEN_READWRITE);
        try {
            JSONObject res = new JSONObject();
            JSONArray names = sql.names();
            for (int i = 0; i < names.length(); i++) {
                String name = names.getString(i);
                try {
                    res.put(name, query(db, sql.getString(name)));
                } catch (android.database.sqlite.SQLiteException e) {
                    // files of older Money Manager versions have no tag tables
                    if (!name.startsWith("tags") && !name.startsWith("txtags")) throw e;
                }
            }
            return res.toString();
        } finally {
            db.close();
            f.delete();
        }
    }

    /**
     * A copy of the base file with ops applied in one transaction. Any failing statement throws,
     * nothing is returned, and the temporary file goes.
     */
    byte[] build(JSONArray ops) throws Exception {
        File f = new File(context.getCacheDir(), "export.db");
        try {
            Io.write(f, base());
            apply(f, ops);
            return Io.readAll(new FileInputStream(f));
        } finally {
            f.delete();
        }
    }

    private static void apply(File f, JSONArray ops) throws Exception {
        SQLiteDatabase db = SQLiteDatabase.openDatabase(f.getPath(), null,
                SQLiteDatabase.OPEN_READWRITE | SQLiteDatabase.NO_LOCALIZED_COLLATORS);
        try {
            db.disableWriteAheadLogging();
            db.beginTransaction();
            try {
                for (int i = 0; i < ops.length(); i++) {
                    JSONArray op = ops.getJSONArray(i), a = op.getJSONArray(1);
                    Object[] args = new Object[a.length()];
                    for (int k = 0; k < args.length; k++) args[k] = a.isNull(k) ? null : a.get(k);
                    db.execSQL(op.getString(0), args);
                }
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
        } finally {
            db.close();
        }
    }
}
