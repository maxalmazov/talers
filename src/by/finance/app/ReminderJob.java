package by.finance.app;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** The periodic look at payment reminders. */
public class ReminderJob extends JobService {
    @Override
    public boolean onStartJob(JobParameters params) {
        Reminders.check(getApplicationContext(), params.getJobId());
        return false;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return false;
    }
}
