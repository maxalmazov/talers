package by.finance.app;

import android.accounts.Account;
import android.accounts.AccountManager;
import android.accounts.AccountManagerCallback;
import android.accounts.AccountManagerFuture;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import java.util.Collections;
import java.net.NetworkInterface;
import java.net.InetAddress;
import java.net.Inet4Address;
import android.app.KeyguardManager;
import java.util.concurrent.Executor;
import android.os.SystemClock;
import android.os.CancellationSignal;
import android.os.Build;
import android.hardware.biometrics.BiometricPrompt;
import android.content.DialogInterface;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.File;
import java.io.OutputStream;

/** A WebView with the app inside, plus the system file dialogs. */
public class MainActivity extends Activity {
    private static final int PICK = 1, CREATE = 2, GALLERY = 3, CAMERA = 4, ACCOUNT = 5, RECOVER = 6, PHOTOS = 7;
    private WebView web;
    private Bridge bridge;
    /** Waiting for the PIN. */
    volatile boolean locked;
    /** Until when a screen the app opened itself (camera, file dialog) does not lock it. */
    private long ownScreenUntil;
    private long leftAt;
    /** The app was unlocked in this process: see LockPolicy.lockOnStart. */
    private static boolean open;
    String pending = "";
    byte[] imported;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        PcService.screen = this;
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        // the page may be enlarged with the fingers, without the system's buttons over it
        web.getSettings().setBuiltInZoomControls(true);
        web.getSettings().setDisplayZoomControls(false);
        zoom(100);
        web.setWebChromeClient(new WebChromeClient());
        bridge = new Bridge(this);
        web.addJavascriptInterface(bridge, "Store");
        locked = LockPolicy.lockOnStart(Lock.enabled(this), PcService.active(), open);
        open = !locked;
        hideFromRecents(Lock.enabled(this));
        web.loadUrl("file:///android_asset/index.html");
        setContentView(web);
        web.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int l, int t, int r, int bottom, int ol, int ot, int or, int ob) {
                keepLeftEdge(v);
            }
        });
    }

    /**
     * With gesture navigation a swipe from the left edge is "back". Android lets an app keep a band of
     * at most 200 dp of each edge for itself: the middle of the left edge opens the side menu there.
     * Called by reflection: the method is API 29 and the build compiles against an older android.jar.
     */
    private static void keepLeftEdge(View v) {
        if (Build.VERSION.SDK_INT < 29 || v.getHeight() == 0) return;
        float dp = v.getResources().getDisplayMetrics().density;
        int band = (int) (200 * dp), top = Math.max(0, (v.getHeight() - band) / 2);
        try {
            View.class.getMethod("setSystemGestureExclusionRects", java.util.List.class).invoke(v,
                java.util.Collections.singletonList(new android.graphics.Rect(0, top, (int) (28 * dp), top + band)));
        } catch (Exception e) {
            // older or unusual systems: the edge stays the system's
        }
    }

    /** The phone's address on Wi-Fi or its own hotspot; never the mobile network. */
    private static InetAddress localAddress() throws Exception {
        for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!n.isUp() || !n.getName().matches("(wlan|swlan|ap|eth)\\d.*|softap.*")) continue;
            for (InetAddress a : Collections.list(n.getInetAddresses()))
                if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a;
        }
        return null;
    }

    /** Turns the connection on; one that is on already stays as it is and is only shown again. */
    void startPc(boolean secure) {
        if (PcService.active()) {
            js("window.pcResume && pcResume(true)");
            return;
        }
        WebServer server = null;
        try {
            InetAddress address = localAddress();
            if (address != null) {
                WebServer.Tls tls = null;
                if (secure) {
                    // never quietly without encryption: the user may turn it off in the settings
                    try { tls = PcKeys.make(this, address); }
                    catch (Exception e) {
                        js("window.onPc('','tls')");
                        return;
                    }
                }
                server = new WebServer(new PcApi(this, new Bridge(this, true)), address, 8080, 8443, tls);
            }
        } catch (Exception ignored) { }
        if (server == null) {
            js("window.onPc('','')");
            return;
        }
        PcService.start(this, server);
        // the notification is how the connection is turned off without opening the app
        if (Build.VERSION.SDK_INT >= 33 && checkPermission("android.permission.POST_NOTIFICATIONS",
                android.os.Process.myPid(), android.os.Process.myUid()) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
        js("window.onPc('" + server.url() + "','" + server.code + "')");
    }

    /** The answer to the question about notifications asked for the reminders. */
    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code == 2 && results.length > 0)
            js("window.onRemindersAnswer && window.onRemindersAnswer("
                    + (results[0] == PackageManager.PERMISSION_GRANTED) + ")");
    }

    void stopPc() {
        PcService.stop(this);
    }

    void pcLoggedIn() {
        js("window.onPcLogin && onPcLogin()");
    }

    /** The page takes over what the computer changed last; it is never reloaded, a form may be open. */
    void pcStopped() {
        js("window.pcEnded && pcEnded()");
    }

    @Override
    protected void onDestroy() {
        if (PcService.screen == this) PcService.screen = null;
        super.onDestroy();
    }

    void js(final String code) {
        runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(code, null); } });
    }

    /** The app's own size of text on top of the one set for the whole phone. */
    void zoom(final int percent) {
        final int text = Math.round(percent * getResources().getConfiguration().fontScale);
        runOnUiThread(new Runnable() { public void run() { web.getSettings().setTextZoom(text); } });
    }

    void paintBars(final int color, final boolean dark) {
        runOnUiThread(new Runnable() {
            public void run() {
                getWindow().setStatusBarColor(color);
                getWindow().setNavigationBarColor(color);
                getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : 0x2000 | 0x10);
            }
        });
    }

    void pickFile() {
        open(PICK);
    }

    void pickPhotos() {
        open(PHOTOS);
    }

    private void open(int request) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        startActivityForResult(i, request);
    }

    private void readPhotos(final Uri uri) {
        new Thread() { public void run() {
            int added = -1;
            try { added = PhotoArchive.read(getContentResolver().openInputStream(uri), Photos.dir(MainActivity.this)); }
            catch (Exception ignored) { }
            js("window.onPhotosBack(" + added + ")");
        } }.start();
    }

    /** The system's account chooser, then Google's own consent screen. */
    void driveConnect() {
        startActivityForResult(AccountManager.newChooseAccountIntent(null, null, new String[]{"com.google"},
                null, null, null, null), ACCOUNT);
    }

    private void driveConsent(final String name) {
        AccountManager.get(this).getAuthToken(new Account(name, "com.google"), DriveSync.SCOPE, null, this,
                new AccountManagerCallback<Bundle>() {
                    public void run(AccountManagerFuture<Bundle> f) {
                        try {
                            if (f.getResult().getString(AccountManager.KEY_AUTHTOKEN) == null) throw new Exception("consent");
                            DriveSync.prefs(MainActivity.this).edit().putString("account", name).putString("error", "").commit();
                            if (DriveSync.prefs(MainActivity.this).getInt("every", 0) == 0) DriveSync.schedule(MainActivity.this, 1);
                            js("window.onDriveConnected()");
                        } catch (Exception e) {
                            DriveSync.prefs(MainActivity.this).edit().putString("error", String.valueOf(e.getMessage())).commit();
                            js("window.onDrive()");
                        }
                    }
                }, null);
    }

    /** A file chosen by the user or restored from Drive. */
    void load(byte[] bytes) throws Exception {
        boolean sqlite = bytes.length > 16 && new String(bytes, 0, 15, "US-ASCII").equals("SQLite format 3");
        imported = sqlite ? bytes : null;
        pending = sqlite ? bridge.readImport(bytes) : new String(bytes, "UTF-8");
        js("onImport(" + sqlite + ")");
    }

    @Override
    public void startActivityForResult(Intent intent, int request) {
        ownScreenUntil = SystemClock.elapsedRealtime() + 5 * 60 * 1000;
        super.startActivityForResult(intent, request);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (LockPolicy.lockOnReturn(PcService.active(), leftAt, ownScreenUntil, SystemClock.elapsedRealtime())) lock();
        leftAt = 0;
        // a computer may have changed the data meanwhile
        web.evaluateJavascript("window.syncNow && syncNow()", null);
    }

    /** From Bridge: the PIN or a finger was right. */
    void unlocked() {
        locked = false;
        open = true;
    }

    /** "Lock now" in the settings; works with a computer connected too. */
    void lockNow() {
        runOnUiThread(new Runnable() { public void run() { lock(); } });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (locked) web.evaluateJavascript("window.lockResume && lockResume()", null);
    }

    private void lock() {
        ownScreenUntil = 0;
        if (!Lock.enabled(this)) return;
        locked = true;
        open = false;
        // nothing is shown until the lock screen is up
        web.setVisibility(View.INVISIBLE);
        web.evaluateJavascript("window.showLock ? (showLock(false), 'up') : 'missing'", new ValueCallback<String>() {
            public void onReceiveValue(String done) {
                // fail closed: without the lock screen the page starts again, and start-up locks it
                if ("\"up\"".equals(done)) web.setVisibility(View.VISIBLE);
                else {
                    web.reload();
                    web.postDelayed(new Runnable() { public void run() { lock(); } }, 1500);
                }
            }
        });
    }

    /**
     * Keeps the records out of the list of recent apps. Before Android 13 the only way is to mark
     * the window as secure, which also forbids screenshots while the PIN is on.
     */
    void hideFromRecents(boolean hide) {
        if (Build.VERSION.SDK_INT < 33) {
            if (hide) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            return;
        }
        try {
            Activity.class.getMethod("setRecentsScreenshotEnabled", boolean.class).invoke(this, !hide);
        } catch (Exception ignored) { }
    }

    boolean canUseBiometrics() {
        return Build.VERSION.SDK_INT >= 28 && (getPackageManager().hasSystemFeature("android.hardware.fingerprint")
                || getPackageManager().hasSystemFeature("android.hardware.biometrics.face"));
    }

    boolean deviceSecure() {
        return ((KeyguardManager) getSystemService(KEYGUARD_SERVICE)).isDeviceSecure();
    }

    /** A forgotten PIN: the phone's own screen lock proves the owner. */
    void recover(final String title, final String text) {
        runOnUiThread(new Runnable() {
            @SuppressWarnings("deprecation")
            public void run() {
                Intent i = ((KeyguardManager) getSystemService(KEYGUARD_SERVICE))
                        .createConfirmDeviceCredentialIntent(title, text);
                if (i != null) startActivityForResult(i, RECOVER);
            }
        });
    }

    /** The system's biometric dialog; purpose is "unlock" or "enable". */
    void biometric(final String title, final String cancel, final String purpose) {
        runOnUiThread(new Runnable() {
            public void run() {
                if (Build.VERSION.SDK_INT < 28) return;
                Executor ui = new Executor() {
                    public void execute(Runnable r) { runOnUiThread(r); }
                };
                new BiometricPrompt.Builder(MainActivity.this).setTitle(title)
                        .setNegativeButton(cancel, ui, new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int which) { js("window.onBio(false,'" + purpose + "')"); }
                        }).build()
                        .authenticate(new CancellationSignal(), ui, new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                if ("enable".equals(purpose)) Lock.setBiometrics(MainActivity.this, true);
                                else unlocked();
                                js("window.onBio(true,'" + purpose + "')");
                            }

                            @Override
                            public void onAuthenticationError(int code, CharSequence text) {
                                js("window.onBio(false,'" + purpose + "')");
                            }
                        });
            }
        });
    }

    @Override
    protected void onStop() {
        // with a computer connected its changes are fetched first
        web.evaluateJavascript("window.syncNow && syncNow(), window.stageCloud && stageCloud()", null);
        if (ownScreenUntil < SystemClock.elapsedRealtime()) leftAt = SystemClock.elapsedRealtime();
        super.onStop();
    }

    void addPhoto(final String source) {
        runOnUiThread(new Runnable() {
            public void run() {
                Intent i;
                if ("camera".equals(source)) {
                    Photos.capture(MainActivity.this).delete();
                    i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    i.putExtra(MediaStore.EXTRA_OUTPUT, PhotoProvider.CAPTURE);
                    i.setClipData(ClipData.newRawUri("", PhotoProvider.CAPTURE));
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                } else {
                    i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("image/*");
                }
                try {
                    startActivityForResult(i, "camera".equals(source) ? CAMERA : GALLERY);
                } catch (ActivityNotFoundException e) {
                    web.evaluateJavascript("window.onPhoto('')", null);
                }
            }
        });
    }

    /** Scales the picture off the UI thread; uri is null for a camera shot. */
    private void storePhoto(final Uri uri) {
        new Thread() { public void run() {
            File file = Photos.capture(MainActivity.this);
            String name = "";
            try {
                if (uri != null) Io.write(file, Io.readAll(getContentResolver().openInputStream(uri)));
                name = Photos.add(MainActivity.this, file);
            } catch (Exception | OutOfMemoryError ignored) { }
            file.delete();
            js("window.onPhoto(" + JSONObject.quote(name) + ")");
        } }.start();
    }

    /** Asks where to put a file, then writes it. */
    void save(String name, byte[] bytes) {
        try { Outgoing.keep(getCacheDir(), bytes); }
        catch (java.io.IOException e) {
            Toast.makeText(this, "⚠ " + Outgoing.failed(bridge.lang()), Toast.LENGTH_LONG).show();
            return;
        }
        askWhere(name);
    }

    /** The photos go straight to the kept file: they need not fit in memory. */
    void savePhotos(String name) {
        try { PhotoArchive.write(Photos.dir(this), Outgoing.file(getCacheDir())); }
        catch (java.io.IOException e) {
            Outgoing.drop(getCacheDir());
            Toast.makeText(this, "⚠ " + Outgoing.failed(bridge.lang()), Toast.LENGTH_LONG).show();
            return;
        }
        askWhere(name);
    }

    private void askWhere(String name) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/octet-stream");
        i.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(i, CREATE);
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        ownScreenUntil = 0;
        if (result != RESULT_OK) {
            if (req == CREATE) Outgoing.drop(getCacheDir());
            return;
        }
        if (req == RECOVER) {
            unlocked();
            js("window.onRecover()");
            return;
        }
        if (req == CAMERA) {
            storePhoto(null);
            return;
        }
        if (data == null) return;
        if (req == ACCOUNT) {
            driveConsent(data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME));
            return;
        }
        if (req == GALLERY) {
            storePhoto(data.getData());
            return;
        }
        Uri uri = data.getData();
        if (req == CREATE) {
            write(uri);
            return;
        }
        if (req == PHOTOS) {
            readPhotos(uri);
            return;
        }
        try {
            load(Io.readAll(getContentResolver().openInputStream(uri), Io.IMPORT_MAX));
        } catch (Io.TooBig e) {
            js("window.onImportTooBig()");
        } catch (Exception e) {
            Toast.makeText(this, "⚠ " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    /** Writes the kept file to the chosen place; an empty or half-written document is not left there. */
    private void write(Uri uri) {
        boolean opened = false;
        try {
            java.io.InputStream in = Outgoing.take(getCacheDir());
            try {
                OutputStream o = getContentResolver().openOutputStream(uri, "wt");
                opened = true;
                try { PhotoArchive.copy(in, o, Long.MAX_VALUE); }
                finally { o.close(); }
            } finally { in.close(); }
            Toast.makeText(this, "✓", Toast.LENGTH_SHORT).show();
            web.evaluateJavascript("window.onSaved && window.onSaved()", null);
        } catch (Exception e) {
            try {
                // a file chosen to be replaced and not touched yet stays
                if (opened || empty(uri)) android.provider.DocumentsContract.deleteDocument(getContentResolver(), uri);
            } catch (Exception ignored) { }
            Toast.makeText(this, "⚠ " + Outgoing.failed(bridge.lang()), Toast.LENGTH_LONG).show();
        } finally {
            Outgoing.drop(getCacheDir());
        }
    }

    private boolean empty(Uri uri) throws java.io.IOException {
        java.io.InputStream in = getContentResolver().openInputStream(uri);
        try { return in.read() < 0; }
        finally { in.close(); }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("goBack()", new ValueCallback<String>() {
            public void onReceiveValue(String handled) {
                if ("true".equals(handled)) return;
                // closing the screen must not end a computer connection
                if (!PcService.active()) finish();
                else moveTaskToBack(true);
            }
        });
    }
}
