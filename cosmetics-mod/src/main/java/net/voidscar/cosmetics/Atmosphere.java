package net.voidscar.cosmetics;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.resources.Identifier;

import java.util.Random;

/**
 * The look of the title screen and loading screen in the Voidscar theme:
 * - the panorama sinks into a dark, theme-tinted night with a vignette;
 * - ambient particles drift over it (amethyst motes, crimson embers or void dust, per theme);
 * - the Minecraft logo becomes the Voidscar emblem and wordmark;
 * - the red Mojang loading screen becomes obsidian (#08060E) with the emblem and a glowing bar.
 */
public final class Atmosphere {
    private Atmosphere() {}

    static final Identifier EMBLEM = Identifier.fromNamespaceAndPath("voidscar_cosmetics", "textures/gui/emblem.png");
    static final Identifier WORDMARK = Identifier.fromNamespaceAndPath("voidscar_cosmetics", "textures/gui/wordmark.png");
    public static final int OBSIDIAN = 0x08060E;
    private static final Random R = new Random();

    // ------------------------------------------------------------------ the title screen's sky
    private static final int N = 70;
    private static final float[] px = new float[N], py = new float[N], vx = new float[N], vy = new float[N], life = new float[N], max = new float[N], size = new float[N];
    private static final boolean[] alt = new boolean[N];
    private static long last = 0;
    private static int lastW = 0, lastH = 0;

    /** After the panorama is drawn, on the title screen: darken, tint, and add the particles. */
    public static void afterPanorama(GuiGraphics g, int w, int h) {
        Minecraft mc = Minecraft.getInstance();
        if (!(mc.screen instanceof TitleScreen) || !Theme.titleScreen()) return;
        try {
            int primary = Theme.primary(), accent = Theme.accent();
            // night: dark obsidian over the panorama, a glow of the theme at the bottom, a vignette
            g.fillGradient(0, 0, w, h, 0xB808060E, 0xD808060E);
            g.fillGradient(0, h / 2, w, h, Glass.alpha(primary, 0x00), Glass.alpha(Glass.mix(OBSIDIAN, primary, 0.45F), 0x5A));
            int edge = Math.max(24, w / 7);
            for (int i = 0; i < edge; i += 2) {
                int a = Math.round(0x70 * (1 - i / (float) edge) * (1 - i / (float) edge));
                g.fill(i, 0, i + 2, h, Glass.alpha(OBSIDIAN, a));
                g.fill(w - i - 2, 0, w - i, h, Glass.alpha(OBSIDIAN, a));
            }
            particles(g, w, h, primary, accent);
        } catch (Throwable t) {
            VoidscarCosmetics.warnOnce("title atmosphere", t);
        }
    }

    private static void particles(GuiGraphics g, int w, int h, int primary, int accent) {
        String kind = Theme.particles();
        if ("none".equals(kind)) return;
        long now = System.nanoTime();
        float dt = last == 0 ? 0 : Math.min(0.1F, (now - last) / 1e9F);
        last = now;
        if (w != lastW || h != lastH) { lastW = w; lastH = h; for (int i = 0; i < N; i++) spawn(i, w, h, kind, true); }
        int count = "dust".equals(kind) ? N : "embers".equals(kind) ? 46 : 54;
        float t = (now / 1_000_000L % 1_000_000L) / 1000F;
        for (int i = 0; i < count; i++) {
            life[i] += dt;
            if (life[i] > max[i] || py[i] < -8 || px[i] < -8 || px[i] > w + 8) spawn(i, w, h, kind, false);
            float sway = "motes".equals(kind) ? (float) Math.sin(t * 0.8F + i) * 6F : "embers".equals(kind) ? (float) Math.sin(t * 2.3F + i * 1.7F) * 10F : 0;
            px[i] += (vx[i] + sway * 0.15F) * dt;
            py[i] += vy[i] * dt;
            float k = life[i] / max[i], fade = Math.min(1F, Math.min(k * 4F, (1 - k) * 3F));
            float twinkle = "motes".equals(kind) ? 0.6F + 0.4F * (float) Math.sin(t * 3F + i * 2.1F) : "embers".equals(kind) ? 0.7F + 0.3F * (float) Math.sin(t * 9F + i) : 1F;
            int c = "dust".equals(kind) ? Glass.mix(0xB9B4C8, primary, 0.3F) : alt[i] ? accent : primary;
            if ("embers".equals(kind)) c = Glass.mix(c, 0xFFB86B, 0.25F * (1 - k));
            float a = fade * twinkle * ("dust".equals(kind) ? 0.45F : 0.9F);
            int x = Math.round(px[i]), y = Math.round(py[i]), s = Math.max(1, Math.round(size[i]));
            if (!"dust".equals(kind)) Glass.fill(g, x - s - 1, y - s - 1, s * 2 + 2 + s, s * 2 + 2 + s, s + 1, Glass.alpha(c, Math.round(0x30 * a))); // soft glow
            g.fill(x, y, x + s, y + s, Glass.alpha(Glass.mix(c, 0xFFFFFF, 0.25F), Math.round(0xFF * a)));
        }
    }

