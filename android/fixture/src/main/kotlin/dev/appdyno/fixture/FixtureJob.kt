package dev.appdyno.fixture

/** A job that ends at once: what a count of jobs must read, and a line in the log that says which job ran. */
class FixtureJob : android.app.job.JobService() {
    override fun onStartJob(params: android.app.job.JobParameters?): Boolean {
        android.util.Log.i("appdyno-fixture", "job ${params?.jobId} ran")
        return false
    }

    override fun onStopJob(params: android.app.job.JobParameters?) = false
}
