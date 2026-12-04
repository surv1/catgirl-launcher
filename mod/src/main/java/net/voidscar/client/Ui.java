package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.sounds.SoundEvents;

/**
 * Drawing bits shared by the Voidscar menu, the HUD editor and the HUD: flat panels with crisp
 * edges, switches, buttons and the Voidscar sigil. Colours match the launcher and website.
 */
final class Ui {
    // Voidscar colours: deep void, dark surfaces with a violet edge, crisp slate text.
    // (The names are the shades' jobs: PANEL behind everything, CARD, HOVER and RAISED on top.)
    static final int PANEL = 0xFF12101A, CARD = 0xFF171421, HOVER = 0xFF221C30, RAISED = 0xFF2E2442;
    static final int MILK = 0xFFF8FAFC, HAZE = 0xFF94A3B8, DIM = 0xFF64748B, INK = 0xFF09080D;
    /** Void Violet (the default theme colour) and its second stop, and Crimson Rift. */
    static final int VIOLET = 0xFF9333EA, VIOLET2 = 0xFFC026D3, SCAR = 0xFFF43F5E;
    /** The edge on cards: violet at 18%, like the launcher's 1px rgba(168, 85, 247, 0.18). */
    static final int EDGE = 0x2EA855F7;
    /** Voidscar glass: rgba(12, 10, 22, 0.72), and the 1px gloss along its top, rgba(255, 255, 255, 0.14). */
    static final int FACE = 0xB80C0A16, GLOSS = 0x24FFFFFF;

    /** The glass face tinted a touch towards the theme colour. */
    static int face(int accent, float alpha) { return alpha(mix(FACE, accent, 0.05F), Math.round(0xB8 * alpha)); }

    /** The specular line along the top of a glass shape (inside its rounded corners). */
    static void gloss(GuiGraphics g, int x, int y, int w, int r, float a) {
        int al = Math.round(0x24 * Math.max(0F, Math.min(1.6F, a)));
        if (al > 0 && w > 2 * r + 2) g.fill(x + r + 1, y + 1, x + w - r - 1, y + 2, alpha(0xFFFFFF, al));
    }

    /** Text that sits on your theme colour: white on dark colours, void-black on light ones. */
    static int onAccent(int accent) {
        double r = ((accent >> 16) & 255) / 255.0, g = ((accent >> 8) & 255) / 255.0, b = (accent & 255) / 255.0;
        return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? INK : MILK;
    }

    private Ui() {}

    /**
     * Glass mode: while a Voidscar screen in the glass style draws, the shared pieces below (rounded
     * boxes, outlines, buttons, switches, panels) come out smooth and rounded instead of pixel-cut.
     */
    static boolean glass = false;

    /** Glass mode is on for the Voidscar screens unless the menu style is "pixel". */
    static boolean glassStyle() { return Restyle.glass(); }

    static Font font() { return Minecraft.getInstance().font; }

    static boolean in(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx < x + w && my >= y && my < y + h;
    }

    static void click() { sound("pop"); }

    /** One of the Voidscar menu sounds: bloom, pop, on, off, close (assets/voidscar/sounds.json). */
    static void sound(String name) {
        if (!Hud.optBool("client", "sounds")) return;
        net.minecraft.sounds.SoundEvent ev = net.minecraft.sounds.SoundEvent.createVariableRangeEvent(
            net.minecraft.resources.Identifier.fromNamespaceAndPath("voidscar", "ui." + name));
        Minecraft.getInstance().getSoundManager().play(SimpleSoundInstance.forUI(ev, 1.0F));
    }

    private static final java.util.Map<net.minecraft.resources.Identifier, Boolean> HAS = new java.util.HashMap<>();

    /** A mod's picture (textures/gui/mods/<id>.png, or an add-on's logo), or its item if there's no picture. */
    static void modIcon(GuiGraphics g, String path, net.minecraft.world.item.ItemStack fallback, int x, int y, int size) {
        net.minecraft.resources.Identifier id = net.minecraft.resources.Identifier.fromNamespaceAndPath("voidscar", path);
        boolean has = HAS.computeIfAbsent(id, k -> Minecraft.getInstance().getResourceManager().getResource(k).isPresent());
        if (has) {
            g.blit(net.minecraft.client.renderer.RenderPipelines.GUI_TEXTURED, id, x, y, 0F, 0F, size, size, size, size);
        } else {
            g.pose().pushMatrix();
            g.pose().translate(x, y);
            g.pose().scale(size / 16F, size / 16F);
            g.renderItem(fallback, 0, 0);
            g.pose().popMatrix();
        }
    }