    private static void spawn(int i, int w, int h, String kind, boolean anywhere) {
        px[i] = R.nextFloat() * w;
        life[i] = anywhere ? R.nextFloat() * 6F : 0;
        alt[i] = R.nextInt(3) == 0;
        switch (kind) {
            case "embers" -> { py[i] = anywhere ? R.nextFloat() * h : h + 4; vx[i] = (R.nextFloat() - 0.5F) * 8; vy[i] = -(14 + R.nextFloat() * 26); max[i] = 5 + R.nextFloat() * 5; size[i] = 1 + R.nextFloat(); }
            case "dust" -> { py[i] = R.nextFloat() * h; vx[i] = 3 + R.nextFloat() * 6; vy[i] = (R.nextFloat() - 0.5F) * 3; max[i] = 9 + R.nextFloat() * 8; size[i] = 1; if (!anywhere) px[i] = -4; }
            default -> { py[i] = anywhere ? R.nextFloat() * h : h * (0.4F + R.nextFloat() * 0.6F); vx[i] = (R.nextFloat() - 0.5F) * 4; vy[i] = -(4 + R.nextFloat() * 8); max[i] = 6 + R.nextFloat() * 6; size[i] = 1 + R.nextFloat() * 1.2F; }
        }
    }

    /** Behind the pause menu and Voidscar's screen in a world: obsidian, with the theme glowing at the bottom. */
    public static void veil(net.minecraft.client.gui.screens.Screen screen, GuiGraphics g, int w, int h) {
        if (Minecraft.getInstance().level == null || !Glass.themed(screen) || screen instanceof TitleScreen) return;
        try {
            g.fillGradient(0, 0, w, h, 0x5008060E, 0xA008060E);
            g.fillGradient(0, h * 2 / 3, w, h, Glass.alpha(Theme.primary(), 0), Glass.alpha(Theme.primary(), 0x30));
        } catch (Throwable t) {
            VoidscarCosmetics.warnOnce("pause veil", t);
        }
    }

    // ------------------------------------------------------------------ the logo
    /** Instead of the Minecraft logo (x, y, w, h: where it would be). */
    static void logo(GuiGraphics g, int x, int y, int w, int h) {
        int primary = Theme.primary();
        int cx = x + w / 2, eh = 38, ww = 170, wh = 21, gap = 6;  // emblem height, wordmark size in GUI pixels
        int total = eh + gap + ww, left = cx - total / 2, ey = y - 2, wy = y + (eh - wh) / 2 - 2;
        // a soft glow behind the emblem
        for (int k = 3; k >= 1; k--) Glass.fill(g, left - k * 3, ey - k * 3, eh + k * 6, eh + k * 6, eh / 2 + k * 3, Glass.alpha(primary, 10 + 6 * (3 - k)));
        g.blit(RenderPipelines.GUI_TEXTURED, EMBLEM, left, ey, 0F, 0F, eh, eh, 128, 128, 128, 128, 0xFFFFFFFF);
        int wx = left + eh + gap - (1024 - 682) / 2 * ww / 682; // the wordmark texture has empty space at its sides
        int fullW = ww * 1024 / 682;
        // glow in the theme colour, then the crisp white wordmark
        for (int[] o : new int[][] {{-1, 0}, {1, 0}, {0, -1}, {0, 1}})
            g.blit(RenderPipelines.GUI_TEXTURED, WORDMARK, wx + o[0], wy + o[1], 0F, 0F, fullW, wh, 1024, 128, 1024, 128, Glass.alpha(primary, 0x70));
        g.blit(RenderPipelines.GUI_TEXTURED, WORDMARK, wx, wy, 0F, 0F, fullW, wh, 1024, 128, 1024, 128, 0xFFF4F0FF);
    }

