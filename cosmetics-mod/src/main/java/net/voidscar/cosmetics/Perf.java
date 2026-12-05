package net.voidscar.cosmetics;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;

/**
 * Voidscar's own frame-time meter: how many microseconds each frame spends in Voidscar code
 * (building cosmetics, drawing their geometry, posing walk styles and emotes, particles).
 *
 * Turn it on with the JVM flag -Dvoidscar.perf=true (Voidscar Launcher: Settings, Game, "Show
 * Voidscar render time"). Off, every timer call is one boolean check and nothing is drawn.
 */
public final class Perf {
    private Perf() {}

    public static final boolean ON = Boolean.getBoolean("voidscar.perf");

    private static long acc = 0, windowStart = System.nanoTime(), worstWindow = 0;
    private static double usPerFrame = 0;
    private static int players = 0, shownPlayers = 0;
    private static String text = "Voidscar: measuring...";

    /** Start a timed piece of work (0 when the meter is off). */
    public static long start() { return ON ? System.nanoTime() : 0L; }
    public static void stop(long t0) { if (t0 != 0L) acc += System.nanoTime() - t0; }
    static void drewPlayer() { if (ON) players++; }

    /** Once a second: the average per frame (time in the last second / frames in it). */
    private static void roll(Minecraft mc) {
        long now = System.nanoTime();
        if (now - windowStart < 1_000_000_000L) return;
        int fps = Math.max(1, mc.getFps());
        usPerFrame = acc / 1000.0 / fps;
        shownPlayers = Math.round(players / (float) fps);
        worstWindow = Math.max(worstWindow, (long) usPerFrame);
        text = String.format(java.util.Locale.ROOT, "Voidscar %.1f us/frame (%.3f ms) · %d with cosmetics · %d fps", usPerFrame, usPerFrame / 1000.0, shownPlayers, fps);
        if (Bench.ON || Boolean.getBoolean("voidscar.debugClicks"))
            VoidscarCosmetics.LOG.info("[Voidscar] perf us_per_frame={} players={} fps={}", String.format(java.util.Locale.ROOT, "%.1f", usPerFrame), shownPlayers, fps);
        acc = 0;
        players = 0;
        windowStart = now;
    }

    /** HUD: the meter in the bottom-right corner, green under 0.1 ms, amber under 0.5, red above. */
    static void draw(GuiGraphics g) {
        if (!ON) return;
        Minecraft mc = Minecraft.getInstance();
        roll(mc);
        int w = mc.font.width(text) + 8, x = g.guiWidth() - w - 2, y = g.guiHeight() - 14;
        int c = usPerFrame < 100 ? 0xFF86EFAC : usPerFrame < 500 ? 0xFFFDE68A : 0xFFFCA5A5;
        g.fill(x, y, x + w, y + 12, 0xB80C0A16);
        g.fill(x, y, x + w, y + 1, 0x24FFFFFF);
        g.drawString(mc.font, text, x + 4, y + 2, c, false);
    }
}
