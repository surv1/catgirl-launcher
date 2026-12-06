package net.voidscar.client;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.loader.api.FabricLoader;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The three modules (FPS, CPS, Ping) and where they sit, kept in config/voidscar-client-menu.json.
 * Saved only when something changed, and only when you close the menu or the game. Settings for
 * modules from older versions are ignored and dropped on the next save.
 */
final class Settings {
    private Settings() {}

    static final Map<String, Module> BY_ID = new LinkedHashMap<>();
    static Module[] ALL;
    static Module FPS, CPS, PING;

    static int grid = 8;             // HUD editor grid (0 = off)
    private static boolean dirty = false;
    private static File file;

    static void init() {
        FPS = add(new Module("fps", "FPS", "Frames per second", Icons.FPS, 0.004F, 0.01F,
            Module.Option.bool("label", "Label", true), Module.Option.bool("bg", "Background", true)));
        CPS = add(new Module("cps", "CPS", "Clicks per second", Icons.CPS, 0.004F, 0.075F,
            Module.Option.bool("right", "Right click", true), Module.Option.bool("bg", "Background", true)));
        PING = add(new Module("ping", "Ping", "Round trip to the server", Icons.PING, 0.004F, 0.14F,
            Module.Option.bool("label", "Label", true), Module.Option.bool("bg", "Background", true)));
        ALL = BY_ID.values().toArray(new Module[0]);
        for (Module m : ALL) m.on = true; // all three on for a fresh install

        file = FabricLoader.getInstance().getConfigDir().resolve("voidscar-client-menu.json").toFile();
        load();
        for (Module m : ALL) m.toggle.snap(m.on ? 1 : 0);
    }

    private static Module add(Module m) { BY_ID.put(m.id, m); return m; }

    static void changed() { dirty = true; }

    private static void load() {
        if (file == null || !file.isFile()) return;
        try {
            JsonObject o = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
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
            o.addProperty("grid", grid);
            JsonObject mods = new JsonObject();
            for (Module m : ALL) {
                JsonObject j = new JsonObject();
                j.addProperty("on", m.on);
                j.addProperty("x", m.fx); j.addProperty("y", m.fy); j.addProperty("scale", m.scale);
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
