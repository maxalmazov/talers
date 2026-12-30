package android.database;
/** JDBC stand-in for Android's interface, only for tests. */
public interface DatabaseErrorHandler {
    void onCorruption(android.database.sqlite.SQLiteDatabase db);
}