    static String iconPath(String key) {
        return key.startsWith("addon:") ? "textures/gui/addons/" + key.substring(6) + ".png" : "textures/gui/mods/" + key + ".png";
    }

    /** A 7x7 pixel icon from rows of '#' and '.'. */
    static void glyph(GuiGraphics g, String[] rows, int x, int y, int color) {
        for (int r = 0; r < rows.length; r++)
            for (int c = 0; c < rows[r].length(); c++)
                if (rows[r].charAt(c) == '#') g.fill(x + c, y + r, x + c + 1, y + r + 1, color);
    }

    static final String[] G_HUD = {"#######", "#..#..#", "#..#..#", "####..#", "#.....#", "#.....#", "#######"};
    static final String[] G_MODS = {".#.....", "#######", ".#.....", ".......", ".....#.", "#######", ".....#."};
    static final String[] G_HEART = {".##.##.", "#######", "#######", ".#####.", "..###..", "...#...", "......."};
    static final String[] G_CROWN = {"#..#..#", "#..#..#", "##.#.##", "#######", "#######", ".......", "#######"};
    static final String[] G_KEYS = {"#######", "#.#.#.#", "#######", "#.#.#.#", "#######", "##...##", "#######"};
    static final String[] G_SHIRT = {"##...##", "###.###", "#######", ".#####.", ".#####.", ".#####.", ".#####."};
    static final String[] G_PICTURE = {"#######", "#.....#", "#...#.#", "#..###.", "#.#####", "#######", "......."};
    static final String[] G_SEARCH = {".###...", "#...#..", "#...#..", "#...#..", ".###...", "....##.", ".....##"};
    static final String[] G_CLOSE = {"#.....#", ".#...#.", "..#.#..", "...#...", "..#.#..", ".#...#.", "#.....#"};
    static final String[] G_GEAR = {"..#.#..", ".#####.", "##...##", ".#...#.", "##...##", ".#####.", "..#.#.."};
    static final String[] G_BACK = {"...#...", "..#....", ".#.....", "#######", ".#.....", "..#....", "...#..."};
    static final String[] G_FAV = {".##.##.", "#..#..#", "#.....#", ".#...#.", "..#.#..", "...#...", "......."};
    static final String[] G_FAV_ON = {".##.##.", "#######", "#######", ".#####.", "..###..", "...#...", "......."};
    static final String[] G_CONFIGS = {".#####.", "#.....#", "#.###.#", "#.....#", "#.###.#", "#.....#", ".#####."};
    static final String[] G_DOWN = {"...#...", "...#...", "...#...", "#######", ".#####.", "..###..", "...#..."};

    /** Pixel circle (filled). */
    static void disc(GuiGraphics g, int cx, int cy, int r, int color) {
        for (int dy = -r; dy < r; dy++) {
            int half = (int) Math.round(Math.sqrt(r * r - (dy + 0.5) * (dy + 0.5)));
            g.fill(cx - half, cy + dy, cx + half, cy + dy + 1, color);
        }
    }

    static int alpha(int argb, int a) { return (a << 24) | (argb & 0xFFFFFF); }

    static int mix(int a, int b, float t) {
        int r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
        int g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
        int bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
        return 0xFF000000 | (r << 16) | (g << 8) | bl;
    }

