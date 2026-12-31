package android.content;
import java.util.HashMap;
/** Preferences kept in memory. */
public class SharedPreferences {
    public final HashMap<String, Object> map = new HashMap<>();
    public boolean contains(String k) { return map.containsKey(k); }
    public boolean getBoolean(String k, boolean d) { return map.containsKey(k) ? (Boolean) map.get(k) : d; }
    public int getInt(String k, int d) { return map.containsKey(k) ? (Integer) map.get(k) : d; }
    public long getLong(String k, long d) { return map.containsKey(k) ? (Long) map.get(k) : d; }
    public String getString(String k, String d) { return map.containsKey(k) ? (String) map.get(k) : d; }
    public Editor edit() { return new Editor(); }
    public class Editor {
        public Editor putBoolean(String k, boolean v) { map.put(k, v); return this; }
        public Editor putInt(String k, int v) { map.put(k, v); return this; }
        public Editor putLong(String k, long v) { map.put(k, v); return this; }
        public Editor putString(String k, String v) { map.put(k, v); return this; }
        public Editor remove(String k) { map.remove(k); return this; }
        public Editor clear() { map.clear(); return this; }
        public boolean commit() { return true; }
    }
}
