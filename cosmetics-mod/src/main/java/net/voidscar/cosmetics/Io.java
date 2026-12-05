package net.voidscar.cosmetics;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * The one background thread for file reads, JSON and starting web requests, so the game's tick and
 * render threads never do any of it. Low priority; it sleeps between jobs.
 */
final class Io {
    private Io() {}

    static final ScheduledExecutorService POOL = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "voidscar-io");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY);
        return t;
    });

    /** Runs job every period ms, forever; a job that throws is logged and runs again next time. */
    static void every(long periodMs, Runnable job) {
        POOL.scheduleWithFixedDelay(() -> {
            try { job.run(); }
            catch (Throwable e) { VoidscarCosmetics.LOG.warn("[Voidscar] Background job failed: {}", e.toString()); }
        }, periodMs, periodMs, TimeUnit.MILLISECONDS);
    }

    static void run(Runnable job) {
        POOL.execute(() -> {
            try { job.run(); }
            catch (Throwable e) { VoidscarCosmetics.LOG.warn("[Voidscar] Background job failed: {}", e.toString()); }
        });
    }
}
