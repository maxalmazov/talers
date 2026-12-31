package by.finance.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Base64;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/** The entry PIN: only a salted hash is kept, and guessing is slowed down. */
final class Lock {
    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("lock", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context c) {
        return prefs(c).contains("hash");
    }

    static boolean biometrics(Context c) {
        return enabled(c) && prefs(c).getBoolean("bio", false);
    }

    static void setBiometrics(Context c, boolean on) {
        prefs(c).edit().putBoolean("bio", on).commit();
    }

    private static byte[] hash(String pin, byte[] salt) throws Exception {
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1")
                .generateSecret(new PBEKeySpec(pin.toCharArray(), salt, 20000, 160)).getEncoded();
    }

    static void set(Context c, String pin) {
        if (!pin.matches("\\d{4}")) return;
        try {
            byte[] salt = new byte[16];
            new SecureRandom().nextBytes(salt);
            prefs(c).edit().putString("salt", Base64.encodeToString(salt, Base64.NO_WRAP))
                    .putString("hash", Base64.encodeToString(hash(pin, salt), Base64.NO_WRAP))
                    .putInt("fails", 0).remove("start").remove("boot").commit();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    /** Which start of the phone this is. */
    private static int boot(Context c) {
        /* Settings.Global.BOOT_COUNT, which the android.jar of the build does not name yet */
        return Settings.Global.getInt(c.getContentResolver(), "boot_count", 0);
    }

    /**
     * What is left of the pause, in milliseconds. It runs by the time since the phone started, which
     * setting the clock does not move. A restart of the phone begins the pause again: how much of it
     * had passed cannot be known.
     */
    private static long left(Context c, SharedPreferences p) {
        long pause = LockPolicy.pause(p.getInt("fails", 0));
        if (pause == 0) return 0;
        long now = SystemClock.elapsedRealtime(), start = p.getLong("start", -1);
        int boot = boot(c);
        if (start < 0 || start > now || p.getInt("boot", -1) != boot) {
            p.edit().putLong("start", now).putInt("boot", boot).commit();
            return pause;
        }
        return Math.max(0, start + pause - now);
    }

    /** "ok", "no", or "wait:seconds". */
    static String check(Context c, String pin) {
        SharedPreferences p = prefs(c);
        long left = left(c, p);
        if (left > 0) return "wait:" + (left + 999) / 1000;
        try {
            byte[] salt = Base64.decode(p.getString("salt", ""), Base64.NO_WRAP);
            if (MessageDigest.isEqual(hash(pin, salt), Base64.decode(p.getString("hash", ""), Base64.NO_WRAP))) {
                p.edit().putInt("fails", 0).remove("start").remove("boot").commit();
                return "ok";
            }
        } catch (Exception e) {
            return "no";
        }
        int fails = p.getInt("fails", 0) + 1;
        long pause = LockPolicy.pause(fails);
        SharedPreferences.Editor edit = p.edit().putInt("fails", fails);
        if (pause > 0) edit.putLong("start", SystemClock.elapsedRealtime()).putInt("boot", boot(c));
        edit.commit();
        return pause > 0 ? "wait:" + pause / 1000 : "no";
    }

    static void clear(Context c) {
        prefs(c).edit().clear().commit();
    }
}
