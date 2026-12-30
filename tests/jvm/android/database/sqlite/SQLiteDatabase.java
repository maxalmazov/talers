package android.database.sqlite;
import android.database.Cursor;
import java.sql.*;
/** JDBC stand-in for Android's class, only for tests. */
public class SQLiteDatabase {
    private final Connection c;
    private boolean ok;
    public SQLiteDatabase(String path) {
        try { c = DriverManager.getConnection("jdbc:sqlite:" + path); } catch (SQLException e) { throw new RuntimeException(e); }
    }
    public void execSQL(String sql) { execSQL(sql, new Object[0]); }
    public void execSQL(String sql, Object[] args) {
        try (PreparedStatement s = c.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) s.setObject(i + 1, args[i]);
            s.execute();
        } catch (SQLException e) { throw new RuntimeException(e); }
    }
    public Cursor rawQuery(String sql, String[] args) {
        try {
            final PreparedStatement s = c.prepareStatement(sql);
            if (args != null) for (int i = 0; i < args.length; i++) s.setString(i + 1, args[i]);
            final ResultSet r = s.executeQuery();
            return new Cursor() {
                public boolean moveToNext() { try { return r.next(); } catch (SQLException e) { throw new RuntimeException(e); } }
                private Object get(int i) { try { return r.getObject(i + 1); } catch (SQLException e) { throw new RuntimeException(e); } }
                public boolean isNull(int i) { return get(i) == null; }
                public int getType(int i) { Object o = get(i); return o instanceof Double ? FIELD_TYPE_FLOAT : 1; }
                public String getString(int i) { return String.valueOf(get(i)); }
                public long getLong(int i) { return ((Number) get(i)).longValue(); }
                public double getDouble(int i) { return ((Number) get(i)).doubleValue(); }
                public void close() { try { s.close(); } catch (SQLException e) { throw new RuntimeException(e); } }
            };
        } catch (SQLException e) { throw new RuntimeException(e); }
    }
    public boolean isOpen() { try { return !c.isClosed(); } catch (SQLException e) { throw new RuntimeException(e); } }
    public void close() { try { c.close(); } catch (SQLException e) { throw new RuntimeException(e); } }
    public void beginTransaction() { ok = false; try { c.setAutoCommit(false); } catch (SQLException e) { throw new RuntimeException(e); } }
    public void setTransactionSuccessful() { ok = true; }
    public void endTransaction() {
        try { if (ok) c.commit(); else c.rollback(); c.setAutoCommit(true); } catch (SQLException e) { throw new RuntimeException(e); }
    }
}
