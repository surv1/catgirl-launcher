package net.voidscar.cosmetics;

import com.google.gson.JsonArray;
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
 * Who wears what, walks how, and which emotes are on your wheel.
 * - Yours come from config/voidscar-cosmetics.json, written by Voidscar Launcher (re-read when it changes).
 * - Everyone else's come from the Voidscar cosmetics service in small batches, and straight from the
 *   live connection when they change something while you play together (see Live).
 * Styles, walk styles and emotes are listed in shared/cosmetics-schema.ts (schema.json in this jar).
 */
public final class Cosmetics {
    /** One cosmetic: worn or not, its colour, second colour (tip, trim, accent or lens), style and glow (0..1). */
    public record Part(boolean on, int color, int second, int style, float glow) {}
    /** Your custom cape picture: sha256 of the PNG strip, frames, ms per frame, and (for you) the local file. */
    public record CapePicture(String sha, int frames, int delay, String file) {}
    /**
     * Everything a player wears, plus how they walk (walk: on = not Minecraft's own walk; style is the
     * walk's index in the schema; color/second are the trail colours) and their emote colours.
     */
    public record Look(Part horns, Part cloak, CapePicture capePicture, Part scarf, Part crown, Part wings, Part aura, Part visor, Part walk, Part emotes,
                       Part headwear, Part back, Part ears, Part tail) {
        boolean any() { return horns.on || cloak.on || scarf.on || crown.on || wings.on || aura.on || visor.on || walk.on || headwear.on || back.on || ears.on || tail.on; }
        Look withoutPicture() { return new Look(horns, cloak, null, scarf, crown, wings, aura, visor, walk, emotes, headwear, back, ears, tail); }
    }

    static final String[] HORN_STYLES = {"swept", "ram"};
    static final String[] CLOAK_STYLES = {"rift", "sigil", "scar", "plain"};
    static final String[] SCARF_STYLES = {"void", "tattered", "crimson"};
    static final String[] CROWN_STYLES = {"crown", "halo"};
    static final String[] WING_STYLES = {"seraph", "fallen"};
    static final String[] AURA_STYLES = {"embers", "rift", "sparks", "runes"};
    static final String[] VISOR_STYLES = {"rift", "shard"};

    /** look = null means "checked: no cosmetics" (a negative cache entry); next = when to ask again. */
    /** noPicture: the same look without the cape picture, made once (asked for every frame when pictures are hidden). */
    private record Cached(Look look, long at, long next, Look noPicture) {
        Cached(Look look, long at, long next) { this(look, at, next, look == null || look.capePicture() == null ? look : look.withoutPicture()); }
    }
    private static final long REFRESH_MS = 5 * 60 * 1000;
    /** Players without Voidscar cosmetics are asked about again only this often (the live connection tells us sooner). */
    private static final long NEGATIVE_REFRESH_MS = 15 * 60 * 1000;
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
    private static volatile JsonObject myItems = null;
    private static volatile boolean showOthersPictures = true;
    /** Off = other players' cosmetics and walk styles aren't drawn at all (the Voidscar Client menu's switch). */
    static volatile boolean showOthers = true;
    /** The launcher's "Emote sounds" setting. */
    static volatile boolean emoteSounds = true;
    private static volatile String[] wheel = new String[Anim.SLOTS];
    private static volatile String liveUrl = "", liveToken = "";
    /** {"t":"look","look":…} for the live connection, built on the background thread when your look changes. */
    private static volatile String lookMessage = null;
    private static final AtomicBoolean LOOK_CHANGED = new AtomicBoolean(false);

    private Cosmetics() {}

    static String api() { return api; }
    static UUID mine() { return mine; }
    static Look myLook() { return myLook; }
    static String liveUrl() { return liveUrl; }
    static String liveToken() { return liveToken; }
    /** The eight emote ids on your wheel (null for an empty slot). */
    static String[] wheel() { return wheel; }
    /** What you wear, as the service stores it (for the live connection). */
    static JsonObject myItems() { return myItems; }
    static String lookMessage() { return lookMessage; }

