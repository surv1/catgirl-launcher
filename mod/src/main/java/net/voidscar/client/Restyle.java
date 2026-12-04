package net.voidscar.client;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;

/**
 * Voidscar-style menus: the game's own buttons, sliders, text boxes, tick boxes, tabs, scroll bars,
 * list highlights and menu backgrounds, drawn as Voidscar's flat pixel pieces in your theme colour
 * instead of the grey stone look. Only how they're drawn changes; every screen works the same.
 *
 * The game asks GuiGraphics to draw a sprite (say "widget/button_highlighted") or a texture (say
 * "textures/gui/menu_background.png"); GuiGraphicsMixin asks us first, and we draw our own and say
 * "done", or say nothing and the game draws its own. It's drawn over a resource pack's buttons
 * too (they come through the same calls); switch it off in Voidscar settings > "Voidscar-style menus"
 * to see your pack's buttons instead.
 */
public final class Restyle {
    private Restyle() {}

    private static boolean broken = false;     // something went wrong once: the game draws its own from then on
    private static int tx, ty, tw, th;         // the slider track just drawn (its handle comes next)

    /** On unless switched off in Voidscar settings. It also wins over a resource pack's own buttons. */
    static boolean on() {
        if (broken) return false;
        try {
            return Hud.optBool("client", "screens");
        } catch (Throwable t) {
            return false;
        }
    }

    /** "glass" (soft and see-through, like the main menu island) or "pixel" (flat Voidscar panels). */
    static boolean glass() {
        try {
            return !"pixel".equals(Hud.optStr("client", "menuStyle"));
        } catch (Throwable t) {
            return true;
        }
    }

    private static void fail(Throwable t) {
        if (!broken) VoidscarClient.LOG.warn("[Voidscar] Voidscar-style menus switched off (the game's own look is back): {}", t.toString());
        broken = true;
    }

    // ------------------------------------------------------------------ sprites (widgets)

    /** GuiGraphics.blitSprite: true if we drew it. */
    public static boolean sprite(GuiGraphics g, Identifier id, int x, int y, int w, int h, int color) {
        String p = id.getPath();
        if (!p.startsWith("widget/") || !"minecraft".equals(id.getNamespace()) || !on()) return false;
        if (w < 4 || h < 4) return false;
        float a = ((color >>> 24) & 255) / 255F;
        if (a <= 0.01F) return true;
        try {
            int accent = VoidscarClient.accent();
            if (glass()) return glassSprite(g, p, x, y, w, h, accent, a);
            switch (p) {
                case "widget/button" -> button(g, x, y, w, h, 0, accent, a);
                case "widget/button_highlighted" -> button(g, x, y, w, h, 1, accent, a);
                case "widget/button_disabled" -> button(g, x, y, w, h, 2, accent, a);
                case "widget/slider", "widget/slider_highlighted" -> track(g, x, y, w, h, p.endsWith("highlighted"), accent, a);
                case "widget/slider_handle", "widget/slider_handle_highlighted" -> handle(g, x, y, w, h, p.endsWith("highlighted"), accent, a);
                case "widget/text_field", "widget/text_field_highlighted" -> field(g, x, y, w, h, p.endsWith("highlighted"), accent, a);
                case "widget/checkbox", "widget/checkbox_highlighted", "widget/checkbox_selected", "widget/checkbox_selected_highlighted" ->
                    checkbox(g, x, y, w, h, p.contains("selected"), p.endsWith("highlighted"), accent, a);
                case "widget/scroller" -> scroller(g, x, y, w, h, accent, a);
                case "widget/scroller_background" -> g.fill(x, y, x + w, y + h, al(0xA009080D, a));
                case "widget/tab", "widget/tab_highlighted", "widget/tab_selected", "widget/tab_selected_highlighted" ->
                    tab(g, x, y, w, h, p.contains("selected"), p.endsWith("highlighted"), accent, a);
                default -> { return false; }
            }
            return true;
        } catch (Throwable t) {
            fail(t);
            return false;
        }
    }

