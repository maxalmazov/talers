package by.finance.app;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.*;

/**
 * Payment reminders: the list from the web part is kept here and a job looks at it a few times a
 * day, also while the app is closed. Without the notification permission nothing is shown, and
 * the payment calendar in the app works as before.
 */
final class Reminders {
    private static final int JOB = 7;
    private static final String CHANNEL = "payments";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    /** Replaces the list; schedules the job while there is anything to remind of. */
    static void set(Context c, String json) throws Exception {
        JSONArray all = new JSONArray(json);
        SharedPreferences p = prefs(c);
        Set<String> shown = ReminderQueue.keep(all, p.getStringSet("shown", new HashSet<String>()));
        p.edit().putString("list", all.toString()).putStringSet("shown", shown).commit();
        JobScheduler jobs = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (all.length() == 0) {
            jobs.cancel(JOB);
            return;
        }
        jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(c, ReminderJob.class))
                .setPeriodic(4 * 3600 * 1000L).setPersisted(true).build());
        check(c);
    }

    /** Shows what is due and not shown yet. */
    static synchronized void check(Context c) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && c.checkPermission("android.permission.POST_NOTIFICATIONS",
                    android.os.Process.myPid(), android.os.Process.myUid()) != PackageManager.PERMISSION_GRANTED)
                return;
            SharedPreferences p = prefs(c);
            JSONArray all = new JSONArray(p.getString("list", "[]"));
            Set<String> shown = new HashSet<String>(p.getStringSet("shown", new HashSet<String>()));
            String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
            for (JSONObject r : ReminderQueue.due(all, today, shown)) {
                post(c, r.getString("id").hashCode(), r.getString("title"), r.optString("text"));
                shown.add(r.getString("id"));
            }
            p.edit().putStringSet("shown", shown).commit();
        } catch (Exception ignored) {
            // a damaged list waits for the app to hand over a new one
        }
    }

    @SuppressWarnings("deprecation")
    private static void post(Context c, int id, String title, String text) throws Exception {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b = new Notification.Builder(c);
        if (Build.VERSION.SDK_INT >= 26) {
            // channels came with Android 8, which the old android.jar used for building does not know
            Class<?> channel = Class.forName("android.app.NotificationChannel");
            Object ch = channel.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, title, 3);
            NotificationManager.class.getMethod("createNotificationChannel", channel).invoke(nm, ch);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, CHANNEL);
        }
        PendingIntent open = PendingIntent.getActivity(c, 2, c.getPackageManager().getLaunchIntentForPackage(c.getPackageName()),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        nm.notify(id, b.setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(title).setContentText(text)
                .setContentIntent(open).setAutoCancel(true).getNotification());
    }
}
