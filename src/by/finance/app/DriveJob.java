package by.finance.app;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** The scheduled upload. */
public class DriveJob extends JobService {
    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread() { public void run() {
            DriveSync.upload(getApplicationContext());
            jobFinished(params, false);
        } }.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
