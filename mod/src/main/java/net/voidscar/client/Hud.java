package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.resources.Identifier;

/**
 * FPS, CPS and Ping on the HUD. Drawing a frame creates no objects and makes no network calls:
 * each number is compared with the one shown last frame, and only a changed number becomes new
 * text (Draw.Label, measured once). Backgrounds and the accent line come from one sprite sheet, so
 * the whole HUD is a single batch of quads plus its text. A module that's off costs one check.
 */
final class Hud {
    private Hud() {}

    static final int PAD = 4, H = 16;

    // ---------------------------------------------------------------- cached text
    private static final Draw.Label FPS_V = new Draw.Label(false, false), FPS_U = new Draw.Label(" fps", false, false);
    private static final Draw.Label PING_V = new Draw.Label(false, false), PING_U = new Draw.Label(" ms", false, false);
    private static final Draw.Label CPS_V = new Draw.Label(false, false), CPS_U = new Draw.Label(" cps", false, false);
    private static final Draw.Label SAMPLE_FPS = new Draw.Label("240", false, false), SAMPLE_CPS = new Draw.Label("9 | 4", false, false), SAMPLE_PING = new Draw.Label("38", false, false);
    private static int lastFps = -1, lastPing = -2, lastL = -1, lastR = -1, lastCpsMode = -1;

    // ---------------------------------------------------------------- placing
    static int x(Module m, int sw) { return Math.round(m.fx * Math.max(0, sw - m.w * m.scale)); }
    static int y(Module m, int sh) { return Math.round(m.fy * Math.max(0, sh - m.h * m.scale)); }

    /** Every frame (Fabric HUD layer). preview = drawn by the HUD editor, with sample values when there's no game data. */
    static void render(GuiGraphics g, boolean preview) {
        Minecraft mc = Minecraft.getInstance();
        if (!preview && (mc.options.hideGui || mc.player == null)) return;
        int sw = g.guiWidth(), sh = g.guiHeight();
        for (Module m : Settings.ALL) {
            if (!m.on) continue;
            int x = x(m, sw), y = y(m, sh);
            g.pose().pushMatrix();
            g.pose().translate(x, y);
            if (m.scale != 1F) g.pose().scale(m.scale, m.scale);
            draw(g, mc, m, preview && mc.player == null);
            g.pose().popMatrix();
        }
    }

    private static void draw(GuiGraphics g, Minecraft mc, Module m, boolean sample) {
        if (m == Settings.FPS) {
            pair(g, m, sample ? SAMPLE_FPS : fps(mc), m.bool("label") ? FPS_U : null, Draw.TEXT);
        } else if (m == Settings.CPS) {
            pair(g, m, sample ? SAMPLE_CPS : cps(m), CPS_U, Draw.TEXT);
        } else if (m == Settings.PING) {
            Draw.Label v = sample ? SAMPLE_PING : ping(mc);
            int p = sample ? 38 : lastPing;
            int c = p < 0 ? Draw.SUB : p < 80 ? 0xFF86EFAC : p < 160 ? 0xFFFDE68A : 0xFFFCA5A5;
            pair(g, m, v, m.bool("label") ? PING_U : null, c);
        }
    }

    /** The current text for each module (also shown live in the menu). */
    static Draw.Label fps(Minecraft mc) {
        int fps = mc.getFps(); // the game's own counter: what F3 shows, updated every second
        if (fps != lastFps) { lastFps = fps; FPS_V.set(Integer.toString(fps)); }
        return FPS_V;
    }

    static Draw.Label cps(Module m) {
        int l = Clicks.left(), r = Clicks.right(), mode = m.bool("right") ? 1 : 0;
        if (l != lastL || r != lastR || mode != lastCpsMode) {
            lastL = l; lastR = r; lastCpsMode = mode;
            CPS_V.set(mode == 1 ? l + " | " + r : Integer.toString(l));
        }
        return CPS_V;
    }

    static Draw.Label ping(Minecraft mc) {
        int p = Ping.get(mc);
        if (p != lastPing) { lastPing = p; PING_V.set(p < 0 ? "-" : Integer.toString(p)); }
        return PING_V;
    }

    // ---------------------------------------------------------------- pieces
    // one nine-slice sprite per piece (face, hairline and top highlight baked in, anti-aliased corners)
    static final Identifier GLASS = Identifier.fromNamespaceAndPath("voidscar", "hud/glass");
    // flat colour from the same atlas as the glass, so a whole HUD's backgrounds stay one batch
    // (a plain fill() uses another pipeline and splits the batch every time)
    static final Identifier SOLID = Identifier.fromNamespaceAndPath("voidscar", "hud/solid");

    private static void pair(GuiGraphics g, Module m, Draw.Label value, Draw.Label unit, int color) {
        boolean bg = m.bool("bg");
        int w = value.width() + (unit == null ? 0 : unit.width()) + PAD * 2;
        m.w = w; m.h = H;
        if (bg) {
            g.blitSprite(RenderPipelines.GUI_TEXTURED, GLASS, 0, 0, w, H);
            g.blitSprite(RenderPipelines.GUI_TEXTURED, SOLID, 1, 4, 1, H - 8, Draw.alpha(Draw.ACCENT, 0xC0)); // amethyst hairline
        }
        value.draw(g, PAD, 4, color);
        if (unit != null) unit.draw(g, PAD + value.width(), 4, Draw.SUB);
    }
}
