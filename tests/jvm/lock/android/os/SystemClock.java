package android.os;
/** The time since the phone started, set by the test. */
public class SystemClock {
    public static long now;
    public static long elapsedRealtime() { return now; }
}
