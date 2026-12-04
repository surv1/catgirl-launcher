package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.resources.Identifier;

/**
 * Everything the menu and HUD draw with. Colours are plain ints, the rounded-corner shapes are
 * worked out once (CORNER) and text is made into Components once (see Label), so drawing a frame
 * creates no objects.
 */
final class Draw {
    private Draw() {}

    // ---------------------------------------------------------------- palette
    static final int GLASS = 0xD10B0A12;        // rgba(11, 10, 18, 0.82): the window
    static final int HUD_GLASS = 0xB80C0A16;    // rgba(12, 10, 22, 0.72): HUD pieces
    static final int GLOSS = 0x24FFFFFF;        // rgba(255, 255, 255, 0.14): the 1px top highlight
    static final int CARD = 0x0FFFFFFF, CARD_HOVER = 0x1AFFFFFF, EDGE = 0x17FFFFFF, DIVIDER = 0x12FFFFFF;
    static final int TEXT = 0xFFF4F2FA, SUB = 0xFF9A95AE, DIM = 0xFF6C6880, SHADOW = 0x66000000;

    /** The four themes: id, name, accent, a short line. */
    record Theme(String id, String name, int accent, String line) {}
    static final Theme[] THEMES = {
        new Theme("amethyst", "Voidscar Amethyst", 0xFF8B5CF6, "The signature violet"),
        new Theme("crimson", "Crimson Rift", 0xFFE11D48, "Deep red, warm glow"),
        new Theme("abyssal", "Abyssal Cyan", 0xFF22D3EE, "Cold, clear blue"),
        new Theme("obsidian", "Obsidian", 0xFFB4B4C0, "Quiet monochrome"),
    };
    static int themeIndex(String id) { for (int i = 0; i < THEMES.length; i++) if (THEMES[i].id().equals(id)) return i; return 0; }

    /** The current accent (set from Settings.theme). */
    static int accent = THEMES[0].accent();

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

    // ---------------------------------------------------------------- rounded shapes
    static final int MAX_R = 10;
    /** CORNER[r][row]: how far in the edge starts on that row of a corner of radius r. */
    static final int[][] CORNER = new int[MAX_R + 1][];
    static {
        for (int r = 0; r <= MAX_R; r++) {
            CORNER[r] = new int[r];
            for (int i = 0; i < r; i++) {
                double dy = r - i - 0.5;
                CORNER[r][i] = (int) Math.round(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
            }
        }
    }

    static void round(GuiGraphics g, int x, int y, int w, int h, int r, int color) {
        if (w <= 0 || h <= 0 || (color >>> 24) == 0) return;
        r = Math.min(Math.min(r, MAX_R), Math.min(w, h) / 2);
        int[] c = CORNER[r];
        for (int i = 0; i < r; i++) {
            g.fill(x + c[i], y + i, x + w - c[i], y + i + 1, color);
            g.fill(x + c[i], y + h - 1 - i, x + w - c[i], y + h - i, color);
        }
        g.fill(x, y + r, x + w, y + h - r, color);
    }

    /** A 1px outline that follows the same corners. */
    static void ring(GuiGraphics g, int x, int y, int w, int h, int r, int color) {
        if (w <= 1 || h <= 1 || (color >>> 24) == 0) return;
        r = Math.min(Math.min(r, MAX_R), Math.min(w, h) / 2);
        int[] c = CORNER[r];
        g.fill(x + (r > 0 ? c[0] : 0), y, x + w - (r > 0 ? c[0] : 0), y + 1, color);
        g.fill(x + (r > 0 ? c[0] : 0), y + h - 1, x + w - (r > 0 ? c[0] : 0), y + h, color);
        g.fill(x, y + r, x + 1, y + h - r, color);
        g.fill(x + w - 1, y + r, x + w, y + h - r, color);
        for (int i = 1; i < r; i++) {
            int a = c[i], b = Math.max(a + 1, c[i - 1]);
            g.fill(x + a, y + i, x + b, y + i + 1, color);
            g.fill(x + w - b, y + i, x + w - a, y + i + 1, color);
            g.fill(x + a, y + h - 1 - i, x + b, y + h - i, color);
            g.fill(x + w - b, y + h - 1 - i, x + w - a, y + h - i, color);
        }
    }

    /** The 1px specular line along the top edge, inside the corners. */
    static void gloss(GuiGraphics g, int x, int y, int w, int r, int color) {
        r = Math.min(r, MAX_R);
        int in = r > 0 ? Math.max(r / 2 + 1, CORNER[r][Math.min(1, r - 1)]) : 0;
        g.fill(x + in, y + 1, x + w - in, y + 2, color);
    }

    /** A glass panel: translucent face, top highlight and a hairline edge. */
    static void glass(GuiGraphics g, int x, int y, int w, int h, int r, int face, int edge, float k) {
        round(g, x, y, w, h, r, fade(face, k));
        ring(g, x, y, w, h, r, fade(edge, k));
        gloss(g, x, y, w, r, fade(GLOSS, k));
    }

    /** A soft glow around a shape: three widening rings. */
    static void glow(GuiGraphics g, int x, int y, int w, int h, int r, int color, float k) {
        ring(g, x - 1, y - 1, w + 2, h + 2, r + 1, fade(alpha(color, 0x48), k));
        ring(g, x - 2, y - 2, w + 4, h + 4, r + 2, fade(alpha(color, 0x20), k));
        ring(g, x - 3, y - 3, w + 6, h + 6, r + 3, fade(alpha(color, 0x0C), k));
    }

    /** Toggle pill (22x12): k is how "on" it is (0..1, from its spring). */
    static void pill(GuiGraphics g, int x, int y, float k, float hover, float alpha) {
        int track = mix(mix(0x2EFFFFFF, 0x40FFFFFF, hover), alpha(accent, 0xF0), k);
        round(g, x, y, 22, 12, 6, fade(track, alpha));
        if (k > 0.05F) gloss(g, x, y, 22, 6, fade(alpha(0xFFFFFF, Math.round(0x30 * k)), alpha));
        int kx = Math.round(x + 2 + k * 10);
        round(g, kx, y + 2, 8, 8, 4, fade(0xFFFFFFFF, alpha));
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
            width = font().width(comp);
        }
        String text() { return text; }
        Component comp() { build(); return comp; }
        int width() { build(); return width; }
        void draw(GuiGraphics g, int x, int y, int color) { build(); g.drawString(font(), comp, x, y, color, false); }
        void drawShadow(GuiGraphics g, int x, int y, int color) { build(); g.drawString(font(), comp, x, y, color, true); }
    }

