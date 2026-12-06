package net.voidscar.client;

/** The one call the mixin makes into this mod. */
public final class Hooks {
    private Hooks() {}
    /** A pong from the server for a ping we sent at sentMillis (System.nanoTime() / 1e6). */
    public static void pong(long sentMillis) { Ping.pong(sentMillis); }
}
