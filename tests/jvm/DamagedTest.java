import android.content.Context;
import android.database.DatabaseErrorHandler;
import android.database.sqlite.SQLiteDatabase;
import by.finance.app.DbAccess;
import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;

/** Runs the real FinanceDb on a file that is not a database; argument: an empty directory. */
public class DamagedTest {
    static File dir;

    /** Opens the way Android does: a corrupt file is handed to the handler and opened again. */
    static class Phone extends Context {
        public Context getApplicationContext() { return this; }
        public File getDatabasePath(String name) { return new File(dir, name); }
        public SQLiteDatabase openOrCreateDatabase(String name, int mode, Object factory) { throw new AssertionError("no handler"); }
        public SQLiteDatabase openOrCreateDatabase(String name, int mode, Object factory, DatabaseErrorHandler handler) {
            String path = getDatabasePath(name).getPath();
            SQLiteDatabase db = new SQLiteDatabase(path);
            try {
                db.rawQuery("select count(*) from sqlite_master", null).moveToNext();
            } catch (RuntimeException e) {
                handler.onCorruption(db);
                db = new SQLiteDatabase(path);
            }
            return db;
        }
        public boolean deleteDatabase(String name) { return getDatabasePath(name).delete(); }
    }

    static void ok(boolean b, String what) {
        if (!b) throw new AssertionError(what);
    }

    static final String WRITE = "{\"tx\":[],\"del\":[],\"meta\":{\"v\":\"2\"},\"delMeta\":[]}";

    public static void main(String[] a) throws Exception {
        dir = new File(a[0]);
        Context phone = new Phone();
        File file = new File(dir, "finance.db");
        byte[] garbage = new byte[8192];
        Arrays.fill(garbage, (byte) 'x');
        Files.write(file.toPath(), garbage);

        ok(DbAccess.broken(phone), "damage is noticed");
        ok(Arrays.equals(Files.readAllBytes(DbAccess.damagedFile(phone).toPath()), garbage), "the file is kept");
        ok(!DbAccess.damagedFile(phone).equals(file), "under another name");
        DbAccess.restart();
        ok(DbAccess.broken(phone), "still so after a restart, the new database being empty");

        DbAccess.startAnew(phone);
        ok(!DbAccess.broken(phone), "writes are taken once the user has chosen");
        DbAccess.restart();
        ok(DbAccess.broken(phone), "a choice nothing was written after is asked again");
        DbAccess.startAnew(phone);
        ok(DbAccess.write(phone, WRITE), "written");
        DbAccess.restart();
        ok(!DbAccess.broken(phone), "the choice survives a restart");
        ok(DbAccess.load(phone).contains("\"v\""), "and so does the data");
        ok(DbAccess.hasDamaged(phone), "the damaged file is still there");

        // a database that opens but cannot be read is put aside only when the user says so
        DbAccess.startAnew(phone);
        ok(new File(dir, "finance.db.damaged-2").exists() && new File(dir, "finance.db.damaged-1").exists(), "nothing is written over");
        DbAccess.forget(phone);
        ok(!DbAccess.hasDamaged(phone) && !DbAccess.broken(phone), "a reset removes the copies");
        System.out.println("a damaged database is put aside, not deleted: ok");
    }
}
