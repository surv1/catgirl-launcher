package net.voidscar.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;

import java.io.File;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Who wears which Voidscar cosmetics.
 * - Your own come from config/voidscar-cosmetics.json (written by the launcher, re-read when it changes).
 * - Everyone else's are fetched in small batches from the Voidscar cosmetics service and cached.
 */
public final class Cosmetics {
    /** One cosmetic: worn or not, its colour, its second colour (tip, trim or accent), its style and glow (0..1). */
    public record Part(boolean on, int color, int second, int style, float glow) {}
    /**
     * Everything a player wears. Styles: horns 0 swept / 1 ram; cloak see CLOAK_STYLES; scarf 0 void /
     * 1 tattered / 2 crimson; crown 0 crown / 1 halo; wings 0 seraph / 1 fallen; aura see AURA_STYLES.
     */
    public record Look(Part horns, Part cloak, CapePicture capePicture, Part scarf, Part crown, Part wings, Part aura) {
        boolean any() { return horns.on || cloak.on || scarf.on || crown.on || wings.on || aura.on; }
        Look withoutPicture() { return new Look(horns, cloak, null, scarf, crown, wings, aura); }
    }
    /** Every cosmetic, in menu order. */
    static final String[] KEYS = {"horns", "cloak", "scarf", "crown", "wings", "aura"};
    static final String[] HORN_STYLES = {"swept", "ram"};
    static final String[] CLOAK_STYLES = {"rift", "sigil", "scar", "plain"};
    static final String[] SCARF_STYLES = {"void", "tattered", "crimson"};
    static final String[] CROWN_STYLES = {"crown", "halo"};
    static final String[] WING_STYLES = {"seraph", "fallen"};
    static final String[] AURA_STYLES = {"embers", "rift", "sparks", "runes"};
    /** A custom cape picture: sha256 of the PNG, how many frames, ms per frame, and (for you) the local file. */
    public record CapePicture(String sha, int frames, int delay, String file) {}
    private record Cached(Look look, long at) {}

    private static final long REFRESH_MS = 5 * 60 * 1000;
    private static final long RETRY_MS = 60 * 1000;
    private static final int BATCH = 60;

    private static final Map<UUID, Cached> CACHE = new ConcurrentHashMap<>();
    private static final Set<UUID> WANTED = ConcurrentHashMap.newKeySet();
    private static final AtomicBoolean BUSY = new AtomicBoolean(false);
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();

    private static File file;
    private static long fileStamp = -1;
    private static volatile String api = "";
    private static volatile UUID mine = null;
    private static volatile Look myLook = null;
    private static volatile boolean showOthersPictures = true;
    private static JsonObject root = null; // the whole file, so the menu can change your cosmetics

    static String api() { return api; }

    private Cosmetics() {}

    static void init(File configFile) {
        file = configFile;
        reloadIfChanged();
    }

    /** Called every client tick. */
    static void tick(int tick) {
        if (tick % 40 == 0) reloadIfChanged();
        if (tick % 20 == 0) fetchSome();
        if (tick % 6000 == 0) CACHE.entrySet().removeIf(e -> System.currentTimeMillis() - e.getValue().at > 4 * REFRESH_MS);
    }

