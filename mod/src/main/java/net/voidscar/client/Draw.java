package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.resources.Identifier;

/**
 * Everything the menu and HUD draw with. Colours are plain ints, shapes are small textures drawn
 * nine-slice, and text is made into Components once (see Label), so drawing a frame creates no objects.
 */
final class Draw {
    private Draw() {}

    // ---------------------------------------------------------------- palette
    static final int GLASS = 0xD10B0A12;        // rgba(11, 10, 18, 0.82): the window
    static final int HUD_GLASS = 0xB80C0A16;    // rgba(12, 10, 22, 0.72): HUD pieces
    static final int GLOSS = 0x24FFFFFF;        // rgba(255, 255, 255, 0.14): the 1px top highlight
    static final int CARD = 0x0FFFFFFF, CARD_HOVER = 0x1AFFFFFF, EDGE = 0x17FFFFFF, DIVIDER = 0x12FFFFFF;
    static final int TEXT = 0xFFF4F2FA, SUB = 0xFF9A95AE, DIM = 0xFF6C6880, SHADOW = 0x66000000;

    /** Voidscar amethyst, #8B5CF6: toggles, the drag outline, focus. */
    static final int ACCENT = 0xFF8B5CF6;

    // ---------------------------------------------------------------- colour maths (no objects)
    static int alpha(int c, int a) { return (Math.max(0, Math.min(255, a)) << 24) | (c & 0xFFFFFF); }
    /** Multiplies a colour's alpha by k (0..1), for fades. */
    static int fade(int c, float k) { return alpha(c, Math.round((c >>> 24) * Math.max(0F, Math.min(1F, k)))); }
    static int mix(int a, int b, float t) {
        t = Math.max(0F, Math.min(1F, t));
        int aa = a >>> 24, ar = a >> 16 & 255, ag = a >> 8 & 255, ab = a & 255;
        int ba = b >>> 24, br = b >> 16 & 255, bg = b >> 8 & 255, bb = b & 255;
        return Math.round(aa + (ba - aa) * t) << 24 | Math.round(ar + (br - ar) * t) << 16 | Math.round(ag + (bg - ag) * t) << 8 | Math.round(ab + (bb - ab) * t);
    }

    // ---------------------------------------------------------------- shapes (textures, see tools/build-ui.py)
    // 4 texels per GUI pixel, linear filtering: smooth corners and circles at every GUI scale
    private static Identifier ui(String n) { return Identifier.fromNamespaceAndPath("voidscar", "textures/gui/ui/" + n + ".png"); }
    static final Identifier TEX_CARD = ui("card"), TEX_SHADOW = ui("shadow"), TEX_ROUND = ui("round"), TEX_RING = ui("ring"), TEX_TRACK = ui("track"), TEX_KNOB = ui("knob");

    /**
     * Draws a texture nine-slice: corners r GUI pixels square (from c texels of a size x size texture),
     * edges stretched along their length, the middle stretched both ways. 9 quads, one batch.
     */
    static void nine(GuiGraphics g, Identifier tex, int size, int c, int x, int y, int w, int h, int r, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        r = Math.min(r, Math.min(w, h) / 2);
        int m = size - 2 * c, iw = w - 2 * r, ih = h - 2 * r;
        part(g, tex, size, x, y, r, r, 0, 0, c, c, argb);
        part(g, tex, size, x + r, y, iw, r, c, 0, m, c, argb);
        part(g, tex, size, x + w - r, y, r, r, size - c, 0, c, c, argb);
        part(g, tex, size, x, y + r, r, ih, 0, c, c, m, argb);
        part(g, tex, size, x + r, y + r, iw, ih, c, c, m, m, argb);
        part(g, tex, size, x + w - r, y + r, r, ih, size - c, c, c, m, argb);
        part(g, tex, size, x, y + h - r, r, r, 0, size - c, c, c, argb);
        part(g, tex, size, x + r, y + h - r, iw, r, c, size - c, m, c, argb);
        part(g, tex, size, x + w - r, y + h - r, r, r, size - c, size - c, c, c, argb);
    }

