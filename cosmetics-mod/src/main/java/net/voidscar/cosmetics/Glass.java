package net.voidscar.cosmetics;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.resources.Identifier;

import java.util.HashMap;
import java.util.Map;

/**
 * Voidscar glass buttons on the title screen, the pause menu and Voidscar's own screens: translucent
 * dark glass (rgba(14, 10, 26, 0.72)) with a 1px edge in the theme colour that glows and grows a
 * little when you point at it. Only how the buttons are drawn changes; they work exactly the same.
 * Every other screen keeps the game's (or your resource pack's) buttons.
 */
public final class Glass {
    private Glass() {}

    private static final Identifier CIRCLE = Identifier.fromNamespaceAndPath("voidscar_cosmetics", "textures/gui/glass/circle.png");
    private static final int MAX_RING = 24;
    private static final Identifier[] RINGS = new Identifier[MAX_RING + 1];
    static {
        for (int r = 2; r <= MAX_RING; r++) RINGS[r] = Identifier.fromNamespaceAndPath("voidscar_cosmetics", "textures/gui/glass/ring" + r + ".png");
    }
    static final int GLASS = 0xB80E0A1A; // rgba(14, 10, 26, 0.72)

    private static boolean broken = false;
    /** How "pointed at" each button is (0..1), so hovering eases in and out. */
    private static final Map<Long, float[]> HOVER = new HashMap<>();
    private static long lastFrame = 0;

    /** True on the screens Voidscar themes. */
    static boolean themed(Screen s) {
        if (broken || s == null) return false;
        if (s instanceof TitleScreen) return Theme.titleScreen();
        if (s instanceof PauseScreen) return Theme.pauseMenu();
        return s instanceof VoidscarScreen;
    }

    /** GuiGraphics.blitSprite: true if we drew the button ourselves. */
    public static boolean sprite(GuiGraphics g, Identifier id, int x, int y, int w, int h, int color) {
        if (!"minecraft".equals(id.getNamespace()) || !id.getPath().startsWith("widget/button")) return false;
        if (!themed(Minecraft.getInstance().screen) || w < 4 || h < 4) return false;
        float a = ((color >>> 24) & 255) / 255F;
        if (a <= 0.01F) return true;
        try {
            String p = id.getPath();
            int state = p.endsWith("_highlighted") ? 1 : p.endsWith("_disabled") ? 2 : 0;
            button(g, x, y, w, h, state, a);
            return true;
        } catch (Throwable t) {
            broken = true;
            VoidscarCosmetics.warnOnce("glass buttons", t);
            return false;
        }
    }

    static void button(GuiGraphics g, int x, int y, int w, int h, int state, float a) {
        long now = System.currentTimeMillis();
        float dt = lastFrame == 0 ? 0.016F : Math.min(0.1F, (now - lastFrame) / 1000F);
        if (now != lastFrame) { lastFrame = now; if (HOVER.size() > 256) HOVER.clear(); }
        long key = ((long) x << 42) ^ ((long) y << 21) ^ w;
        float[] hv = HOVER.computeIfAbsent(key, k -> new float[] {0});
        hv[0] += ((state == 1 ? 1F : 0F) - hv[0]) * Math.min(1F, dt * 14F);
        float p = hv[0];
        int primary = Theme.primary(), accent = Theme.accent();
        // the "lift": the panel grows by up to 2% and glows
        int grow = Math.round(p * Math.max(1F, w * 0.01F));
        int gx = x - grow, gy = y - Math.round(p), gw = w + grow * 2, gh = h + Math.round(p) * 2;
        int r = Math.min(gh / 2, 4);
        if (p > 0.02F) for (int k = 3; k >= 1; k--) ring(g, gx - k, gy - k, gw + 2 * k, gh + 2 * k, r + k, alpha(primary, Math.round(p * a * (38 - k * 10))));
        int face = state == 2 ? alpha(mix(GLASS, 0x000000, 0.35F), Math.round(0x90 * a))
            : alpha(mix(GLASS & 0xFFFFFF, primary, 0.06F + 0.16F * p), Math.round(((GLASS >>> 24) + 0x18 * p) * a));
        fill(g, gx, gy, gw, gh, r, face);
        if (state != 2) g.fill(gx + r, gy + 1, gx + gw - r, gy + 2, alpha(0xFFFFFF, Math.round((0x16 + 0x18 * p) * a))); // the top's shine
        int edge = state == 2 ? alpha(0xFFFFFF, Math.round(0x22 * a)) : alpha(mix(primary, accent, 0.25F * p), Math.round((0x70 + 0x8F * p) * a));
        ring(g, gx, gy, gw, gh, r, edge);
    }

    // ------------------------------------------------------------------ shapes
    static void fill(GuiGraphics g, int x, int y, int w, int h, int r, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        r = Math.min(r, Math.min(w, h) / 2);
        if (r < 2) { g.fill(x, y, x + w, y + h, argb); return; }
        g.blit(RenderPipelines.GUI_TEXTURED, CIRCLE, x, y, 0F, 0F, r, r, 32, 32, 64, 64, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, CIRCLE, x + w - r, y, 32F, 0F, r, r, 32, 32, 64, 64, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, CIRCLE, x, y + h - r, 0F, 32F, r, r, 32, 32, 64, 64, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, CIRCLE, x + w - r, y + h - r, 32F, 32F, r, r, 32, 32, 64, 64, argb);
        g.fill(x + r, y, x + w - r, y + h, argb);
        g.fill(x, y + r, x + r, y + h - r, argb);
        g.fill(x + w - r, y + r, x + w, y + h - r, argb);
    }

    static void ring(GuiGraphics g, int x, int y, int w, int h, int r, int argb) {
        if (w <= 1 || h <= 1 || (argb >>> 24) == 0) return;
        r = Math.min(Math.min(r, MAX_RING), Math.min(w, h) / 2);
        if (r < 2) {
            g.fill(x, y, x + w, y + 1, argb);
            g.fill(x, y + h - 1, x + w, y + h, argb);
            g.fill(x, y + 1, x + 1, y + h - 1, argb);
            g.fill(x + w - 1, y + 1, x + w, y + h - 1, argb);
            return;
        }
        Identifier t = RINGS[r];
        int q = 4 * r, size = 8 * r;
        g.blit(RenderPipelines.GUI_TEXTURED, t, x, y, 0F, 0F, r, r, q, q, size, size, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, t, x + w - r, y, q, 0F, r, r, q, q, size, size, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, t, x, y + h - r, 0F, q, r, r, q, q, size, size, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, t, x + w - r, y + h - r, q, q, r, r, q, q, size, size, argb);
        g.fill(x + r, y, x + w - r, y + 1, argb);
        g.fill(x + r, y + h - 1, x + w - r, y + h, argb);
        g.fill(x, y + r, x + 1, y + h - r, argb);
        g.fill(x + w - 1, y + r, x + w, y + h - r, argb);
    }

    static int alpha(int rgb, int a) { return (Math.max(0, Math.min(255, a)) << 24) | (rgb & 0xFFFFFF); }
    static int mix(int a, int b, float t) {
        int r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
        int g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
        int bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
        return (r << 16) | (g << 8) | bl;
    }
}
