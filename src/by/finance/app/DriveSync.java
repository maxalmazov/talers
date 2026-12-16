package by.finance.app;

import android.accounts.Account;
import android.accounts.AccountManager;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Backup to Google Drive with the account already on the phone (the usual Google consent screen).
 * The web part stages ready-made copies in files/cloud; uploading them needs no WebView,
 * so the scheduled job can do it while the app is closed.
 */
final class DriveSync {
    static final String SCOPE = "oauth2:https://www.googleapis.com/auth/drive.file";
    private static final String API = "https://www.googleapis.com";
    private static final int JOB = 1, KEEP = 30;

    interface Task<T> { T run(Drive drive) throws Exception; }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("drive", Context.MODE_PRIVATE);
    }

    private static File dir(Context c) {
        File d = new File(c.getFilesDir(), "cloud");
        d.mkdirs();
        return d;
    }

    static String status(Context c) {
        SharedPreferences p = prefs(c);
        try {
            return new JSONObject().put("account", p.getString("account", "")).put("every", p.getInt("every", 0))
                    .put("last", p.getLong("last", 0)).put("error", p.getString("error", "")).toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    /** Keeps the latest copies, named by the day they describe. */
    static void stage(Context c, byte[] json, byte[] mmbak) {
        Io.replace(new File(dir(c), "data.json"), json);
        File mm = new File(dir(c), "data.mmbak");
        if (mmbak == null) mm.delete();
        else Io.replace(mm, mmbak);
    }

    /** Runs one piece of work with a fresh enough token; a rejected token is renewed once. */
    static <T> T with(Context c, Task<T> task) throws Exception {
        String name = prefs(c).getString("account", "");
        if (name.length() == 0) throw new IOException("no account");
        AccountManager am = AccountManager.get(c);
        Account account = new Account(name, "com.google");
        for (int attempt = 0; ; attempt++) {
            String token = am.blockingGetAuthToken(account, SCOPE, true);
            if (token == null) throw new IOException("consent");
            try {
                return task.run(new Drive(API, token));
            } catch (Drive.Unauthorized e) {
                am.invalidateAuthToken("com.google", token);
                if (attempt > 0) throw e;
            }
        }
    }

    static synchronized boolean upload(final Context c) {
        final File json = new File(dir(c), "data.json"), mm = new File(dir(c), "data.mmbak");
        SharedPreferences p = prefs(c);
        if (!json.exists()) return true;
        try {
            with(c, new Task<Void>() {
                public Void run(Drive drive) throws Exception {
                    String folder = drive.folder();
                    String day = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(json.lastModified()));
                    drive.upload(folder, "Talers-" + day + ".json", Io.readAll(new FileInputStream(json)));
                    drive.prune(folder, ".json", KEEP);
                    if (mm.exists()) {
                        drive.upload(folder, "Talers-" + day + ".mmbak", Io.readAll(new FileInputStream(mm)));
                        drive.prune(folder, ".mmbak", KEEP);
                    }
                    return null;
                }
            });
            p.edit().putLong("last", System.currentTimeMillis()).putString("error", "").commit();
            return true;
        } catch (Exception e) {
            p.edit().putString("error", String.valueOf(e.getMessage())).commit();
            return false;
        }
    }

    /** every = 0 (off), 1 (daily) or 7 (weekly) days. */
    static void schedule(Context c, int every) {
        prefs(c).edit().putInt("every", every).commit();
        JobScheduler jobs = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        jobs.cancel(JOB);
        if (every > 0) jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(c, DriveJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)
                .setPeriodic(every * 24L * 3600 * 1000).build());
    }

    static void dropStaged(Context c) {
        for (String n : new String[]{"data.json", "data.mmbak"}) new File(dir(c), n).delete();
    }

    /** Forgets the account on this phone; files already on Drive stay. */
    static void disconnect(Context c) {
        schedule(c, 0);
        dropStaged(c);
        prefs(c).edit().clear().commit();
    }
}
