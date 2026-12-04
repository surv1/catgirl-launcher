package net.voidscar.cosmetics;

import net.minecraft.client.Minecraft;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * For the Voidscar Client menu (a separate mod, which finds this class by name): your emotes,
 * what you wear, the theme, and whether other players' cosmetics are drawn.
 */
public final class Api {
    private Api() {}

    public static boolean ready() { return true; }

    /** The eight emote ids on your wheel (null for an empty slot). */
    public static String[] wheel() { return Cosmetics.wheel().clone(); }

    public static String emoteName(String id) {
        Anim.Emote e = Anim.emote(id);
        return e == null ? id : e.name();
    }

    /** Plays an emote on you, and for everyone else on the live connection. */
    public static void play(String id) {
        if (Anim.emote(id) == null || Cosmetics.mine() == null) return;
        Minecraft.getInstance().execute(() -> {
            Anim.play(Cosmetics.mine(), id);
            Live.sendEmote(id);
        });
    }

    public static void stop() {
        Minecraft.getInstance().execute(() -> {
            Anim.stop(Cosmetics.mine());
            Live.sendStop();
        });
    }

    /** One "Name|Style|#primary|#second" entry for each piece you wear. */
    public static String[] worn() {
        Cosmetics.Look l = Cosmetics.myLook();
        List<String> out = new ArrayList<>();
        if (l == null) return new String[0];
        add(out, "Void Horns", l.horns(), Cosmetics.HORN_STYLES);
        add(out, "Rift Cloak", l.cloak(), Cosmetics.CLOAK_STYLES);
        add(out, "Scarf", l.scarf(), Cosmetics.SCARF_STYLES);
        add(out, "Floating Crown", l.crown(), Cosmetics.CROWN_STYLES);
        add(out, "Abyssal Wings", l.wings(), Cosmetics.WING_STYLES);
        add(out, "Aura", l.aura(), Cosmetics.AURA_STYLES);
        add(out, "Visor", l.visor(), Cosmetics.VISOR_STYLES);
        if (l.walk().on()) {
            Anim.Walk w = Anim.walk(l.walk().style());
            out.add("Walk Style|" + (w == null ? "Custom" : w.name()) + "|" + hex(l.walk().color()) + "|" + hex(l.walk().second()));
        }
        return out.toArray(new String[0]);
    }

    private static void add(List<String> out, String name, Cosmetics.Part p, String[] styles) {
        if (p == null || !p.on()) return;
        String style = p.style() >= 0 && p.style() < styles.length ? styles[p.style()] : "";
        style = style.isEmpty() ? "" : Character.toUpperCase(style.charAt(0)) + style.substring(1);
        out.add(name + "|" + style + "|" + hex(p.color()) + "|" + hex(p.second()));
    }

    private static String hex(int c) { return String.format(Locale.ROOT, "#%06x", c & 0xFFFFFF); }

    public static boolean showOthers() { return Cosmetics.showOthers; }
    public static void setShowOthers(boolean on) { Cosmetics.showOthers = on; }

    /** amethyst, crimson, abyssal or obsidian: the title screen, pause menu and loading screen follow. */
    public static void useTheme(String id) {
        Theme.Preset p = Theme.preset(id);
        if (p != null) Minecraft.getInstance().execute(() -> Theme.use(p));
    }

    public static String themeId() { return Theme.id(); }
}