    private static boolean glassSprite(GuiGraphics g, String p, int x, int y, int w, int h, int accent, float a) {
        boolean hl = p.endsWith("highlighted");
        switch (p) {
            case "widget/button" -> Glass.button(g, x, y, w, h, 0, accent, a);
            case "widget/button_highlighted" -> Glass.button(g, x, y, w, h, 1, accent, a);
            case "widget/button_disabled" -> Glass.button(g, x, y, w, h, 2, accent, a);
            case "widget/slider", "widget/slider_highlighted" -> Glass.track(g, x, y, w, h, hl, accent, a);
            case "widget/slider_handle", "widget/slider_handle_highlighted" -> Glass.handle(g, x, y, w, h, hl, accent, a);
            case "widget/text_field", "widget/text_field_highlighted" -> Glass.field(g, x, y, w, h, hl, accent, a);
            case "widget/checkbox", "widget/checkbox_highlighted", "widget/checkbox_selected", "widget/checkbox_selected_highlighted" ->
                Glass.checkbox(g, x, y, w, h, p.contains("selected"), hl, accent, a, TICK, light(accent));
            case "widget/scroller" -> Glass.scroller(g, x, y, w, h, accent, a);
            case "widget/scroller_background" -> Glass.scrollTrack(g, x, y, w, h, a);
            case "widget/tab", "widget/tab_highlighted", "widget/tab_selected", "widget/tab_selected_highlighted" ->
                Glass.tab(g, x, y, w, h, p.contains("selected"), hl, accent, a);
            default -> { return false; }
        }
        return true;
    }

    /** A button: flat, pixel-rounded corners, a 2px lip at the bottom; your colour when you point at it. */
    private static void button(GuiGraphics g, int x, int y, int w, int h, int state, int accent, float a) {
        int face, lip, edge;
        switch (state) {
            case 1 -> { face = Ui.mix(Ui.RAISED, accent, 0.32F); lip = Ui.mix(accent, Ui.INK, 0.45F); edge = accent; }
            case 2 -> { face = 0xFF1C1826; lip = Ui.PANEL; edge = 0xFF2A2338; }
            default -> { face = Ui.HOVER; lip = Ui.CARD; edge = Ui.mix(Ui.RAISED, Ui.HAZE, 0.22F); } // a soft edge, so it shows on a dark sky too
        }
        body(g, x, y, w, h, al(face, a));
        g.fill(x, y + h - 2, x + w, y + h - 1, al(lip, a));
        g.fill(x + 1, y + h - 1, x + w - 1, y + h, al(lip, a));
        if (state != 2) g.fill(x + 2, y + 1, x + w - 2, y + 2, al(0x1EFFFFFF, a));
        g.fill(x + 1, y, x + w - 1, y + 1, al(edge, a));
        g.fill(x, y + 1, x + 1, y + h - 2, al(edge, a));
        g.fill(x + w - 1, y + 1, x + w, y + h - 2, al(edge, a));
    }

    /** A slider's track: a dark groove; the handle fills it in your colour up to where it sits. */
    private static void track(GuiGraphics g, int x, int y, int w, int h, boolean hl, int accent, float a) {
        body(g, x, y, w, h, al(0xFF100E17, a));
        frame(g, x, y, w, h, al(hl ? accent : Ui.RAISED, a));
        tx = x; ty = y; tw = w; th = h;
    }

    private static void handle(GuiGraphics g, int x, int y, int w, int h, boolean hl, int accent, float a) {
        if (y == ty && h == th && x >= tx && x + w <= tx + tw + 1 && x > tx + 1) {
            g.fill(tx + 1, ty + 1, x, ty + th - 1, al(Ui.mix(accent, Ui.PANEL, 0.62F), a));
        }
        int face = hl ? Ui.mix(accent, Ui.MILK, 0.25F) : accent;
        body(g, x, y, w, h, al(face, a));
        g.fill(x, y + h - 2, x + w, y + h - 1, al(Ui.mix(accent, Ui.INK, 0.4F), a));
        g.fill(x + 1, y + h - 1, x + w - 1, y + h, al(Ui.mix(accent, Ui.INK, 0.4F), a));
        g.fill(x + 2, y + 1, x + w - 2, y + 2, al(0x50FFFFFF, a));
        if (h >= 12) g.fill(x + w / 2 - 1, y + h / 2 - 3, x + w / 2 + 1, y + h / 2 + 2, al(Ui.mix(accent, Ui.INK, 0.35F), a)); // grip
    }

    /** A text box: dark inside, your colour round the edge while you type in it. */
    private static void field(GuiGraphics g, int x, int y, int w, int h, boolean hl, int accent, float a) {
        body(g, x, y, w, h, al(Ui.INK, a));
        frame(g, x, y, w, h, al(hl ? accent : Ui.RAISED, a));
    }

