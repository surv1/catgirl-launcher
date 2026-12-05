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
 *  - Ban: the same, plus the ban is kept in config/voidscar-ban.json until it ends, and the mod makes
 *    no connection to Voidscar services meanwhile (the service refuses them anyway).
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
        if (isBanned) { banReason = reason; bannedUntil = Math.max(0, until); Io.run(() -> save(reason, Math.max(0, until))); }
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
        Notice n = new Notice(ban, why, Math.max(0, until));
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
