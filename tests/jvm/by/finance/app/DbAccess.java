package by.finance.app;
import android.database.sqlite.SQLiteDatabase;
/** Opens the package-private FinanceDb to the test runner. */
public class DbAccess {
    private final FinanceDb db;
    public DbAccess(SQLiteDatabase d) { db = new FinanceDb(d); }
    public String load() throws Exception { return db.load(); }
    public void write(String s) throws Exception { db.write(s); }
    public void reset() { db.reset(); }
}
