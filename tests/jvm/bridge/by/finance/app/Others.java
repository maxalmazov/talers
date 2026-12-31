package by.finance.app;

import java.io.*;
import org.json.JSONArray;

final class MmBackup {
    MmBackup(MainActivity a) { }
    String read(byte[] b, org.json.JSONObject sql) { Fakes.note("read"); return "{}"; }
    boolean hasBase() { return false; }
    byte[] base() { return new byte[0]; }
    void keepBase(byte[] b) { Fakes.note("keepBase"); }
    byte[] build(JSONArray ops) { Fakes.note("build"); return new byte[0]; }
}

final class Secret {
    Secret(MainActivity a) { }
    boolean set(String k) { Fakes.note("setKey"); return true; }
    String get() { return "sk-0123456789"; }
    void clear() { Fakes.note("clearKey"); }
}

final class Drive {
    String list(String f) { return "[]"; }
    String folder() { return ""; }
    byte[] download(String id) { return new byte[0]; }
}

final class DriveSync {
    interface Task<T> { T run(Drive d) throws Exception; }
    static android.content.SharedPreferences prefs(MainActivity a) { return new android.content.SharedPreferences(); }
    static void dropStaged(MainActivity a) { Fakes.note("dropStaged"); }
    static void disconnect(MainActivity a) { Fakes.note("disconnect"); }
    static String status(MainActivity a) { return "{}"; }
    static void schedule(MainActivity a, int days) { Fakes.note("schedule"); }
    static void stage(MainActivity a, byte[] json, byte[] mmbak) { Fakes.note("stage"); }
    static void upload(MainActivity a) { Fakes.note("upload"); }
    static <T> T with(MainActivity a, Task<T> t) throws Exception { Fakes.note("drive"); return t.run(new Drive()); }
}

final class Photos {
    static java.io.File dir(MainActivity a) { Fakes.note("photos"); return a.dir; }
    static void keepOnly(MainActivity a, JSONArray names) { Fakes.note("keepOnly"); }
    static String dataUrl(MainActivity a, String n) { Fakes.note("photo"); return "data:secret"; }
}

final class Reminders {
    static void set(MainActivity a, String json) { Fakes.note("reminders"); }
}

final class PcService {
    static boolean active() { return false; }
    static String status() { return "{\"code\":\"123456\"}"; }
    static void labels(String a, String b, String c, String d) { }
    static void stop(android.content.Context c) { Fakes.note("pcStop"); }
}

final class PcKeys {
    static void forget(android.content.Context c) { Fakes.note("pcKeys"); }
}

final class Rates {
    static String url(String k) { return null; }
    static String download(String u, String post) { return ""; }
}

final class Claude {
    static String[] send(String k, String body) { Fakes.note("claude"); return new String[]{"200", ""}; }
}

final class Lock {
    static boolean enabled(MainActivity a) { return true; }
    static boolean biometrics(MainActivity a) { return false; }
    static void set(MainActivity a, String pin) { Fakes.note("setPin"); }
    static String check(MainActivity a, String pin) { return pin.equals("1234") ? "ok" : "no"; }
    static void clear(MainActivity a) { Fakes.note("clearPin"); }
    static void setBiometrics(MainActivity a, boolean on) { Fakes.note("bio"); }
}