    private static final String[] TICK = {
        ".......##",
        "......##.",
        "##...##..",
        ".##.##...",
        "..###....",
        "...#.....",
    };

    private static void checkbox(GuiGraphics g, int x, int y, int w, int h, boolean on, boolean hl, int accent, float a) {
        body(g, x, y, w, h, al(on ? accent : Ui.INK, a));
        frame(g, x, y, w, h, al(hl ? (on ? Ui.MILK : accent) : (on ? Ui.mix(accent, Ui.INK, 0.3F) : Ui.RAISED), a));
        if (!on) return;
        int ink = al(light(accent) ? Ui.INK : Ui.MILK, a);
        int s = Math.max(1, Math.min(w, h) / 16);
        int gx = x + (w - 9 * s) / 2, gy = y + (h - 6 * s) / 2;
        for (int r = 0; r < TICK.length; r++)
            for (int c = 0; c < TICK[r].length(); c++)
                if (TICK[r].charAt(c) == '#') g.fill(gx + c * s, gy + r * s, gx + (c + 1) * s, gy + (r + 1) * s, ink);
    }

    private static void scroller(GuiGraphics g, int x, int y, int w, int h, int accent, float a) {
        body(g, x, y, w, h, al(Ui.mix(accent, Ui.RAISED, 0.35F), a));
        g.fill(x + 1, y + 1, x + 2, y + h - 1, al(Ui.mix(accent, Ui.MILK, 0.35F), a));
    }

    /** Tabs along the top (Create World...): the open one is lighter with your colour on top. */
    private static void tab(GuiGraphics g, int x, int y, int w, int h, boolean open, boolean hl, int accent, float a) {
        int face = open ? Ui.HOVER : hl ? 0xF0171421 : 0xD012101A;
        g.fill(x + 1, y, x + w - 1, y + h, al(face, a));
        g.fill(x, y + 1, x + w, y + h, al(face, a));
        if (open) {
            g.fill(x + 1, y, x + w - 1, y + 2, al(accent, a));
        } else {
            int edge = hl ? Ui.mix(accent, Ui.RAISED, 0.4F) : Ui.RAISED;
            g.fill(x + 1, y, x + w - 1, y + 1, al(edge, a));
            g.fill(x, y + 1, x + 1, y + h, al(edge, a));
            g.fill(x + w - 1, y + 1, x + w, y + h, al(edge, a));
        }
    }

    // ------------------------------------------------------------------ textures (backgrounds, separators)

    /** GuiGraphics.blit with a texture: true if we drew it. */
    public static boolean texture(GuiGraphics g, Identifier id, int x, int y, int w, int h, int color) {
        String p = id.getPath();
        if (!p.startsWith("textures/gui/") || !"minecraft".equals(id.getNamespace()) || !on()) return false;
        float a = ((color >>> 24) & 255) / 255F;
        try {
            if (glass()) {
                switch (p) {
                    // a light violet veil over the blur; no list panel and no lines, the rows have their own cards
                    case "textures/gui/menu_background.png" -> g.fill(x, y, x + w, y + h, al(0x5A2A1640, a));
                    case "textures/gui/inworld_menu_background.png" -> g.fill(x, y, x + w, y + h, al(0x442A1640, a));
                    case "textures/gui/menu_list_background.png", "textures/gui/inworld_menu_list_background.png",
                         "textures/gui/header_separator.png", "textures/gui/inworld_header_separator.png",
                         "textures/gui/footer_separator.png", "textures/gui/inworld_footer_separator.png" -> {}
                    default -> { return false; }
                }
                return true;
            }
            switch (p) {
                case "textures/gui/menu_background.png" -> g.fill(x, y, x + w, y + h, al(0x7812101A, a));
                case "textures/gui/inworld_menu_background.png" -> g.fill(x, y, x + w, y + h, al(0x5C12101A, a));
                case "textures/gui/menu_list_background.png" -> g.fill(x, y, x + w, y + h, al(0x4809080D, a));
                case "textures/gui/inworld_menu_list_background.png" -> g.fill(x, y, x + w, y + h, al(0x4009080D, a));
                case "textures/gui/header_separator.png", "textures/gui/inworld_header_separator.png" -> {
                    int accent = VoidscarClient.accent();
                    g.fill(x, y, x + w, y + 1, al(Ui.alpha(accent, 0x90), a));
                    if (h > 1) g.fill(x, y + 1, x + w, y + h, al(0x70000000, a));
                }
                case "textures/gui/footer_separator.png", "textures/gui/inworld_footer_separator.png" -> {
                    int accent = VoidscarClient.accent();
                    if (h > 1) g.fill(x, y, x + w, y + h - 1, al(0x70000000, a));
                    g.fill(x, y + h - 1, x + w, y + h, al(Ui.alpha(accent, 0x90), a));
                }
                default -> { return false; }
            }
            return true;
        } catch (Throwable t) {
            fail(t);
            return false;
        }
    }

