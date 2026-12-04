package net.voidscar.client;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.world.item.Items;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The twelve modules and what you set in the menu, kept in config/voidscar-client-menu.json.
 * Saved only when something changed, and only when you close the menu or the game.
 */
final class Settings {
    private Settings() {}

    static final Map<String, Module> BY_ID = new LinkedHashMap<>();
    static Module[] ALL;
    static Module FPS, PING, CPS, KEYS, COORDS, ARMOR, POTIONS, SPRINT, ZOOM, FREELOOK, FULLBRIGHT, HITCOLOR;

    static String theme = "amethyst";
    static int grid = 8;             // HUD editor grid (0 = off)
    private static boolean themeChosen = false;
    private static boolean dirty = false;
    private static File file;

    static final String[] HIT_NAMES = {"Amethyst", "Crimson", "Cyan", "Gold", "White"};
    static final int[] HIT_COLORS = {0xFF8B5CF6, 0xFFE11D48, 0xFF22D3EE, 0xFFFACC15, 0xFFF8FAFC};

    static void init() {
        FPS = add(new Module("fps", "FPS", "Frames per second", Items.CLOCK, true, 0.004F, 0.01F,
            Module.Option.bool("bg", "Background", true), Module.Option.bool("label", "Show \"fps\"", true)));
        PING = add(new Module("ping", "Ping", "Delay to the server", Items.ENDER_PEARL, true, 0.004F, 0.075F,
            Module.Option.bool("bg", "Background", true), Module.Option.bool("label", "Show \"ms\"", true)));
        CPS = add(new Module("cps", "CPS", "Clicks per second", Items.STONE_BUTTON, true, 0.004F, 0.14F,
            Module.Option.bool("bg", "Background", true), Module.Option.bool("right", "Right clicks too", true)));
        KEYS = add(new Module("keystrokes", "Keystrokes", "WASD, mouse and jump", Items.LEVER, true, 0.004F, 0.985F,
            Module.Option.bool("mouse", "Mouse buttons", true), Module.Option.bool("space", "Space bar", true), Module.Option.bool("cps", "CPS on mouse keys", true)));
        COORDS = add(new Module("coords", "Coordinates", "Where you are", Items.COMPASS, true, 0.004F, 0.205F,
            Module.Option.bool("bg", "Background", true), Module.Option.bool("facing", "Facing direction", true)));
        ARMOR = add(new Module("armor", "Armor HUD", "Durability at a glance", Items.IRON_CHESTPLATE, true, 0.996F, 0.62F,
            Module.Option.bool("held", "Held item", true), Module.Option.choice("dura", "Durability", 0, "Number", "Percent", "Hidden")));
        POTIONS = add(new Module("potions", "Potion Effects", "Effects and time left", Items.POTION, true, 0.996F, 0.3F,
            Module.Option.bool("bg", "Background", true), Module.Option.bool("names", "Effect names", true)));
        SPRINT = add(new Module("sprint", "Toggle Sprint", "Tap to keep sprinting", Items.FEATHER, true, 0.004F, 0.3F,
            Module.Option.bool("hud", "Show on HUD", true)));
        ZOOM = add(new Module("zoom", "Smooth Zoom", "Hold C to zoom in", Items.SPYGLASS, false, 0, 0,
            Module.Option.slider("amount", "Zoom", 2, 10, 0.5F, 4, "x"), Module.Option.bool("scroll", "Scroll to adjust", true), Module.Option.bool("smooth", "Smooth camera", false)));
        FREELOOK = add(new Module("freelook", "Freelook", "Look around, keep walking", Items.ENDER_EYE, false, 0, 0,
            Module.Option.choice("mode", "Key", 0, "Hold", "Toggle"), Module.Option.bool("invert", "Invert up and down", false)));
        FULLBRIGHT = add(new Module("fullbright", "Fullbright", "See in the dark", Items.GLOWSTONE_DUST, false, 0, 0));
        HITCOLOR = add(new Module("hitcolor", "Hit Color", "Your own hurt tint", Items.IRON_SWORD, false, 0, 0,
            Module.Option.colors("color", "Colour", 0, HIT_NAMES, HIT_COLORS), Module.Option.slider("strength", "Strength", 20, 90, 5, 55, "%")));
        ALL = BY_ID.values().toArray(new Module[0]);
        // on for a fresh install
        for (Module m : new Module[] {FPS, PING, CPS, KEYS, ARMOR, POTIONS}) m.on = true;

        file = FabricLoader.getInstance().getConfigDir().resolve("voidscar-client-menu.json").toFile();
        load();
        for (Module m : ALL) m.toggle.snap(m.on ? 1 : 0);
        Draw.accent = Draw.THEMES[Draw.themeIndex(theme)].accent();
    }

