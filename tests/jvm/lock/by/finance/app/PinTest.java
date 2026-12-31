package by.finance.app;

import android.content.Context;
import android.os.SystemClock;
import android.provider.Settings;

/** The real Lock.java: the pause after wrong PINs. Run by tests/lock_test.py. */
public class PinTest {
    static void is(String got, String want, String what) {
        if (!got.equals(want)) throw new AssertionError(what + ": " + got + ", not " + want);
    }

    public static void main(String[] args) {
        Context c = new Context();
        SystemClock.now = 1000000;
        Settings.Global.boots = 7;
        Lock.set(c, "1234");
        for (int i = 0; i < 4; i++) is(Lock.check(c, "0000"), "no", "a free try");
        is(Lock.check(c, "0000"), "wait:30", "the fifth wrong PIN");
        is(Lock.check(c, "1234"), "wait:30", "no look at the PIN during the pause");
        // the wall clock plays no part: only the time since the start of the phone
        SystemClock.now += 29000;
        is(Lock.check(c, "1234"), "wait:1", "the pause is not over");
        // a restart of the phone does not lift it
        Settings.Global.boots = 8;
        SystemClock.now = 5000;
        is(Lock.check(c, "1234"), "wait:30", "after a restart");
        SystemClock.now += 30000;
        is(Lock.check(c, "1234"), "ok", "the right PIN after the pause");
        for (int i = 0; i < 4; i++) is(Lock.check(c, "0000"), "no", "the count started anew");

        // every five wrong PINs make the pause longer
        String[] waits = {"30", "30", "30", "30", "30", "60", "60", "60", "60", "60", "300", "300", "300", "300", "300",
                "900", "900", "900", "900", "900", "3600", "3600"};
        for (String w : waits) {
            is(Lock.check(c, "0000"), "wait:" + w, "a later wrong PIN");
            SystemClock.now += Long.parseLong(w) * 1000;
        }
        is(Lock.check(c, "1234"), "ok", "and the right one still opens");

        // left by an earlier version: five wrong PINs and only a moment by the wall clock
        c.prefs.map.put("fails", 5);
        c.prefs.map.put("until", System.currentTimeMillis() - 1);
        is(Lock.check(c, "1234"), "wait:30", "the pause begins anew after the update");
        System.out.println("pause after wrong PINs: ok");
    }
}
