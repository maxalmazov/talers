package by.finance.app;

import java.io.File;

public class MainActivity extends android.content.Context {
    boolean locked;
    String pending = "secret";
    byte[] imported = {1};
    File dir;
    File getFilesDir() { return dir; }
    File getCacheDir() { return dir; }
    void runOnUiThread(Runnable r) { r.run(); }
    void save(String name, byte[] bytes) { Fakes.note("save"); }
    void js(String code) { Fakes.note("js " + code); }
    void unlocked() { locked = false; }
    void lockNow() { locked = true; }
    void startPc(boolean secure) { Fakes.note("startPc"); }
    void stopPc() { }
    void pickFile() { Fakes.note("pickFile"); }
    void pickPhotos() { Fakes.note("pickPhotos"); }
    void savePhotos(String name) { Fakes.note("savePhotos"); }
    void load(byte[] b) { }
    void driveConnect() { Fakes.note("driveConnect"); }
    void addPhoto(String s) { Fakes.note("addPhoto"); }
    void biometric(String a, String b, String c) { }
    void recover(String a, String b) { }
    void hideFromRecents(boolean on) { }
    boolean canUseBiometrics() { return false; }
    boolean deviceSecure() { return false; }
    void paintBars(int color, boolean dark) { }
    void zoom(int percent) { }
    void startActivity(android.content.Intent i) { }
    int checkPermission(String p, int pid, int uid) { return 0; }
    void requestPermissions(String[] p, int code) { }
}