    private static Module add(Module m) { BY_ID.put(m.id, m); return m; }

    static boolean themeChosen() { return themeChosen; }
    static void setTheme(String id) { theme = Draw.THEMES[Draw.themeIndex(id)].id(); themeChosen = true; Draw.accent = Draw.THEMES[Draw.themeIndex(theme)].accent(); changed(); }

    static void changed() { dirty = true; }

    private static void load() {
        if (file == null || !file.isFile()) return;
        try {
            JsonObject o = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
            if (o.has("theme")) { theme = o.get("theme").getAsString(); themeChosen = true; }
            if (o.has("grid")) grid = o.get("grid").getAsInt();
            JsonObject mods = o.has("modules") ? o.getAsJsonObject("modules") : new JsonObject();
            for (Map.Entry<String, JsonElement> e : mods.entrySet()) {
                Module m = BY_ID.get(e.getKey());
                if (m == null || !e.getValue().isJsonObject()) continue;
                JsonObject j = e.getValue().getAsJsonObject();
                if (j.has("on")) m.on = j.get("on").getAsBoolean();
                if (j.has("x")) m.fx = clamp01(j.get("x").getAsFloat());
                if (j.has("y")) m.fy = clamp01(j.get("y").getAsFloat());
                if (j.has("scale")) m.scale = Math.max(0.5F, Math.min(2.5F, j.get("scale").getAsFloat()));
                JsonObject opts = j.has("opts") ? j.getAsJsonObject("opts") : new JsonObject();
                for (Module.Option op : m.options) if (opts.has(op.key)) op.set(opts.get(op.key).getAsFloat());
            }
        } catch (Exception e) {
            VoidscarClient.LOG.warn("[Voidscar] Couldn't read voidscar-client-menu.json, using defaults: {}", e.toString());
        }
    }

    /** Writes the file if anything changed since the last save. */
    static void saveIfChanged() {
        if (!dirty || file == null) return;
        dirty = false;
        try {
            JsonObject o = new JsonObject();
            if (themeChosen) o.addProperty("theme", theme);
            o.addProperty("grid", grid);
            JsonObject mods = new JsonObject();
            for (Module m : ALL) {
                JsonObject j = new JsonObject();
                j.addProperty("on", m.on);
                if (m.hud) { j.addProperty("x", m.fx); j.addProperty("y", m.fy); j.addProperty("scale", m.scale); }
                JsonObject opts = new JsonObject();
                for (Module.Option op : m.options) opts.addProperty(op.key, op.value);
                j.add("opts", opts);
                mods.add(m.id, j);
            }
            o.add("modules", mods);
            file.getParentFile().mkdirs();
            File tmp = new File(file.getParentFile(), file.getName() + ".tmp");
            Files.writeString(tmp.toPath(), new GsonBuilder().setPrettyPrinting().create().toJson(o), StandardCharsets.UTF_8);
            Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception e) {
            VoidscarClient.LOG.warn("[Voidscar] Couldn't save voidscar-client-menu.json: {}", e.toString());
        }
    }

    static void resetLayout() {
        for (Module m : ALL) { m.fx = m.defFx; m.fy = m.defFy; m.scale = 1F; }
        changed();
    }

    private static float clamp01(float v) { return Math.max(0F, Math.min(1F, v)); }
}