    private static void part(GuiGraphics g, Identifier tex, int size, int x, int y, int w, int h, int u, int v, int uw, int vh, int argb) {
        if (w > 0 && h > 0) g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y, (float) u, (float) v, w, h, uw, vh, size, size, argb);
    }

    /** The glass card: rgba(11, 10, 18, 0.82), hairline edge, 1px top highlight, radius 10, soft shadow. k fades it. */
    static void card(GuiGraphics g, int x, int y, int w, int h, float k) {
        nine(g, TEX_SHADOW, 192, 88, x - 12, y - 12, w + 24, h + 24, 22, fade(0xFFFFFFFF, k));
        nine(g, TEX_CARD, 96, 40, x, y, w, h, 10, fade(0xFFFFFFFF, k));
    }

    /** A filled rounded rectangle (radius up to 6) in any colour. */
    static void round(GuiGraphics g, int x, int y, int w, int h, int r, int argb) { nine(g, TEX_ROUND, 64, 24, x, y, w, h, Math.min(r, 6), argb); }
    /** Its 1px outline. */
    static void ring(GuiGraphics g, int x, int y, int w, int h, int r, int argb) { nine(g, TEX_RING, 64, 24, x, y, w, h, Math.min(r, 6), argb); }

    /** Switch (22 x 12): k is how "on" it is (0..1, smoothed, see Smooth). */
    static void pill(GuiGraphics g, int x, int y, float k, float hover, float alpha) {
        int track = mix(mix(0x2EFFFFFF, 0x45FFFFFF, hover), ACCENT, k);
        g.blit(RenderPipelines.GUI_TEXTURED, TEX_TRACK, x, y, 0F, 0F, 22, 12, 88, 48, 88, 48, fade(track, alpha));
        // the knob glides at sub-pixel positions, so it's smooth however high the frame rate
        float kx = x + 1 + k * 10;
        int ix = (int) Math.floor(kx);
        g.pose().pushMatrix();
        g.pose().translate(kx - ix, 0);
        g.blit(RenderPipelines.GUI_TEXTURED, TEX_KNOB, ix, y + 1, 0F, 0F, 10, 10, 40, 40, 40, 40, fade(0xFFFFFFFF, alpha));
        g.pose().popMatrix();
    }

    // ---------------------------------------------------------------- text
    static final FontDescription OUTFIT = new FontDescription.Resource(Identifier.fromNamespaceAndPath("voidscar", "outfit"));
    static final FontDescription OUTFIT_BOLD = new FontDescription.Resource(Identifier.fromNamespaceAndPath("voidscar", "outfit_bold"));

    static Font font() { return Minecraft.getInstance().font; }

    /** Text in the menu's typeface, made once. */
    static Component outfit(String s, boolean bold) {
        MutableComponent c = Component.literal(s);
        return c.withStyle(st -> st.withFont(bold ? OUTFIT_BOLD : OUTFIT));
    }

    /** A piece of text that is turned into a Component (and measured) only when it changes. */
    static final class Label {
        private final boolean bold, menuFont;
        private String text = null;
        private Component comp = null;
        private net.minecraft.util.FormattedCharSequence seq = null; // what drawString wants, made once per text
        private int width = 0;
        Label(boolean bold, boolean menuFont) { this.bold = bold; this.menuFont = menuFont; }
        Label(String s, boolean bold) { this(bold, true); set(s); }
        Label(String s, boolean bold, boolean menuFont) { this(bold, menuFont); set(s); }
        /** Returns this; the Component is rebuilt (and measured) only if the text is different. */
        Label set(String s) {
            if (s.equals(text)) return this;
            text = s;
            comp = null;
            return this;
        }
        private void build() {
            if (comp != null) return;
            String s = text == null ? "" : text;
            comp = menuFont ? outfit(s, bold) : (bold ? Component.literal(s).withStyle(st -> st.withBold(true)) : Component.literal(s));
            seq = comp.getVisualOrderText();
            width = font().width(comp);
        }
        String text() { return text; }
        Component comp() { build(); return comp; }
        int width() { build(); return width; }
        void draw(GuiGraphics g, int x, int y, int color) { build(); g.drawString(font(), seq, x, y, color, false); }
        void drawShadow(GuiGraphics g, int x, int y, int color) { build(); g.drawString(font(), seq, x, y, color, true); }
    }
}
