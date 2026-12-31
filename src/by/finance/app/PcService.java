package by.finance.app;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import org.json.JSONObject;

/**
 * Keeps the server for a computer alive with the screen off or the app left, until the user
 * turns it off, the computer logs out or nothing is done there for half an hour. A foreground service with a notification, which is how Android allows that.
 */
public final class PcService extends Service {
    private static final String STOP = "by.finance.app.PC_STOP", CHANNEL = "pc";
    private static final int ID = 1;
    private static volatile WebServer server;
    private static String title = "Talers", text = "", stopLabel = "Stop", entered = "";
    /** When a computer last logged in, as the time of day; null before that. */
    private static String loginTime;
    private static PcService running;
    /** The screen to tell when the connection ends; null when there is none. */
    static MainActivity screen;
    private PowerManager.WakeLock awake;
    private WifiManager.WifiLock wifi;

    static void labels(String t, String x, String s, String e) {
        title = t;
        text = x;
        stopLabel = s;
        entered = e;
    }

    /** Tells the phone's owner: in the notification and, when the app is open, on the screen. */
    static void loggedIn() {
        if (server == null) return;
        loginTime = java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT).format(new java.util.Date());
        if (running != null) running.startForeground(ID, running.notification());
        if (screen != null) screen.pcLoggedIn();
    }

    static void start(Context c, WebServer s) {
        server = s;
        loginTime = null;
        c.startService(new Intent(c, PcService.class));
    }

    /** A computer may be connected: the server is on. */
    static boolean active() {
        return server != null;
    }

    static void stop(Context c) {
        if (server == null) return;
        server.stop();
        server = null;
        c.stopService(new Intent(c, PcService.class));
        if (screen != null) screen.pcStopped();
    }

    /** Address and code while connected, otherwise empty. */
    static String status() {
        WebServer s = server;
        if (s == null) return "";
        String cert = s.tls == null ? "" : ",\"first\":" + JSONObject.quote("http://" + s.plainHost)
                + ",\"sha1\":" + JSONObject.quote(s.tls.sha1) + ",\"sha256\":" + JSONObject.quote(s.tls.sha256);
        return "{\"url\":" + JSONObject.quote(s.url()) + ",\"code\":" + JSONObject.quote(s.code) + cert + "}";
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            stop(this);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (server == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        running = this;
        startForeground(ID, notification());
        if (awake == null) {
            awake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "talers:pc");
            awake.setReferenceCounted(false);
            awake.acquire();
            wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE))
                    .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "talers:pc");
            wifi.setReferenceCounted(false);
            wifi.acquire();
        }
        return START_NOT_STICKY;
    }

    @SuppressWarnings("deprecation")
    private Notification notification() {
        Notification.Builder b = new Notification.Builder(this);
        // channels came with Android 8, which the old android.jar used for building does not know
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                Class<?> channel = Class.forName("android.app.NotificationChannel");
                Object ch = channel.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, title, 2);
                NotificationManager.class.getMethod("createNotificationChannel", channel)
                        .invoke(getSystemService(NOTIFICATION_SERVICE), ch);
                Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, CHANNEL);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }
        int fixed = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent off = PendingIntent.getService(this, 0, new Intent(this, PcService.class).setAction(STOP), fixed);
        PendingIntent open = PendingIntent.getActivity(this, 1,
                getPackageManager().getLaunchIntentForPackage(getPackageName()), fixed);
        return b.setSmallIcon(android.R.drawable.stat_notify_sync).setContentTitle(title).setContentText(loginTime == null ? text : entered + " " + loginTime)
                .setContentIntent(open).setOngoing(true)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, stopLabel, off).build();
    }

    @Override
    public void onDestroy() {
        running = null;
        if (awake != null) {
            awake.release();
            wifi.release();
            awake = null;
        }
        stopForeground(true);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
