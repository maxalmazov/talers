package android.content;
/** Enough for Lock.java. */
public class Context {
    public static final int MODE_PRIVATE = 0;
    public final SharedPreferences prefs = new SharedPreferences();
    public SharedPreferences getSharedPreferences(String name, int mode) { return prefs; }
    public Object getContentResolver() { return null; }
}