    /** The cosmetics for the entity being drawn, or null. Never blocks. */
    public static Look forEntity(int entityId) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null) return null;
        Entity e = mc.level.getEntity(entityId);
        if (!(e instanceof Player)) return null;
        UUID id = e.getUUID();
        if (id.equals(mine)) return myLook;
        Cached c = CACHE.get(id);
        if (c == null || System.currentTimeMillis() - c.at > REFRESH_MS) WANTED.add(id);
        if (c == null || c.look == null) return null;
        if (!showOthersPictures && c.look.capePicture() != null) return c.look.withoutPicture();
        return c.look;
    }

    // ------------------------------------------------------------------ your own
    private static void reloadIfChanged() {
        if (file == null) return;
        long stamp = file.isFile() ? file.lastModified() : 0;
        if (stamp == fileStamp) return;
        fileStamp = stamp;
        if (stamp == 0) return;
        try {
            JsonObject o = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
            root = o;
            api = str(o, "api").replaceAll("/+$", "");
            mine = parseUuid(str(o, "uuid"));
            showOthersPictures = !o.has("showCapePictures") || !o.get("showCapePictures").isJsonPrimitive() || o.get("showCapePictures").getAsBoolean();
            Look l = parseLook(o.get("items"));
            myLook = l != null && l.any() ? l : null;
        } catch (Exception ex) {
            VoidscarClient.LOG.warn("[Voidscar] Couldn't read cosmetics: {}", ex.toString());
        }
    }

    // ------------------------------------------------------------------ changing yours in game (Voidscar menu)
    // Changes show straight away for you. They're also written to voidscar-cosmetics-edit.json, which
    // Voidscar Launcher picks up (right away if it's open, otherwise next launch), saves and shares online.

    static boolean canEdit() { return root != null && mine != null && root.has("items") && root.get("items").isJsonObject(); }

    private static JsonObject itemJson(String key) {
        JsonObject items = root.getAsJsonObject("items");
        if (!items.has(key) || !items.get(key).isJsonObject()) items.add(key, new JsonObject());
        return items.getAsJsonObject(key);
    }

    static boolean editOn(String key) {
        if (!canEdit()) return false;
        JsonObject i = itemJson(key);
        return i.has("on") && i.get("on").isJsonPrimitive() && i.get("on").getAsBoolean();
    }

    static String editString(String key, String field, String def) {
        if (!canEdit()) return def;
        String v = str(itemJson(key), field);
        return v.isEmpty() ? def : v;
    }

    /** ARGB colour of an item's field ("color", "tip", "trim" or "accent"), with the same defaults as the launcher. */
    static int editColor(String key, String field) {
        if (!canEdit()) return 0xFF888888;
        return color(itemJson(key), field, defaultColor(key, field));
    }

    static int defaultColor(String key, String field) {
        return switch (key + "." + field) {
            case "horns.color" -> 0x1A1524;
            case "horns.tip" -> 0xC026D3;
            case "cloak.color" -> 0x12101A;
            case "cloak.trim" -> 0x9333EA;
            case "scarf.color" -> 0x171226;
            case "scarf.trim" -> 0xA855F7;
            case "crown.color" -> 0xC4B5FD;
            case "wings.color" -> 0x2E2442;
            case "aura.color" -> 0x9333EA;
            case "aura.accent" -> 0xF43F5E;
            default -> 0x888888;
        };
    }

    /** The second colour's field name for an item ("tip", "trim", "accent"), or "" if it has none. */
    static String secondField(String key) {
        return switch (key) { case "horns" -> "tip"; case "cloak", "scarf" -> "trim"; case "aura" -> "accent"; default -> ""; };
    }

    /** Glow strength 0..100 (70 when unset). */
    static int editGlow(String key) {
        if (!canEdit()) return 70;
        return glowOf(itemJson(key));
    }

    /** The style index of an item (0 when unset or unknown). */
    static int editStyle(String key) {
        if (!canEdit()) return 0;
        return styleIndex(itemJson(key), styles(key));
    }

    static String[] styles(String key) {
        return switch (key) {
            case "horns" -> HORN_STYLES;
            case "cloak" -> CLOAK_STYLES;
            case "scarf" -> SCARF_STYLES;
            case "crown" -> CROWN_STYLES;
            case "wings" -> WING_STYLES;
            case "aura" -> AURA_STYLES;
            default -> new String[] {""};
        };
    }

    /** Changes one thing (e.g. "ears", "on", true or "tail", "color", "#5a3a28"). */
    static void edit(String key, String field, Object value) {
        if (!canEdit()) return;
        JsonObject i = itemJson(key);
        if (value instanceof Boolean b) i.addProperty(field, b);
        else if (value instanceof Number n) i.addProperty(field, n);
        else i.addProperty(field, String.valueOf(value));
        Look l = parseLook(root.get("items"));
        myLook = l != null && l.any() ? l : null;
        try {
            com.google.gson.Gson gson = new com.google.gson.GsonBuilder().setPrettyPrinting().create();
            Files.writeString(file.toPath(), gson.toJson(root), StandardCharsets.UTF_8);
            fileStamp = file.lastModified(); // don't re-read our own write
            JsonObject edits = new JsonObject();
            JsonObject items = root.getAsJsonObject("items");
            for (String k : KEYS) {
                if (!items.has(k) || !items.get(k).isJsonObject()) continue;
                JsonObject src = items.getAsJsonObject(k), out = new JsonObject();
                for (String f : new String[] {"on", "color", "tip", "trim", "accent", "style", "glow"}) if (src.has(f)) out.add(f, src.get(f));
                edits.add(k, out);
            }
            JsonObject o = new JsonObject();
            o.addProperty("uuid", mine.toString().replace("-", ""));
            o.addProperty("at", System.currentTimeMillis());
            o.add("items", edits);
            File editFile = new File(file.getParentFile(), "voidscar-cosmetics-edit.json");
            File tmp = new File(file.getParentFile(), "voidscar-cosmetics-edit.json.tmp");
            Files.writeString(tmp.toPath(), gson.toJson(o), StandardCharsets.UTF_8);
            Files.move(tmp.toPath(), editFile.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception ex) {
            VoidscarClient.LOG.warn("[Voidscar] Couldn't save your cosmetics: {}", ex.toString());
        }
    }

    // ------------------------------------------------------------------ everyone else
    private static void fetchSome() {
        if (api.isEmpty() || WANTED.isEmpty() || !BUSY.compareAndSet(false, true)) return;
        List<UUID> batch = new ArrayList<>();
        for (UUID u : WANTED) { if (batch.size() >= BATCH) break; batch.add(u); }
        batch.forEach(WANTED::remove);
        StringBuilder q = new StringBuilder();
        for (UUID u : batch) { if (q.length() > 0) q.append(','); q.append(u.toString().replace("-", "")); }
        long now = System.currentTimeMillis();
        // Until the answer arrives (or if it fails), don't ask again for a minute.
        for (UUID u : batch) {
            Cached old = CACHE.get(u);
            CACHE.put(u, new Cached(old == null ? null : old.look, now - REFRESH_MS + RETRY_MS));
        }
        HttpRequest req = HttpRequest.newBuilder(URI.create(api + "/v1/cosmetics?uuids=" + q))
            .timeout(Duration.ofSeconds(10))
            .header("User-Agent", "VoidscarClient")
            .GET().build();
        HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString()).whenComplete((res, err) -> {
            try {
                if (err != null || res.statusCode() != 200) return;
                JsonObject o = JsonParser.parseString(res.body()).getAsJsonObject();
                long at = System.currentTimeMillis();
                for (UUID u : batch) {
                    Look l = parseLook(o.get(u.toString().replace("-", "")));
                    CACHE.put(u, new Cached(l != null && l.any() ? l : null, at));
                }
            } catch (Exception ignored) {
                // bad answer: try again in a minute
            } finally {
                BUSY.set(false);
            }
        });
    }

    // ------------------------------------------------------------------ parsing
    static Look parseLook(JsonElement el) {
        if (el == null || !el.isJsonObject()) return null;
        JsonObject o = el.getAsJsonObject();
        JsonObject horns = obj(o, "horns"), cloak = obj(o, "cloak"), scarf = obj(o, "scarf"), crown = obj(o, "crown"), wings = obj(o, "wings"), aura = obj(o, "aura");
        // From older launchers: the scarf was a cloak style, and Runes were called "orbit".
        boolean oldScarf = cloak != null && "scarf".equals(str(cloak, "style"));
        if (oldScarf && scarf == null) scarf = cloak;
        Part c = part(cloak, "cloak", CLOAK_STYLES);
        if (oldScarf) c = new Part(false, c.color(), c.second(), 0, c.glow());
        Part sc = part(scarf, "scarf", SCARF_STYLES);
        if (oldScarf && scarf == cloak) sc = new Part(sc.on(), sc.color(), sc.second(), 0, sc.glow());
        Part a = part(aura, "aura", AURA_STYLES);
        if (aura != null && "orbit".equals(str(aura, "style"))) a = new Part(a.on(), a.color(), a.second(), 3, a.glow());
        return new Look(part(horns, "horns", HORN_STYLES), c, picture(cloak), sc, part(crown, "crown", CROWN_STYLES), part(wings, "wings", WING_STYLES), a);
    }

    private static Part part(JsonObject i, String key, String[] styles) {
        String f2 = secondField(key);
        int second = f2.isEmpty() ? 0xFF000000 | defaultColor(key, "color") : color(i, f2, defaultColor(key, f2));
        if (i == null) return new Part(false, 0xFF000000 | defaultColor(key, "color"), second, 0, 0.7F);
        boolean on = i.has("on") && i.get("on").isJsonPrimitive() && i.get("on").getAsBoolean();
        return new Part(on, color(i, "color", defaultColor(key, "color")), second, styleIndex(i, styles), glowOf(i) / 100F);
    }

    private static int glowOf(JsonObject i) {
        if (i == null || !i.has("glow") || !i.get("glow").isJsonPrimitive()) return 70;
        try { return Math.max(0, Math.min(100, Math.round(i.get("glow").getAsFloat()))); } catch (Exception e) { return 70; }
    }

    private static JsonObject obj(JsonObject o, String key) {
        return o.has(key) && o.get(key).isJsonObject() ? o.getAsJsonObject(key) : null;
    }

    private static int styleIndex(JsonObject o, String[] styles) {
        if (o == null) return 0;
        String v = str(o, "style");
        for (int i = 0; i < styles.length; i++) if (styles[i].equals(v)) return i;
        return 0;
    }

    private static CapePicture picture(JsonObject cape) {
        if (cape == null) return null;
        String sha = str(cape, "image");
        if (!sha.matches("[0-9a-f]{64}")) return null;
        int frames = cape.has("frames") && cape.get("frames").isJsonPrimitive() ? cape.get("frames").getAsInt() : 1;
        int delay = cape.has("delay") && cape.get("delay").isJsonPrimitive() ? cape.get("delay").getAsInt() : 100;
        return new CapePicture(sha, Math.max(1, Math.min(32, frames)), Math.max(20, Math.min(2000, delay)), str(cape, "file"));
    }

    private static int color(JsonObject o, String key, int def) {
        if (o == null) return 0xFF000000 | def;
        String s = str(o, key);
        if (s.matches("#[0-9a-fA-F]{6}")) return 0xFF000000 | Integer.parseInt(s.substring(1), 16);
        return 0xFF000000 | def;
    }

    private static String str(JsonObject o, String key) {
        JsonElement el = o.get(key);
        return el != null && el.isJsonPrimitive() ? el.getAsString() : "";
    }

    static UUID parseUuid(String s) {
        String h = s.replace("-", "").toLowerCase();
        if (!h.matches("[0-9a-f]{32}")) return null;
        return UUID.fromString(h.substring(0, 8) + "-" + h.substring(8, 12) + "-" + h.substring(12, 16) + "-" + h.substring(16, 20) + "-" + h.substring(20));
    }
}
