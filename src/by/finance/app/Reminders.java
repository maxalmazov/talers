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
 * Payment reminders: the list from the web part is kept here. A job set for the next hour that
 * something is due looks at it, also while the app is closed; a periodic one stands behind it.
 * Android may start either later than asked, to save the battery. Without the notification permission nothing is shown, and
 * the payment calendar in the app works as before.
 */
final class Reminders {
    private static final int JOB = 7;
    /** The one-off job of the next reminder, under one of two ids: the running one is not replaced. */
    private static final int NEXT = 8, NEXT_AFTER = 9;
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
            jobs.cancel(NEXT);
            jobs.cancel(NEXT_AFTER);
            return;
        }
        jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(c, ReminderJob.class))
                .setPeriodic(4 * 3600 * 1000L).setPersisted(true).build());
        check(c);
    }

    static void check(Context c) {
        check(c, 0);
    }

    /** Shows what is due and not shown yet, and sets the job of the next one. */
    static synchronized void check(Context c, int running) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && c.checkPermission("android.permission.POST_NOTIFICATIONS",
                    android.os.Process.myPid(), android.os.Process.myUid()) != PackageManager.PERMISSION_GRANTED)
                return;
            SharedPreferences p = prefs(c);
            JSONArray all = new JSONArray(p.getString("list", "[]"));
            Set<String> shown = new HashSet<String>(p.getStringSet("shown", new HashSet<String>()));
            SimpleDateFormat minute = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
            String[] now = minute.format(new Date()).split(" ");
            for (JSONObject r : ReminderQueue.due(all, now[0], now[1], shown)) {
                post(c, r);
                shown.add(r.getString("id"));
            }
            p.edit().putStringSet("shown", shown).commit();
            JobScheduler jobs = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            String next = ReminderQueue.next(all, now[0], now[1], shown);
            int id = running == NEXT ? NEXT_AFTER : NEXT;
            if (running != NEXT && running != NEXT_AFTER) jobs.cancel(NEXT_AFTER);
            if (next == null) {
                jobs.cancel(id);
                return;
            }
            long wait = Math.max(0, minute.parse(next).getTime() - System.currentTimeMillis());
            jobs.schedule(new JobInfo.Builder(id, new ComponentName(c, ReminderJob.class))
                    .setMinimumLatency(wait).setOverrideDeadline(wait + 15 * 60 * 1000L).setPersisted(true).build());
        } catch (Exception ignored) {
            // a damaged list waits for the app to hand over a new one
        }
    }

    /** The sum is in "text" only: a locked screen that hides private content shows "public". */
    @SuppressWarnings("deprecation")
    private static void post(Context c, JSONObject r) throws Exception {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        String title = r.getString("title"), text = r.optString("text");
        Notification.Builder b = builder(c, nm, r), locked = builder(c, nm, r);
        PendingIntent open = PendingIntent.getActivity(c, 2, c.getPackageManager().getLaunchIntentForPackage(c.getPackageName()),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        locked.setContentTitle(title).setContentText(r.optString("public"));
        nm.notify(r.getString("id").hashCode(), b.setContentTitle(title).setContentText(text)
                .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(locked.getNotification())
                .setContentIntent(open).setAutoCancel(true).getNotification());
    }

    @SuppressWarnings("deprecation")
    private static Notification.Builder builder(Context c, NotificationManager nm, JSONObject r) throws Exception {
        Notification.Builder b = new Notification.Builder(c);
        if (Build.VERSION.SDK_INT >= 26) {
            // channels came with Android 8, which the old android.jar used for building does not know;
            // creating one that exists renames it, so its name follows the language of the app
            Class<?> channel = Class.forName("android.app.NotificationChannel");
            Object ch = channel.getConstructor(String.class, CharSequence.class, int.class)
                    .newInstance(CHANNEL, r.optString("channel", "Talers"), 3);
            NotificationManager.class.getMethod("createNotificationChannel", channel).invoke(nm, ch);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, CHANNEL);
        }
        return b.setSmallIcon(android.R.drawable.ic_popup_reminder);
    }
}
