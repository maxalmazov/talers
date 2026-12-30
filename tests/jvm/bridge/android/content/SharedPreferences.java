package android.content;
public class SharedPreferences {
    public Editor edit() { return new Editor(); }
    public static class Editor {
        public Editor clear() { return this; }
        public Editor putString(String k, String v) { return this; }
        public boolean commit() { return true; }
    }
}