    // ---------------------------------------------------------------- little pixel glyphs (7x7)
    static final String[] GEAR = {
        "..#.#..",
        ".#####.",
        "##...##",
        ".#...#.",
        "##...##",
        ".#####.",
        "..#.#..",
    };
    static final String[] BACK = {
        "...#...",
        "..#....",
        ".#.....",
        "#######",
        ".#.....",
        "..#....",
        "...#...",
    };
    static final String[] LEFT = {"..#", ".#.", "#..", ".#.", "..#"};
    static final String[] RIGHT = {"#..", ".#.", "..#", ".#.", "#.."};
    static final String[] CHECK = {
        "......#",
        ".....#.",
        "#...#..",
        ".#.#...",
        "..#....",
    };

    static void glyph(GuiGraphics g, String[] rows, int x, int y, int color) { glyph(g, rows, x, y, color, 1); }

    /** A glyph drawn with each dot px x px (module icons use 2). */
    static void glyph(GuiGraphics g, String[] rows, int x, int y, int color, int px) {
        for (int r = 0; r < rows.length; r++) {
            String row = rows[r];
            int run = -1;
            for (int c = 0; c <= row.length(); c++) {
                boolean on = c < row.length() && row.charAt(c) == '#';
                if (on && run < 0) run = c;
                if (!on && run >= 0) { g.fill(x + run * px, y + r * px, x + c * px, y + (r + 1) * px, color); run = -1; }
            }
        }
    }

    // ---------------------------------------------------------------- module icons (11 wide, drawn at 2x)
    static final String[] I_FPS = {
        "...#####...", "..#.....#..", ".#.......#.", "#.......#.#", "#......#..#",
        "#.....#...#", "#....##...#", "#....##...#", ".#.......#.", "..#######..",
    };
    static final String[] I_PING = {
        ".........##", ".........##", "......##.##", "......##.##", "...##.##.##",
        "...##.##.##", "##.##.##.##", "##.##.##.##", "##.##.##.##",
    };
    static final String[] I_CPS = {
        "..#######..", ".#...#...#.", ".#...#...#.", ".#...#...#.", ".#########.",
        ".#.......#.", ".#.......#.", ".#.......#.", "..#.....#..", "...#####...",
    };
    static final String[] I_KEYS = {
        "....###....", "....#.#....", "....###....", "...........",
        "###.###.###", "#.#.#.#.#.#", "###.###.###", "...........", "..#######..", "..#######..",
    };
    static final String[] I_COORDS = {
        "...#####...", "..#######..", ".###...###.", ".###...###.", ".#########.",
        "..#######..", "...#####...", "....###....", ".....#.....",
    };
    static final String[] I_ARMOR = {
        ".###...###.", "#####.#####", "###########", ".#########.", "..#######..",
        "..#######..", "..#######..", "..###.###..",
    };
    static final String[] I_POTION = {
        "....###....", "....#.#....", "...#...#...", "..#.....#..", ".#.......#.",
        ".#########.", ".#########.", ".#########.", "..#######..",
    };
    static final String[] I_SPRINT = {
        "##...##....", ".##...##...", "..##...##..", "...##...##.", "..##...##..", ".##...##...", "##...##....",
    };
    static final String[] I_ZOOM = {
        "..####.....", ".#....#....", "#......#...", "#......#...", "#......#...",
        ".#....#....", "..####.#...", ".......##..", "........##.", ".........##",
    };
    static final String[] I_EYE = {
        "...#####...", ".##.....##.", "#...###...#", "#..#####..#", "#...###...#", ".##.....##.", "...#####...",
    };
    static final String[] I_SUN = {
        ".....#.....", "..#..#..#..", "...#...#...", "....###....", "##.#####.##",
        "....###....", "...#...#...", "..#..#..#..", ".....#.....",
    };
    static final String[] I_SWORD = {
        ".........##", "........###", ".......###.", "......###..", ".#...###...",
        "..#.###....", "...###.....", "..#.#......", ".#...#.....", "#..........",
    };

    /** The Voidscar mark: a small diamond with a scar through it. */
    static void mark(GuiGraphics g, int x, int y, int color, float k) {
        for (int i = 0; i < 6; i++) g.fill(x + 5 - i, y + i, x + 7 + i, y + i + 1, fade(color, k));
        for (int i = 0; i < 6; i++) g.fill(x + i, y + 6 + i, x + 12 - i, y + 7 + i, fade(color, k));
        g.fill(x + 5, y + 3, x + 7, y + 10, fade(0xFF0B0A12, k));
    }
}
