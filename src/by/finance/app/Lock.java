package by.finance.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/** The entry PIN: only a salted hash is kept, and guessing is slowed down. */
final class Lock {
    private static final int FREE_TRIES = 5;
    private static final long PAUSE = 30000;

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
                    .putInt("fails", 0).remove("until").commit();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    /** "ok", "no", or "wait:seconds". */
    static String check(Context c, String pin) {
        SharedPreferences p = prefs(c);
        long now = System.currentTimeMillis(), until = p.getLong("until", 0);
        if (until > now && until - now <= PAUSE) return "wait:" + ((until - now) / 1000 + 1);
        try {
            byte[] salt = Base64.decode(p.getString("salt", ""), Base64.NO_WRAP);
            if (MessageDigest.isEqual(hash(pin, salt), Base64.decode(p.getString("hash", ""), Base64.NO_WRAP))) {
                p.edit().putInt("fails", 0).remove("until").commit();
                return "ok";
            }
        } catch (Exception e) {
            return "no";
        }
        int fails = p.getInt("fails", 0) + 1;
        SharedPreferences.Editor edit = p.edit().putInt("fails", fails);
        if (fails >= FREE_TRIES) edit.putLong("until", now + PAUSE);
        edit.commit();
        return fails >= FREE_TRIES ? "wait:" + PAUSE / 1000 : "no";
    }

    static void clear(Context c) {
        prefs(c).edit().clear().commit();
    }
}
