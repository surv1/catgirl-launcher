package net.voidscar.cosmetics;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.DisconnectedScreen;
import net.minecraft.network.chat.Component;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * What happens when Voidscar staff kick or ban you from the admin console.
 *
 *  - Kick: you're disconnected from the server you're on (singleplayer: the game closes), and a
 *    Voidscar screen says why.
 *  - Ban: you're taken out of any server or world and the game locks to VoidscarBannedScreen (the
 *    reason, a countdown, and Quit Game) until the ban ends. Nothing gets past it: the screen can't
 *    be closed, any other screen that opens is replaced by it within a tick, and joining a server or
 *    opening a world is refused (ConnectScreenMixin, WorldOpenFlowsMixin). The ban is kept in
 *    config/voidscar-ban.json so it holds offline too, and checked with the service
 *    (GET /api/ban-status) at startup, on the title screen, before every join or world, and every few
 *    minutes; a ban that's lifted or ends lets you straight back in.
 *
 * Messages arrive on the live connection's own thread; everything that touches the game runs on the
 * game thread.
 */
final class Moderation {
    private Moderation() {}

    record Notice(boolean ban, String reason, long until) {}

    private static File file;
    private static volatile String banReason = "";
    private static volatile long bannedUntil = -1;   // -1 not banned, 0 permanent, else ms
    private static volatile Notice pending = null;   // a screen to show once the disconnect is done
    private static long pendingSince = 0;
    private static volatile long lastNotice = 0;      // the message and the close code both arrive: act once
    private static final String DEFAULT_API = "https://api.catgirlclient.lol";
    private static final java.net.http.HttpClient HTTP = java.net.http.HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(6)).build();
    private static final java.util.concurrent.atomic.AtomicBoolean CHECKING = new java.util.concurrent.atomic.AtomicBoolean();
    private static volatile long lastCheck = 0;
    private static volatile long liveBanAt = 0; // a ban just came over the live link: an answer cached before it can't undo it

    static String reason() { return banReason; }
    /** When the ban ends (ms), 0 if it's permanent, -1 if not banned. */
    static long until() { return bannedUntil; }

    /**
     * Asks the service whether you're banned (background thread; at most every 5 seconds unless
     * forced). Banned: locks the game. Not banned: forgets any saved ban and lets you back in. No
     * answer (offline): keeps whatever was known.
     */
    static void check(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && now - lastCheck < 5000) return;
        if (!CHECKING.compareAndSet(false, true)) return;
        lastCheck = now;
        java.util.UUID me;
        // you, as the launcher signed you in (the game's own session can be an offline one on a cracked setup)
        me = Cosmetics.mine();
        if (me == null) { try { me = Minecraft.getInstance().getUser().getProfileId(); } catch (Exception e) { me = null; } }
        if (me == null) { CHECKING.set(false); return; }
        String api = Cosmetics.api() == null || Cosmetics.api().isEmpty() ? DEFAULT_API : Cosmetics.api();
        java.net.http.HttpRequest req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(api + "/api/ban-status?uuid=" + me.toString().replace("-", "")))
            .timeout(java.time.Duration.ofSeconds(8)).header("User-Agent", "VoidscarCosmetics").GET().build();
        HTTP.sendAsync(req, java.net.http.HttpResponse.BodyHandlers.ofString()).whenComplete((res, err) -> {
            try {
                if (err != null || res.statusCode() != 200) return;
                JsonObject o = JsonParser.parseString(res.body()).getAsJsonObject();
                if (o.has("banned") && o.get("banned").getAsBoolean()) {
                    String why = o.has("reason") && !o.get("reason").getAsString().isBlank() ? o.get("reason").getAsString() : "No reason given";
                    long until = o.has("expiresAt") && !o.get("expiresAt").isJsonNull() ? o.get("expiresAt").getAsLong() : 0;
                    banReason = why;
                    bannedUntil = Math.max(0, until);
                    save(why, Math.max(0, until));
                    Minecraft.getInstance().execute(Moderation::lock);
                } else if (bannedUntil >= 0 && System.currentTimeMillis() - liveBanAt > 60_000) {
                    bannedUntil = -1; banReason = "";
                    if (file != null) file.delete();
                    VoidscarCosmetics.LOG.info("[Voidscar] Your Voidscar ban has been lifted");
                }
            } catch (Exception ignored) {
                // a bad answer: keep what we knew
            } finally {
                CHECKING.set(false);
            }
        });
    }

    /** Before joining a server or opening a world: true = refuse it (you're banned). Asks the service again too. */
    static boolean refusePlay() {
        check(true);
        if (!banned()) return false;
        Minecraft.getInstance().execute(Moderation::lock);
        return true;
    }

    /** Game thread: out of any world or server, and onto the locked screen. */
    static void lock() {
        if (!banned()) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc.level != null) {
            VoidscarCosmetics.LOG.info("[Voidscar] Banned from Voidscar: leaving the world");
            mc.disconnectFromWorld(Component.literal("Banned from Voidscar: " + banReason));
        }
        if (!(mc.screen instanceof VoidscarBannedScreen)) mc.setScreen(new VoidscarBannedScreen());
    }

    static void init() {
        file = FabricLoader.getInstance().getConfigDir().resolve("voidscar-ban.json").toFile();
        load(); // once, at startup, before the launcher's settings are read
    }

    /** Banned right now (and not expired)? */
    static boolean banned() {
        long u = bannedUntil;
        if (u < 0) return false;
        if (u > 0 && u <= System.currentTimeMillis()) { bannedUntil = -1; Io.run(() -> file.delete()); return false; }
        return true;
    }

    /**
     * What the launcher found: banned (it was refused a live pass), or cleared (it was given a fresh
     * pass, so any ban has ended). Neither (offline, say) leaves a saved ban as it is.
     */
    static void fromLauncher(String reason, long until, boolean isBanned, boolean freshPass) {
        if (isBanned) { banReason = reason; bannedUntil = Math.max(0, until); Io.run(() -> save(reason, Math.max(0, until))); Minecraft.getInstance().execute(Moderation::lock); }
        else if (freshPass && bannedUntil >= 0) { bannedUntil = -1; banReason = ""; if (file != null) Io.run(() -> file.delete()); }
    }

    /** From the live connection: a moderation message, or the close code if no message came. */
    static void received(boolean ban, String reason, long until) {
        long now = System.currentTimeMillis();
        if (now - lastNotice < 5000) return;
        lastNotice = now;
        String why = reason == null || reason.isBlank() ? "No reason given" : reason.trim();
        if (ban) {
            banReason = why;
            bannedUntil = Math.max(0, until);
            Io.run(() -> save(why, Math.max(0, until)));
        }
        if (ban) {
            liveBanAt = now;
            Minecraft.getInstance().execute(Moderation::lock);
            check(true); // the exact end time (the close code alone doesn't carry it)
            return;
        }
        Notice n = new Notice(false, why, 0);
        Minecraft.getInstance().execute(() -> act(n));
    }

    private static void act(Notice n) {
        Minecraft mc = Minecraft.getInstance();
        VoidscarCosmetics.LOG.info("[Voidscar] {}: {}", n.ban ? "Banned from Voidscar" : "Kicked by Voidscar Staff", n.reason);
        Component text = Component.literal((n.ban ? "Banned from Voidscar: " : "Kicked by Voidscar Staff: ") + n.reason);
        if (mc.level != null && mc.getConnection() != null && !mc.isLocalServer()) {
            // the same way a server kick works: the game closes the connection and goes back to menus;
            // tick() then swaps the vanilla "disconnected" screen for ours
            pending = n;
            pendingSince = System.currentTimeMillis();
            mc.getConnection().getConnection().disconnect(text);
        } else if (mc.level != null) {
            // singleplayer (or a LAN world you host): close the game; the world is saved on the way out
            mc.stop();
        } else {
            mc.setScreen(new ModerationScreen(n));
        }
    }

    /** Every client tick: once the disconnect has happened, show our screen. */
    static void tick(Minecraft mc) {
        if (VoidscarCosmetics.TESTING) testTrigger();
        // banned: whatever happened (a screen opened, a world loaded), back to the locked screen
        if (banned() && (mc.level != null || !(mc.screen instanceof VoidscarBannedScreen)) && mc.getOverlay() == null) lock();
        // and ask again every few minutes, so a ban made while the live link was down still lands
        if (System.currentTimeMillis() - lastCheck > (banned() ? 60_000 : 300_000)) check(false);
        Notice n = pending;
        if (n == null) return;
        boolean gone = mc.level == null && (mc.screen == null || mc.screen instanceof DisconnectedScreen);
        if (gone || System.currentTimeMillis() - pendingSince > 5000) {
            pending = null;
            mc.setScreen(new ModerationScreen(n));
        }
    }

    /** In-game tests only: config/voidscar-test-moderation.json {ban, reason, until} acts as if staff sent it. */
    private static void testTrigger() {
        File f = new File(file.getParentFile(), "voidscar-test-moderation.json");
        if (!f.isFile()) return;
        try {
            JsonObject o = JsonParser.parseString(Files.readString(f.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
            f.delete();
            lastNotice = 0;
            received(o.get("ban").getAsBoolean(), o.get("reason").getAsString(), o.has("until") ? o.get("until").getAsLong() : 0);
        } catch (Exception e) { f.delete(); }
    }

    private static void load() {
        if (file == null || !file.isFile()) return;
        try {
            JsonObject o = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
            long until = o.has("until") ? o.get("until").getAsLong() : 0;
            if (until > 0 && until <= System.currentTimeMillis()) { file.delete(); return; }
            banReason = o.has("reason") ? o.get("reason").getAsString() : "";
            bannedUntil = until;
        } catch (Exception e) {
            VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't read voidscar-ban.json: {}", e.toString());
        }
    }

    private static void save(String reason, long until) {
        try {
            JsonObject o = new JsonObject();
            o.addProperty("reason", reason);
            o.addProperty("until", until);
            o.addProperty("at", System.currentTimeMillis());
            Files.writeString(file.toPath(), o.toString(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't save the ban: {}", e.toString());
        }
    }
}
