package net.voidscar.cosmetics;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.loader.api.FabricLoader;

import java.io.File;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;

/**
 * The in-game Voidscar theme: config/voidscar-theme.json, written by Voidscar Launcher on every
 * launch (and whenever you change it in the launcher while the game runs). Re-read as soon as it
 * changes. Picking a theme in game writes the same file; the launcher takes it back when the game
 * closes, so both stay in step.
 *
 * { "theme": "amethyst", "name": "Voidscar Amethyst", "primary": "#9333ea", "accent": "#c026d3",
 *   "particles": "motes", "titleScreen": true, "pauseMenu": true, "loadingScreen": true }
 */
public final class Theme {
    public record Preset(String id, String name, int primary, int accent, String particles) {}
    public static final List<Preset> PRESETS = new ArrayList<>();

    private static File file;
    private static volatile long stamp = -1;
    private static volatile String id = "amethyst", name = "Voidscar Amethyst", particles = "motes";
    private static volatile int primary = 0xFF9333EA, accent = 0xFFC026D3;
    private static volatile boolean title = true, pause = true, loading = true;
    private static volatile long changedAt = 0;

    private Theme() {}

    public static String id() { return id; }
    public static String name() { return name; }
    public static int primary() { return primary; }
    public static int accent() { return accent; }
    public static String particles() { return particles; }
    public static boolean titleScreen() { return title; }
    public static boolean pauseMenu() { return pause; }
    public static boolean loadingScreen() { return loading; }
    /** When the theme last changed (for the little fade between themes). */
    public static long changedAt() { return changedAt; }

    static void init() {
        try (InputStream in = Theme.class.getResourceAsStream("/assets/voidscar_cosmetics/schema.json")) {
            JsonArray themes = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject().getAsJsonArray("themes");
            for (JsonElement el : themes) {
                JsonObject t = el.getAsJsonObject();
                PRESETS.add(new Preset(t.get("id").getAsString(), t.get("name").getAsString(), hex(t.get("primary").getAsString(), 0x9333EA), hex(t.get("accent").getAsString(), 0xC026D3), t.get("particles").getAsString()));
            }
        } catch (Exception e) {
            VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't read the theme list: {}", e.toString());
        }
        file = FabricLoader.getInstance().getConfigDir().resolve("voidscar-theme.json").toFile();
        reloadIfChanged();
        Io.every(1000, () -> reloadIfChanged(true));
    }

    /** Picks up the launcher's changes: read on the background thread, applied on the game thread. */
    static void tick(int tick) { /* nothing: see init */ }

    private static void reloadIfChanged() { reloadIfChanged(false); }

    /** Reads and parses the file here; with handOver, the values are set on the game thread. */
    private static void reloadIfChanged(boolean handOver) {
        long s = file != null && file.isFile() ? file.lastModified() : 0;
        if (s == stamp) return;
        stamp = s;
        if (s == 0) return;
        try {
            JsonObject o = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
            String newId = Cosmetics.str(o, "theme");
            Preset p = preset(newId);
            String nId = p != null ? p.id() : "custom";
            String nName = Cosmetics.str(o, "name").isEmpty() ? (p != null ? p.name() : "Custom") : Cosmetics.str(o, "name");
            int nPrimary = hex(Cosmetics.str(o, "primary"), p != null ? p.primary() : 0x9333EA);
            int nAccent = hex(Cosmetics.str(o, "accent"), p != null ? p.accent() : 0xC026D3);
            String part = Cosmetics.str(o, "particles");
            String nParticles = List.of("motes", "embers", "dust", "none").contains(part) ? part : p != null ? p.particles() : "motes";
            boolean nTitle = bool(o, "titleScreen"), nPause = bool(o, "pauseMenu"), nLoading = bool(o, "loadingScreen");
            Runnable apply = () -> {
                id = nId; name = nName; primary = nPrimary; accent = nAccent; particles = nParticles;
                title = nTitle; pause = nPause; loading = nLoading;
                changedAt = System.currentTimeMillis();
            };
            if (handOver) net.minecraft.client.Minecraft.getInstance().execute(apply); else apply.run();
        } catch (Exception e) {
            VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't read voidscar-theme.json: {}", e.toString());
        }
    }

    /** Picks a theme in game (the theme button on the pause menu and the Voidscar screen). */
    static void use(Preset p) {
        if (p == null) return;
        id = p.id(); name = p.name(); particles = p.particles();
        if (!"custom".equals(p.id())) { primary = p.primary(); accent = p.accent(); }
        changedAt = System.currentTimeMillis();
        Io.run(Theme::save);
    }

    static Preset next() {
        int i = 0;
        for (; i < PRESETS.size(); i++) if (PRESETS.get(i).id().equals(id)) break;
        for (int k = 1; k <= PRESETS.size(); k++) {
            Preset p = PRESETS.get((i + k) % PRESETS.size());
            if (!"custom".equals(p.id())) return p; // custom colours come from the launcher
        }
        return null;
    }

    static Preset preset(String pid) {
        for (Preset p : PRESETS) if (p.id().equals(pid)) return p;
        return null;
    }

    private static void save() {
        if (file == null) return;
        try {
            JsonObject o = new JsonObject();
            o.addProperty("theme", id);
            o.addProperty("name", name);
            o.addProperty("primary", String.format("#%06x", primary & 0xFFFFFF));
            o.addProperty("accent", String.format("#%06x", accent & 0xFFFFFF));
            o.addProperty("particles", particles);
            o.addProperty("titleScreen", title);
            o.addProperty("pauseMenu", pause);
            o.addProperty("loadingScreen", loading);
            o.addProperty("changedInGame", System.currentTimeMillis());
            File tmp = new File(file.getParentFile(), file.getName() + ".tmp");
            Files.writeString(tmp.toPath(), new GsonBuilder().setPrettyPrinting().create().toJson(o), StandardCharsets.UTF_8);
            Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING);
            stamp = file.lastModified();
        } catch (Exception e) {
            VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't save the theme: {}", e.toString());
        }
    }

    private static boolean bool(JsonObject o, String k) {
        return !o.has(k) || !o.get(k).isJsonPrimitive() || o.get(k).getAsBoolean();
    }

    static int hex(String s, int def) {
        if (s != null && s.matches("#[0-9a-fA-F]{6}")) return 0xFF000000 | Integer.parseInt(s.substring(1), 16);
        return 0xFF000000 | def;
    }
}
