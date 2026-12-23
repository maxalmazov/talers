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
}