    // ------------------------------------------------------------------ lists, in-game screens

    /** The box round the picked row in a list (servers, worlds, packs...). */
    public static boolean selection(GuiGraphics g, int x, int y, int w, int h, int color) {
        if (!on() || w < 4 || h < 4) return false;
        try {
            int accent = VoidscarClient.accent();
            boolean focused = color == -1;
            if (glass()) { Glass.picked(g, x, y, w, h, focused, accent); return true; }
            Ui.round(g, x, y, w, h, focused ? accent : Ui.mix(accent, Ui.RAISED, 0.55F));
            g.fill(x + 1, y + 1, x + w - 1, y + h - 1, 0xF00E0C14);
            g.fill(x + 1, y + 1, x + 3, y + h - 1, focused ? accent : Ui.mix(accent, Ui.RAISED, 0.55F)); // a bar on the left, like the Voidscar menu
            return true;
        } catch (Throwable t) {
            fail(t);
            return false;
        }
    }

    /** Glass style: a soft card behind every row of a list where you pick one (servers, worlds, packs, languages). */
    public static void cards(GuiGraphics g, net.minecraft.client.gui.components.AbstractSelectionList<?> list, int mouseX, int mouseY) {
        if (!on() || !glass() || !(list instanceof net.minecraft.client.gui.components.ObjectSelectionList<?>)) return;
        try {
            int accent = VoidscarClient.accent();
            int top = list.getY(), bottom = list.getBottom();
            boolean inList = mouseY >= top && mouseY < bottom && mouseX >= list.getX() && mouseX < list.getRight();
            Object picked = list.getSelected();
            for (Object o : list.children()) {
                if (!(o instanceof net.minecraft.client.gui.layouts.LayoutElement e) || o == picked) continue;
                if (o instanceof net.minecraft.client.gui.screens.multiplayer.ServerSelectionList.LANHeader) continue; // "Scanning for games..."
                int ex = e.getX(), ey = e.getY(), ew = e.getWidth(), eh = e.getHeight();
                if (ey + eh < top || ey > bottom || ew < 8 || eh < 8) continue;
                boolean hover = inList && mouseX >= ex && mouseX < ex + ew && mouseY >= ey && mouseY < ey + eh;
                if (eh < 24 && !hover) continue; // short rows (languages...) would touch: just light up the one you point at
                Glass.card(g, ex, ey, ew, eh, hover, accent);
            }
        } catch (Throwable t) {
            fail(t);
        }
    }

    /** The dim behind your inventory, chests and other in-game screens: a touch of void violet. */
    public static boolean dim(GuiGraphics g, int w, int h) {
        if (!on()) return false;
        g.fillGradient(0, 0, w, h, 0xB80D0B13, 0xD009080D);
        return true;
    }

    // ------------------------------------------------------------------ helpers

    /** A rectangle with its corner pixels cut. */
    private static void body(GuiGraphics g, int x, int y, int w, int h, int c) {
        g.fill(x + 1, y, x + w - 1, y + h, c);
        g.fill(x, y + 1, x + 1, y + h - 1, c);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, c);
    }

    /** A 1px outline that follows body(). */
    private static void frame(GuiGraphics g, int x, int y, int w, int h, int c) {
        g.fill(x + 1, y, x + w - 1, y + 1, c);
        g.fill(x + 1, y + h - 1, x + w - 1, y + h, c);
        g.fill(x, y + 1, x + 1, y + h - 1, c);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, c);
    }

    /** argb with its alpha multiplied by a (0..1). */
    private static int al(int argb, float a) {
        if (a >= 0.999F) return argb;
        int alpha = Math.round(((argb >>> 24) & 255) * a);
        return (alpha << 24) | (argb & 0xFFFFFF);
    }

    private static boolean light(int rgb) {
        int r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
        return r * 0.299 + g * 0.587 + b * 0.114 > 150;
    }
}
