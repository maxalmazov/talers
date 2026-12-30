package android.content;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;
/** Enough for FinanceDb.get to compile; the tests open their database themselves. */
public abstract class Context {
    public static final int MODE_PRIVATE = 0;
    public abstract Context getApplicationContext();
    public abstract SQLiteDatabase openOrCreateDatabase(String name, int mode, Object factory);
    public abstract boolean deleteDatabase(String name);
    public File getDatabasePath(String name) { throw new UnsupportedOperationException(); }
    public SQLiteDatabase openOrCreateDatabase(String name, int mode, Object factory, android.database.DatabaseErrorHandler handler) {
        return openOrCreateDatabase(name, mode, factory);
    }
}
