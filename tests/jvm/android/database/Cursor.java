package android.database;
/** The part of android.database.Cursor that FinanceDb uses, for tests on a desktop JVM. */
public interface Cursor {
    int FIELD_TYPE_FLOAT = 2;
    boolean moveToNext();
    boolean isNull(int i);
    int getType(int i);
    String getString(int i);
    long getLong(int i);
    double getDouble(int i);
    void close();
}