    static void init(File configFile) {
        file = configFile;
        reloadIfChanged();
        // all file reading, JSON and web requests happen on the background thread
        Io.every(2000, () -> { if (reloadIfChanged()) LOOK_CHANGED.set(true); });
        Io.every(1000, Cosmetics::fetchSome);
        Io.every(5 * 60 * 1000, () -> {
            CACHE.entrySet().removeIf(e -> System.currentTimeMillis() - e.getValue().at > 4 * REFRESH_MS);
            BY_SERVER_ID.clear(); // players who left; everyone else is matched again (and asked about if still unknown)
        });
    }

    /** Called every client tick: only passes on a change the background thread already read. */
    static void tick(int tick) {
        if (LOOK_CHANGED.getAndSet(false)) Live.sendLook();
    }

    /** The look of the player drawn as this entity, or null. Never blocks. */
    public static Look forEntity(int entityId) {
        UUID id = uuidOf(entityId);
        return id == null ? null : forUuid(id);
    }

    static UUID uuidOf(int entityId) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null) return null;
        Entity e = mc.level.getEntity(entityId);
        return e instanceof Player p ? who(p) : null;
    }

    // ------------------------------------------------------------------ who is who (cracked servers)
    /*
     * An offline-mode (cracked) server gives every player a made-up UUID, version 3 of
     * "OfflinePlayer:<name>", not their real one. Cosmetics, walk styles and emotes are all kept under
     * the real UUID, so for such a player we go by name: the live connection tells us each Voidscar
     * player's name, and the service answers name lookups. You are always your own real UUID (from
     * the launcher), whatever the server calls you.
     */
    private static final Map<String, UUID> NAMES = new ConcurrentHashMap<>();      // lower-case name → real UUID
    private static final Map<UUID, UUID> BY_SERVER_ID = new ConcurrentHashMap<>(); // the server's UUID → the one we use
    private static final Map<String, Long> NAME_NEXT = new ConcurrentHashMap<>();  // names asked about: when to ask again
    private static final Set<String> WANTED_NAMES = ConcurrentHashMap.newKeySet();

    private static Object matchedIn = null; // the world BY_SERVER_ID was worked out for

    /**
     * The UUID a player's cosmetics, walk and emotes are kept under. No allocation once a player is known.
     * A server whose UUID for you isn't your real one (offline mode, or a login plugin that hands out
     * other UUIDs) can't be trusted with anyone's: there, names decide. Elsewhere a real (version 4)
     * UUID is used as it is.
     */
    public static UUID who(Player p) {
        Minecraft mc = Minecraft.getInstance();
        if (mine != null && p == mc.player) return mine;
        UUID id = p.getUUID();
        if (mc.level != matchedIn) { BY_SERVER_ID.clear(); matchedIn = mc.level; }
        boolean renamed = mine != null && mc.player != null && !mc.player.getUUID().equals(mine);
        if (id.version() == 4 && !renamed) return id;
        UUID known = BY_SERVER_ID.get(id);
        if (known != null) return known;
        String name = p.getScoreboardName().toLowerCase(java.util.Locale.ROOT);
        UUID real = NAMES.get(name);
        if (real == null) {
            Long next = NAME_NEXT.get(name);
            if (next == null || System.currentTimeMillis() >= next) WANTED_NAMES.add(name);
            real = id; // until the name is known: the service also answers for offline-mode UUIDs
        }
        BY_SERVER_ID.put(id, real);
        return real;
    }

    /** Someone's name (from the live connection or the service): their offline-mode players are them. */
    static void learn(String name, UUID real) {
        if (name == null || real == null || name.isEmpty() || name.length() > 16) return;
        UUID old = NAMES.put(name.toLowerCase(java.util.Locale.ROOT), real);
        if (!real.equals(old)) BY_SERVER_ID.clear(); // worked out again on the next frame
    }

    static Look forUuid(UUID id) {
        if (id.equals(mine)) return myLook;
        if (!showOthers) return null;
        if (Bench.ON) { Look b = Bench.lookFor(id); if (b != null) return b; }
        Cached c = CACHE.get(id);
        if (c == null || System.currentTimeMillis() >= c.next) WANTED.add(id);
        if (c == null || c.look == null) return null; // unknown yet, or known to have none
        if (!showOthersPictures) return c.noPicture;
        return c.look;
    }

    /** Someone on the live connection changed what they wear: show it now. */
    static void fromLive(UUID id, JsonElement items) {
        if (id == null || id.equals(mine)) return;
        JsonObject sk = items != null && items.isJsonObject() ? obj(items.getAsJsonObject(), "skin") : null;
        if (sk != null) Skins.other(id, str(sk, "url"), sk.has("slim") && sk.get("slim").isJsonPrimitive() && sk.get("slim").getAsBoolean());
        else if (items != null && items.isJsonObject() && items.getAsJsonObject().size() == 0) Skins.clear(id); // cleared by a moderator
        Look l = parseLook(items);
        Cached old = CACHE.get(id);
        // the live message has no cape picture; keep the one we know about
        if (l != null && old != null && old.look != null && l.cloak().on() && l.capePicture() == null && old.look.capePicture() != null)
            l = new Look(l.horns(), l.cloak(), old.look.capePicture(), l.scarf(), l.crown(), l.wings(), l.aura(), l.visor(), l.walk(), l.emotes(), l.headwear(), l.back(), l.ears(), l.tail());
        long now = System.currentTimeMillis();
        CACHE.put(id, new Cached(l != null && l.any() ? l : null, now, now + REFRESH_MS));
    }

    // ------------------------------------------------------------------ yours
    /** Returns true if the file changed. */
    private static boolean reloadIfChanged() {
        if (file == null) return false;
        long stamp = file.isFile() ? file.lastModified() : 0;
        if (stamp == fileStamp) return false;
        fileStamp = stamp;
        if (stamp == 0) return false;
        try {
            JsonObject o = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
            api = str(o, "api").replaceAll("/+$", "");
            mine = parseUuid(str(o, "uuid"));
            showOthersPictures = !o.has("showCapePictures") || !o.get("showCapePictures").isJsonPrimitive() || o.get("showCapePictures").getAsBoolean();
            emoteSounds = !o.has("emoteSounds") || !o.get("emoteSounds").isJsonPrimitive() || o.get("emoteSounds").getAsBoolean();
            JsonObject items = obj(o, "items");
            myItems = items;
            // a skin you just put on in the launcher: on you now, and its Mojang link goes out with your look
            JsonObject skin = obj(o, "skin");
            Skins.mine(mine, skin == null ? "" : str(skin, "file"), skin != null && skin.has("slim") && skin.get("slim").getAsBoolean());
            if (items != null) {
                JsonObject look = items.deepCopy();
                if (skin != null && !str(skin, "url").isEmpty()) { JsonObject sk = new JsonObject(); sk.addProperty("url", str(skin, "url")); sk.addProperty("slim", skin.has("slim") && skin.get("slim").getAsBoolean()); look.add("skin", sk); }
                JsonObject m = new JsonObject(); m.addProperty("t", "look"); m.add("look", look); lookMessage = m.toString();
            }
            else lookMessage = null;
            Look l = parseLook(items);
            myLook = l; // kept even with nothing worn: your emote colours live here too
            String[] w = new String[Anim.SLOTS];
            JsonObject em = items == null ? null : obj(items, "emotes");
            if (em != null && em.has("wheel") && em.get("wheel").isJsonArray()) {
                JsonArray a = em.getAsJsonArray("wheel");
                for (int i = 0; i < Anim.SLOTS && i < a.size(); i++) w[i] = a.get(i).isJsonPrimitive() && Anim.emote(a.get(i).getAsString()) != null ? a.get(i).getAsString() : null;
            } else {
                w = Anim.defaultWheel();
            }
            wheel = w;
            // the launcher was told you're banned (or not any more)
            JsonObject ban = obj(o, "ban");
            JsonObject pass = obj(o, "live");
            Moderation.fromLauncher(ban == null ? "" : str(ban, "reason"), ban != null && ban.has("until") ? ban.get("until").getAsLong() : 0, ban != null,
                pass != null && !str(pass, "token").isEmpty());
            JsonObject live = obj(o, "live");
            liveUrl = live == null ? "" : str(live, "url");
            liveToken = live == null ? "" : str(live, "token");
            return true;
        } catch (Exception ex) {
            VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't read cosmetics: {}", ex.toString());
            return false;
        }
    }

    // ------------------------------------------------------------------ everyone else
    private static void fetchSome() {
        if (api.isEmpty() || (WANTED.isEmpty() && WANTED_NAMES.isEmpty()) || !BUSY.compareAndSet(false, true)) return;
        List<UUID> batch = new ArrayList<>();
        for (UUID u : WANTED) { if (batch.size() >= BATCH) break; batch.add(u); }
        batch.forEach(WANTED::remove);
        List<String> names = new ArrayList<>();
        for (String n : WANTED_NAMES) { if (names.size() >= BATCH) break; names.add(n); }
        names.forEach(WANTED_NAMES::remove);
        StringBuilder q = new StringBuilder();
        for (UUID u : batch) { if (q.length() > 0) q.append(','); q.append(u.toString().replace("-", "")); }
        long now = System.currentTimeMillis();
        for (String n : names) NAME_NEXT.put(n, now + RETRY_MS);
        if (!names.isEmpty()) q.append("&names=").append(String.join(",", names)); // names are [a-z0-9_]
        for (UUID u : batch) { // until the answer comes (or if it fails), don't ask again for a minute
            Cached old = CACHE.get(u);
            CACHE.put(u, new Cached(old == null ? null : old.look, old == null ? 0 : old.at, now + RETRY_MS));
        }
        HttpRequest req = HttpRequest.newBuilder(URI.create(api + "/v1/cosmetics?uuids=" + q))
            .timeout(Duration.ofSeconds(10)).header("User-Agent", "VoidscarCosmetics").GET().build();
        HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString()).whenComplete((res, err) -> {
            try {
                if (err != null || res.statusCode() != 200) return;
                JsonObject o = JsonParser.parseString(res.body()).getAsJsonObject();
                long at = System.currentTimeMillis();
                for (UUID u : batch) {
                    Look l = parseLook(o.get(u.toString().replace("-", "")));
                    boolean has = l != null && l.any();
                    CACHE.put(u, new Cached(has ? l : null, at, at + (has ? REFRESH_MS : NEGATIVE_REFRESH_MS)));
                }
                // players found by name: their looks come under their real UUID
                JsonObject found = obj(o, "names");
                for (String n : names) {
                    UUID real = found == null ? null : parseUuid(str(found, n));
                    NAME_NEXT.put(n, at + (real == null ? NEGATIVE_REFRESH_MS : REFRESH_MS));
                    if (real == null) continue;
                    Look l = parseLook(o.get(real.toString().replace("-", "")));
                    boolean has = l != null && l.any();
                    if (!real.equals(mine)) CACHE.put(real, new Cached(has ? l : null, at, at + (has ? REFRESH_MS : NEGATIVE_REFRESH_MS)));
                    learn(n, real);
                }
            } catch (Exception ignored) {
                // a bad answer: try again in a minute
            } finally {
                BUSY.set(false);
            }
        });
    }

    // ------------------------------------------------------------------ parsing
    static Look parseLook(JsonElement el) {
        if (el == null || !el.isJsonObject()) return null;
        JsonObject o = el.getAsJsonObject();
        JsonObject cloak = obj(o, "cloak");
        Part walk = walkPart(obj(o, "walk"));
        JsonObject em = obj(o, "emotes");
        // the old simple Cat Ears and Fox Tail accessories are now the fur Ears and Tail
        JsonObject hw = obj(o, "headwear"), bk = obj(o, "back"), ears = obj(o, "ears"), tail = obj(o, "tail");
        if (ears == null && hw != null && "cat-ears".equals(str(hw, "style"))) { ears = migrated(hw, "fox", "inner"); hw = null; }
        if (tail == null && bk != null && "fox-tail".equals(str(bk, "style"))) { tail = migrated(bk, "fluffy", "tip"); bk = null; }
        Part emotes = new Part(true, color(em, "color", 0x9333EA), color(em, "accent", 0xC026D3), 0, glowOf(em, 75) / 100F);
        return new Look(part(obj(o, "horns"), HORN_STYLES, 0x1A1524, "tip", 0xC026D3), part(cloak, CLOAK_STYLES, 0x12101A, "trim", 0x9333EA), picture(cloak),
            part(obj(o, "scarf"), SCARF_STYLES, 0x171226, "trim", 0xA855F7), part(obj(o, "crown"), CROWN_STYLES, 0xC4B5FD, "", 0xC4B5FD),
            part(obj(o, "wings"), WING_STYLES, 0x2E2442, "", 0x2E2442), part(obj(o, "aura"), AURA_STYLES, 0x9333EA, "accent", 0xF43F5E),
            part(obj(o, "visor"), VISOR_STYLES, 0x0D0A16, "lens", 0xC026D3), walk, emotes,
            part(hw, Accessories.HEADWEAR_STYLES, 0x2A2236, "second", 0xF9A8D4), part(bk, Accessories.BACK_STYLES, 0x3B2F4F, "second", 0xA855F7),
            part(ears, Fur.EAR_STYLES, 0xE8833A, "inner", 0xF6C9B3), part(tail, Fur.TAIL_STYLES, 0xE8833A, "tip", 0xFDF4E7));
    }

    /** An old accessory's settings as an ears or tail item (its second colour becomes the inner ear or the tip). */
    private static JsonObject migrated(JsonObject old, String style, String secondKey) {
        JsonObject n = old.deepCopy();
        n.addProperty("style", style);
        if (old.has("second")) n.add(secondKey, old.get("second"));
        return n;
    }

    private static Part walkPart(JsonObject w) {
        int idx = w == null ? 0 : Math.max(0, Anim.walkIndex(str(w, "style")));
        return new Part(idx > 0, color(w, "color", 0x9333EA), color(w, "accent", 0xC026D3), idx, glowOf(w, 60) / 100F);
    }

    private static Part part(JsonObject i, String[] styles, int defColor, String secondKey, int defSecond) {
        int second = secondKey.isEmpty() ? 0xFF000000 | defSecond : color(i, secondKey, defSecond);
        if (i == null) return new Part(false, 0xFF000000 | defColor, second, 0, 0.7F);
        boolean on = i.has("on") && i.get("on").isJsonPrimitive() && i.get("on").getAsBoolean();
        return new Part(on, color(i, "color", defColor), second, styleIndex(i, styles), glowOf(i, 70) / 100F);
    }

    private static int glowOf(JsonObject i, int def) {
        if (i == null || !i.has("glow") || !i.get("glow").isJsonPrimitive()) return def;
        try { return Math.max(0, Math.min(100, Math.round(i.get("glow").getAsFloat()))); } catch (Exception e) { return def; }
    }

    static JsonObject obj(JsonObject o, String key) {
        return o != null && o.has(key) && o.get(key).isJsonObject() ? o.getAsJsonObject(key) : null;
    }

    private static int styleIndex(JsonObject o, String[] styles) {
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
        String s = str(o, key);
        if (s.matches("#[0-9a-fA-F]{6}")) return 0xFF000000 | Integer.parseInt(s.substring(1), 16);
        return 0xFF000000 | def;
    }

    static String str(JsonObject o, String key) {
        if (o == null) return "";
        JsonElement el = o.get(key);
        return el != null && el.isJsonPrimitive() ? el.getAsString() : "";
    }

    static UUID parseUuid(String s) {
        String h = s.replace("-", "").toLowerCase();
        if (!h.matches("[0-9a-f]{32}")) return null;
        return UUID.fromString(h.substring(0, 8) + "-" + h.substring(8, 12) + "-" + h.substring(12, 16) + "-" + h.substring(16, 20) + "-" + h.substring(20));
    }
}
