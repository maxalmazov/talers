package android.provider;
/** How many times the phone has started, set by the test. */
public class Settings {
    public static class Global {
        public static int boots;
        public static int getInt(Object resolver, String name, int def) { return boots; }
    }
}