    /** Instead of "Java Edition" under the logo: the theme's name. */
    static void edition(GuiGraphics g, int x, int y, int w, int h) {
        Minecraft mc = Minecraft.getInstance();
        String s = Theme.name().toUpperCase();
        StringBuilder spaced = new StringBuilder();
        for (char c : s.toCharArray()) spaced.append(c).append(' ');
        String text = spaced.toString().trim();
        int tw = mc.font.width(text);
        g.drawString(mc.font, text, x + w / 2 - tw / 2, y + 3, Glass.alpha(Glass.mix(Theme.accent(), 0xFFFFFF, 0.35F), 0xD0), false);
    }

    // ------------------------------------------------------------------ the loading screen
    /** Instead of the Mojang Studios logo halves: the Voidscar emblem, once, in the middle. */
    static void loadingLogo(GuiGraphics g, int x, int y, int w, int h, int color) {
        Minecraft mc = Minecraft.getInstance();
        int sw = mc.getWindow().getGuiScaledWidth();
        if (x + w / 2 > sw / 2) return; // the right half: drawn already with the left
        int a = (color >>> 24) & 255;
        int size = Math.max(32, Math.min(96, h * 2));
        int ex = sw / 2 - size / 2, ey = y + h / 2 - size / 2;
        for (int k = 4; k >= 1; k--) Glass.fill(g, ex - k * 4, ey - k * 4, size + k * 8, size + k * 8, size / 2 + k * 4, Glass.alpha(Theme.primary(), Math.round(a / 255F * (8 + 5 * (4 - k)))));
        g.blit(RenderPipelines.GUI_TEXTURED, EMBLEM, ex, ey, 0F, 0F, size, size, 128, 128, 128, 128, (a << 24) | 0xFFFFFF);
    }

    /** The progress bar: a slim glowing gradient in the theme colours. */
    static void progressBar(GuiGraphics g, int x0, int y0, int x1, int y1, float progress, float alpha) {
        int a = Math.round(alpha * 255);
        int w = x1 - x0, h = Math.max(3, y1 - y0 - 4), y = y0 + (y1 - y0 - h) / 2;
        Glass.fill(g, x0, y, w, h, h / 2, Glass.alpha(0x1A1426, Math.round(a * 0.9F)));
        int fw = Math.max(h, Math.round(w * Math.max(0F, Math.min(1F, progress))));
        int primary = Theme.primary(), accent = Theme.accent();
        for (int k = 3; k >= 1; k--) Glass.fill(g, x0 - k, y - k, fw + 2 * k, h + 2 * k, h / 2 + k, Glass.alpha(primary, Math.round(a / 255F * (14 + 8 * (3 - k)))));
        int steps = Math.max(1, fw / 2);
        for (int i = 0; i < steps; i++) {
            int sx = x0 + i * fw / steps, ex = x0 + (i + 1) * fw / steps;
            g.fill(sx, y + 1, ex, y + h - 1, Glass.alpha(Glass.mix(primary, accent, i / (float) steps), a));
        }
        Glass.fill(g, x0, y, Math.min(fw, h), h, h / 2, Glass.alpha(primary, a));
        g.fill(x0 + h / 2, y + 1, x0 + fw - h / 2, y + 2, Glass.alpha(0xFFFFFF, Math.round(a * 0.25F)));
    }
}
