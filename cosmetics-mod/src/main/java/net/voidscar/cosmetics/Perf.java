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

    /** What the time went on: building (per player, each frame), drawing the geometry, posing walks/emotes, effects (per tick). */
    public static final int BUILD = 0, DRAW = 1, POSE = 2, FX = 3;
    private static final long[] ACC = new long[4];
    private static final double[] US = new double[4];
    /** Vertices written this second (counted only while the meter is on). */
    public static long verts = 0;
    private static long acc = 0, windowStart = System.nanoTime(), worstWindow = 0, vertsPerFrame = 0;
    private static double usPerFrame = 0;
    private static int players = 0, shownPlayers = 0;
    private static String text = "Voidscar: measuring...", detail = "";

    /** Start a timed piece of work (0 when the meter is off). */
    public static long start() { return ON ? System.nanoTime() : 0L; }
    public static void stop(long t0, int what) {
        if (t0 == 0L) return;
        long d = System.nanoTime() - t0;
        acc += d;
        ACC[what] += d;
    }
    static void drewPlayer() { if (ON) players++; }

    /** Once a second: the average per frame (time in the last second / frames in it). */
    private static void roll(Minecraft mc) {
        long now = System.nanoTime();
        if (now - windowStart < 1_000_000_000L) return;
        int fps = Math.max(1, mc.getFps());
        usPerFrame = acc / 1000.0 / fps;
        for (int i = 0; i < 4; i++) { US[i] = ACC[i] / 1000.0 / fps; ACC[i] = 0; }
        shownPlayers = Math.round(players / (float) fps);
        vertsPerFrame = verts / fps;
        worstWindow = Math.max(worstWindow, (long) usPerFrame);
        text = String.format(java.util.Locale.ROOT, "Voidscar %.3f ms/frame · %d players", usPerFrame / 1000.0, shownPlayers);
        detail = String.format(java.util.Locale.ROOT, "build %.0f  draw %.0f  pose %.0f  fx %.0f us · %.1fk verts", US[BUILD], US[DRAW], US[POSE], US[FX], vertsPerFrame / 1000.0);
        if (Bench.ON || Boolean.getBoolean("voidscar.debugClicks"))
            VoidscarCosmetics.LOG.info("[Voidscar] perf us_per_frame={} build={} draw={} pose={} fx={} verts={} players={} fps={}",
                String.format(java.util.Locale.ROOT, "%.1f", usPerFrame), Math.round(US[BUILD]), Math.round(US[DRAW]), Math.round(US[POSE]), Math.round(US[FX]), vertsPerFrame, shownPlayers, fps);
        acc = 0;
        verts = 0;
        players = 0;
        windowStart = now;
    }

    /** HUD: the meter in the bottom-right corner, green under 0.1 ms, amber under 0.5, red above. */
    static void draw(GuiGraphics g) {
        if (!ON) return;
        Minecraft mc = Minecraft.getInstance();
        roll(mc);
        // two short lines in the bottom-right corner, clear of the hotbar
        int w = Math.max(mc.font.width(text), mc.font.width(detail)) + 8, x = g.guiWidth() - w - 2, y = g.guiHeight() - 25;
        int c = usPerFrame < 100 ? 0xFF86EFAC : usPerFrame < 500 ? 0xFFFDE68A : 0xFFFCA5A5;
        g.fill(x, y, x + w, y + 23, 0xB80C0A16);
        g.fill(x, y, x + w, y + 1, 0x24FFFFFF);
        g.drawString(mc.font, text, x + 4, y + 3, c, false);
        g.drawString(mc.font, detail, x + 4, y + 13, 0xFF9A95AE, false);
    }
}
