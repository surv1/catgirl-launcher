package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.protocol.ping.ServerboundPingRequestPacket;

/**
 * Your real ping, measured every two seconds: a ping request goes to the server (from the client
 * tick, never the render thread) and the time until its answer is the round trip, like the F3
 * network chart. The tab list's latency only changes when a server sends it (vanilla: every 30
 * seconds), so it's used only until the first answer, or if a server doesn't answer pings.
 * The HUD reads one int; nothing here runs per frame.
 */
final class Ping {
    private Ping() {}

    private static final long EVERY_MS = 2000, STALE_MS = 8000;
    private static volatile int measured = -1;
    private static volatile long answeredAt = 0;
    private static long sentAt = 0;
    private static ClientPacketListener lastConnection = null;

    /** Client tick: ask again every two seconds while connected and the Ping module is on. */
    static void tick(Minecraft mc) {
        ClientPacketListener c = mc.getConnection();
        if (c != lastConnection) { lastConnection = c; measured = -1; answeredAt = 0; sentAt = 0; }
        if (c == null || mc.player == null || !Settings.PING.on) return;
        long now = millis();
        if (now - sentAt < EVERY_MS) return;
        sentAt = now;
        c.send(new ServerboundPingRequestPacket(now));
    }

    /** The answer (network thread or main thread): sentMillis is the time we put in the request. */
    static void pong(long sentMillis) {
        long rtt = millis() - sentMillis;
        if (rtt < 0 || rtt > 60_000) return; // not one of ours
        measured = (int) rtt;
        answeredAt = millis();
    }

    /** The game's own clock (what Util.getMillis() returns), so the F3 network chart agrees with us. */
    private static long millis() { return System.nanoTime() / 1_000_000L; }

    /** Milliseconds, or -1 when not connected. */
    static int get(Minecraft mc) {
        if (mc.getConnection() == null || mc.player == null) return -1;
        if (measured >= 0 && millis() - answeredAt < STALE_MS) return measured;
        PlayerInfo info = mc.getConnection().getPlayerInfo(mc.player.getUUID());
        return info == null ? -1 : info.getLatency();
    }
}
