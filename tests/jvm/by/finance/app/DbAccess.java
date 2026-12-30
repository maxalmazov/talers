package by.finance.app;
import android.database.sqlite.SQLiteDatabase;
/** Opens the package-private FinanceDb to the test runner. */
public class DbAccess {
    private final FinanceDb db;
    public DbAccess(SQLiteDatabase d) { db = new FinanceDb(d); }
    public String load() throws Exception { return db.load(); }
    /** The change as if made on the current data, for replaying a recorded list of them. */
    public void write(String s) throws Exception {
        db.write(new org.json.JSONObject(s).put("base", db.revision()).toString());
    }
    /** The change as it is, with its own base. */
    public String writeAs(String s) throws Exception { return db.write(s); }
    public String since(long rev) throws Exception { return db.since(rev); }
    public long revision() { return db.revision(); }
    public void reset() { db.reset(); }

    /* the static side: what Bridge calls, on a given context */
    public static boolean broken(android.content.Context c) { return FinanceDb.broken(c); }
    public static void startAnew(android.content.Context c) { FinanceDb.startAnew(c); }
    public static java.io.File damagedFile(android.content.Context c) { return FinanceDb.damagedFile(c); }
    public static boolean hasDamaged(android.content.Context c) { return FinanceDb.hasDamaged(c); }
    public static void forget(android.content.Context c) { FinanceDb.forgetDamaged(c); }
    /** As Bridge.dbWrite on a phone that was never written to. */
    public static boolean write(android.content.Context c, String s) throws Exception {
        boolean ok = FinanceDb.get(c).write(s).contains("\"ok\":true");
        if (ok) FinanceDb.written(c);
        return ok;
    }
    public static String load(android.content.Context c) throws Exception { return FinanceDb.get(c).load(); }
    /** As if the app was closed: what is only in memory is gone. */
    public static void restart() { FinanceDb.forgetProcess(); }
}
