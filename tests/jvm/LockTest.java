package by.finance.app;

/** LockPolicy: when the PIN is asked for. Run by tests/sync_test.py. */
public class LockTest {
    static void ok(boolean cond, String what) {
        if (!cond) throw new AssertionError(what);
    }

    public static void main(String[] args) {
        long left = 1000000, soon = left + 14000, late = left + 16000, hour = left + 3600000;
        ok(!LockPolicy.lockOnReturn(false, left, 0, soon), "a quick switch");
        ok(LockPolicy.lockOnReturn(false, left, 0, late), "away longer than the grace period");
        ok(!LockPolicy.lockOnReturn(true, left, 0, late), "away because of the computer");
        ok(!LockPolicy.lockOnReturn(true, left, 0, hour), "an hour at the computer");
        // the connection ended while the app was in the background: the usual rule, for the whole time away
        ok(LockPolicy.lockOnReturn(false, left, 0, hour), "the rule is back after the connection");
        ok(!LockPolicy.lockOnReturn(false, 0, 0, late), "never left");
        ok(!LockPolicy.lockOnReturn(false, 0, late, soon), "the camera is open");
        ok(LockPolicy.lockOnReturn(false, 0, soon, late), "the camera was left open");
        ok(LockPolicy.lockOnStart(true, false, true), "a start with a PIN");
        ok(LockPolicy.lockOnStart(true, true, false), "locked before: stays locked with a computer too");
        ok(!LockPolicy.lockOnStart(true, true, true), "Android made the screen anew during the connection");
        ok(!LockPolicy.lockOnStart(false, false, false), "no PIN");
        System.out.println("lock policy: ok");
    }
}