    /** A 1px frame. */
    static void frame(GuiGraphics g, int x, int y, int w, int h, int color) {
        g.fill(x, y, x + w, y + 1, color);
        g.fill(x, y + h - 1, x + w, y + h, color);
        g.fill(x, y + 1, x + 1, y + h - 1, color);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, color);
    }

    /** A panel with clipped (pixel-rounded) corners, a hard drop shadow and a light top edge. */
    static void panel(GuiGraphics g, int x, int y, int w, int h, int fill, int edge) {
        if (glass) {
            Glass.fill(g, x, y, w, h, 5, fill);
            Glass.ring(g, x, y, w, h, 5, edge);
            gloss(g, x, y, w, 5, 1F);
            return;
        }
        g.fill(x + 2, y + h, x + w + 1, y + h + 2, 0x66000000);   // shadow, bottom
        g.fill(x + w, y + 2, x + w + 2, y + h + 1, 0x66000000);   // shadow, right
        g.fill(x + 1, y, x + w - 1, y + h, fill);
        g.fill(x, y + 1, x + w, y + h - 1, fill);
        g.fill(x + 1, y, x + w - 1, y + 1, edge);
        g.fill(x + 1, y + h - 1, x + w - 1, y + h, edge);
        g.fill(x, y + 1, x + 1, y + h - 1, edge);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, edge);
        g.fill(x + 2, y + 1, x + w - 2, y + 2, 0x18FFFFFF);
    }

    /** A dashed outline, used to show HUD pieces in the editor. */
    static void dashed(GuiGraphics g, int x, int y, int w, int h, int color, int offset) {
        for (int i = 0; i < w; i++) if (((i + offset) / 3) % 2 == 0) { g.fill(x + i, y, x + i + 1, y + 1, color); g.fill(x + i, y + h - 1, x + i + 1, y + h, color); }
        for (int i = 0; i < h; i++) if (((i + offset) / 3) % 2 == 0) { g.fill(x, y + i, x + 1, y + i + 1, color); g.fill(x + w - 1, y + i, x + w, y + i + 1, color); }
    }

    /** A rectangle with its four corner pixels cut (soft, pixel-rounded corners). */
    static void round(GuiGraphics g, int x, int y, int w, int h, int color) {
        if (glass) { Glass.fill(g, x, y, w, h, Math.min(3, Math.min(w, h) / 2), color); return; }
        g.fill(x + 1, y, x + w - 1, y + h, color);
        g.fill(x, y + 1, x + 1, y + h - 1, color);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, color);
    }

    /** A 1px outline that follows round(). */
    static void roundFrame(GuiGraphics g, int x, int y, int w, int h, int color) {
        if (glass) { Glass.ring(g, x, y, w, h, Math.min(3, Math.min(w, h) / 2), color); return; }
        g.fill(x + 1, y, x + w - 1, y + 1, color);
        g.fill(x + 1, y + h - 1, x + w - 1, y + h, color);
        g.fill(x, y + 1, x + 1, y + h - 1, color);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, color);
    }

    /** The on/off switch: a little track with a square knob. 18 x 10. */
    static void toggle(GuiGraphics g, int x, int y, boolean on, int accent, boolean hover) {
        toggle(g, x, y, on ? 1F : 0F, accent, hover);
    }

    /** The switch part-way between off (0) and on (1), for the sliding animation. */
    static void toggle(GuiGraphics g, int x, int y, float k, int accent, boolean hover) {
        boolean on = k >= 0.5F;
        if (glass) { // a smooth pill switch with a round knob that slides across
            int track = mix(alpha(0x221C30, 0xE0), accent, k);
            if (k > 0.05F) Glass.fill(g, x - 2, y - 2, 22, 14, 7, alpha(accent, Math.round(0x30 * k))); // a soft glow when on
            Glass.fill(g, x, y, 18, 10, 5, track);
            Glass.ring(g, x, y, 18, 10, 5, alpha(MILK, hover ? 0x48 : 0x22));
            gloss(g, x, y, 18, 4, 0.8F);
            int kx = x + 1 + Math.round(8 * k);
            Glass.fill(g, kx, y + 1, 8, 8, 4, mix(0xFFC9C2D6, MILK, k));
            return;
        }
        int off = hover ? RAISED : HOVER;
        int track = mix(off, accent, k);
        g.fill(x + 1, y, x + 17, y + 10, track);
        g.fill(x, y + 1, x + 18, y + 9, track);
        g.fill(x + 1, y + 9, x + 17, y + 10, 0x40000000);
        int kx = x + 1 + Math.round(8 * k);
        int knob = mix(HAZE, MILK, k);
        // a square knob with a notch of crimson when on
        g.fill(kx + 1, y + 1, kx + 7, y + 9, knob);
        g.fill(kx + 2, y + 2, kx + 6, y + 8, mix(knob, 0xFFFFFFFF, 0.2F));
        if (on) g.fill(kx + 3, y + 4, kx + 5, y + 6, SCAR);
        if (hover) g.fill(x + 1, y, x + 17, y + 1, 0x30FFFFFF);
    }

    /** A flat button with a 2px "pressed-in" bottom edge. */
    static void button(GuiGraphics g, int x, int y, int w, int h, String label, boolean hover, boolean primary, int accent) {
        if (glass) {
            int r = Math.min(h / 2, 3);
            int face = primary ? alpha(hover ? mix(accent, MILK, 0.2F) : accent, 0xF0) : hover ? Glass.faceHover(accent) : Glass.face(accent);
            Glass.fill(g, x, y, w, h, r, face);
            Glass.ring(g, x, y, w, h, r, primary ? alpha(mix(accent, MILK, 0.45F), 0xC0) : hover ? Glass.rimHover(accent) : Glass.rim(accent));
            Font f = font();
            g.drawString(f, type(label, false), x + (w - typeWidth(label, false)) / 2, y + (h - 8) / 2, primary ? onAccent(accent) : MILK, false);
            return;
        }
        int face = primary ? (hover ? mix(accent, MILK, 0.2F) : accent) : (hover ? RAISED : HOVER);
        int lip = primary ? mix(accent, INK, 0.35F) : CARD;
        g.fill(x + 1, y, x + w - 1, y + h, face);
        g.fill(x, y + 1, x + w, y + h - 1, face);
        g.fill(x + 1, y + h - 2, x + w - 1, y + h, lip);
        Font f = font();
        int tc = primary ? onAccent(accent) : MILK;
        g.drawString(f, label, x + (w - f.width(label)) / 2, y + (h - 9) / 2, tc, false);
    }

    /** Text at 75% size. */
    // Clean type for the menus in the glass style: Outfit (SIL Open Font License), shipped as a
    // TrueType font in assets/voidscar/font. The HUD keeps Minecraft's pixel font.
    static final net.minecraft.network.chat.FontDescription OUTFIT =
        new net.minecraft.network.chat.FontDescription.Resource(net.minecraft.resources.Identifier.fromNamespaceAndPath("voidscar", "outfit"));
    static final net.minecraft.network.chat.FontDescription OUTFIT_BOLD =
        new net.minecraft.network.chat.FontDescription.Resource(net.minecraft.resources.Identifier.fromNamespaceAndPath("voidscar", "outfit_bold"));

    /** Text in the menu's typeface (Outfit in the glass style, the pixel font otherwise). */
    static net.minecraft.network.chat.Component type(String s, boolean bold) {
        net.minecraft.network.chat.MutableComponent c = net.minecraft.network.chat.Component.literal(s);
        if (glass) return c.withStyle(st -> st.withFont(bold ? OUTFIT_BOLD : OUTFIT));
        return bold ? c.withStyle(net.minecraft.ChatFormatting.BOLD) : c;
    }
    static int typeWidth(String s, boolean bold) { return font().width(type(s, bold)); }

    static void small(GuiGraphics g, String s, int x, int y, int color) {
        g.pose().pushMatrix();
        g.pose().translate(x, y);
        g.pose().scale(0.75F, 0.75F);
        if (glass) g.drawString(font(), type(s, false), 0, 0, color, false);
        else g.drawString(font(), s, 0, 0, color, false);
        g.pose().popMatrix();
    }

    static int smallWidth(String s) { return (int) Math.ceil((glass ? typeWidth(s, false) : font().width(s)) * 0.75F); }

    // The Voidscar sigil (16 x 14): a violet diamond torn by a crimson scar, with a core that
    // breathes slowly. Drawn from maths, so it stays crisp at any spot.
    static void sigil(GuiGraphics g, int x, int y, int accent, long now) {
        float pulse = (float) (0.5 + 0.5 * Math.sin(now / 520.0));
        int top = mix(accent, VIOLET2, 0.35F), bottom = mix(accent, INK, 0.35F);
        for (int r = 0; r < 14; r++) {
            for (int c = 0; c < 16; c++) {
                double dx = Math.abs(c - 7.5) / 7.5, dy = Math.abs(r - 6.5) / 6.5;
                double d = dx + dy;
                if (d > 1.0) continue;
                int color;
                if (d > 0.82) color = INK;                                   // dark outline
                else color = mix(top, bottom, r / 13F);                       // violet, darker towards the bottom
                // the scar: a jagged line from top right to bottom left
                int scarX = 10 - (r * 5) / 13 + ((r % 3 == 1) ? 1 : 0);
                if (d <= 0.82 && (c == scarX || c == scarX - 1 && r % 4 == 2)) color = SCAR;
                // the core: a small bright point where the scar crosses the middle
                if ((r == 6 || r == 7) && (c == 7 || c == 8)) color = mix(SCAR, MILK, 0.35F + 0.5F * pulse);
                g.fill(x + c, y + r, x + c + 1, y + r + 1, color);
            }
        }
    }
}
