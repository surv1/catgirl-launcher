package net.voidscar.client;

import net.fabricmc.loader.api.FabricLoader;

import java.lang.reflect.Method;

/**
 * Talks to Voidscar Cosmetics (the separate cosmetics mod) for the Cosmetics, Emotes and Themes
 * tabs. Looked up once; if that mod isn't installed (or is too old) every call is a harmless no-op.
 */
final class CosmeticsBridge {
    private CosmeticsBridge() {}

    private static boolean looked = false;
    private static Method ready, wheel, emoteName, play, stop, worn, showOthers, setShowOthers, useTheme, themeId;

    static boolean available() {
        if (!looked) {
            looked = true;
            if (!FabricLoader.getInstance().isModLoaded("voidscar-cosmetics")) return false;
            try {
                Class<?> api = Class.forName("net.voidscar.cosmetics.Api");
                ready = api.getMethod("ready");
                wheel = api.getMethod("wheel");
                emoteName = api.getMethod("emoteName", String.class);
                play = api.getMethod("play", String.class);
                stop = api.getMethod("stop");
                worn = api.getMethod("worn");
                showOthers = api.getMethod("showOthers");
                setShowOthers = api.getMethod("setShowOthers", boolean.class);
                useTheme = api.getMethod("useTheme", String.class);
                themeId = api.getMethod("themeId");
            } catch (Exception e) {
                VoidscarClient.LOG.info("[Voidscar] Voidscar Cosmetics is too old for the menu's cosmetics tabs: {}", e.toString());
                ready = null;
            }
        }
        return ready != null;
    }

    private static Object call(Method m, Object... args) {
        if (!available() || m == null) return null;
        try { return m.invoke(null, args); }
        catch (Exception e) { VoidscarClient.LOG.warn("[Voidscar] Cosmetics call {} failed: {}", m.getName(), e.toString()); return null; }
    }

    static boolean ready() { return Boolean.TRUE.equals(call(ready)); }
    /** The 8 emote ids on your wheel (null for an empty slot). */
    static String[] wheel() { Object o = call(wheel); return o instanceof String[] a ? a : new String[0]; }
    static String emoteName(String id) { Object o = call(emoteName, id); return o instanceof String s ? s : id; }
    static void play(String id) { call(play, id); }
    static void stop() { call(stop); }
    /** What you wear: one "Name|Style|#primary|#second" entry per piece that's on. */
    static String[] worn() { Object o = call(worn); return o instanceof String[] a ? a : new String[0]; }
    static boolean showOthers() { Object o = call(showOthers); return !(o instanceof Boolean b) || b; }
    static void setShowOthers(boolean on) { call(setShowOthers, on); }
    static void useTheme(String id) { call(useTheme, id); }
    static String themeId() { Object o = call(themeId); return o instanceof String s ? s : null; }
}
