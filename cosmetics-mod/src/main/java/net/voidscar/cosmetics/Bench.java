package net.voidscar.cosmetics;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.Player;

import java.io.File;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.UUID;

/**
 * Only for the multiplayer benchmark on CI (-Dvoidscar.bench=true): gives every other player a full
 * Voidscar look and random emotes, and logs FPS, render-thread allocation (MB/s) and the slowest frame
 * every second. config/voidscar-bench.json switches the looks on and off: {"looks": true, "emotes": true}.
 * Does nothing at all in normal play.
 */
final class Bench {
    static final boolean ON = Boolean.getBoolean("voidscar.bench");
    private static volatile boolean looks = false, emotes = false;
    private static final Cosmetics.Look[] LOOKS = new Cosmetics.Look[4];
    private static long fileStamp = -1, lastLog = 0, lastAlloc = -1, lastFrame = 0, worstFrame = 0;
    private static File file;
    private static com.sun.management.ThreadMXBean threads;

    private Bench() {}

    static void init() {
        if (!ON) return;
        file = FabricLoader.getInstance().getConfigDir().resolve("voidscar-bench.json").toFile();
        String[] json = {
            "{\"scarf\":{\"on\":true,\"style\":\"tattered\",\"glow\":85},\"wings\":{\"on\":true,\"style\":\"fallen\",\"glow\":80},\"aura\":{\"on\":true,\"style\":\"runes\",\"glow\":80},\"visor\":{\"on\":true,\"style\":\"rift\",\"glow\":90},\"back\":{\"on\":true,\"style\":\"backpack\"},\"walk\":{\"style\":\"void-stride\"}}",
            "{\"horns\":{\"on\":true,\"style\":\"ram\"},\"cloak\":{\"on\":true,\"style\":\"sigil\"},\"aura\":{\"on\":true,\"style\":\"embers\"},\"tail\":{\"on\":true,\"style\":\"nine\"},\"ears\":{\"on\":true,\"style\":\"fox\"},\"walk\":{\"style\":\"shadow-sprint\"}}",
            "{\"crown\":{\"on\":true,\"style\":\"halo\"},\"wings\":{\"on\":true,\"style\":\"seraph\"},\"scarf\":{\"on\":true,\"style\":\"crimson\"},\"aura\":{\"on\":true,\"style\":\"sparks\"},\"headwear\":{\"on\":true,\"style\":\"headphones\"},\"walk\":{\"style\":\"phantom-glide\"}}",
            "{\"ears\":{\"on\":true,\"style\":\"lynx\"},\"tail\":{\"on\":true,\"style\":\"fluffy\"},\"cloak\":{\"on\":true,\"style\":\"rift\"},\"crown\":{\"on\":true,\"style\":\"crown\"},\"aura\":{\"on\":true,\"style\":\"rift\"},\"walk\":{\"style\":\"void-stride\"}}",
        };
        for (int i = 0; i < 4; i++) LOOKS[i] = Cosmetics.parseLook(JsonParser.parseString(json[i]));
        if (ManagementFactory.getThreadMXBean() instanceof com.sun.management.ThreadMXBean t) threads = t;
        // a callback every frame, to find the slowest one
        HudElementRegistry.addLast(Identifier.fromNamespaceAndPath("voidscar_cosmetics", "bench"), (g, delta) -> {
            long now = System.nanoTime();
            if (lastFrame != 0) worstFrame = Math.max(worstFrame, now - lastFrame);
            lastFrame = now;
        });
    }

    /** A look for this player, when the benchmark hands them out. */
    static Cosmetics.Look lookFor(UUID id) {
        if (!ON || !looks || id == null || id.equals(Cosmetics.mine())) return null;
        return LOOKS[Math.floorMod(id.hashCode(), LOOKS.length)];
    }

    static void tick(Minecraft mc, int tick) {
        if (!ON) return;
        if (tick % 20 == 0 && file.isFile() && file.lastModified() != fileStamp) {
            fileStamp = file.lastModified();
            try {
                JsonObject o = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
                looks = o.has("looks") && o.get("looks").getAsBoolean();
                emotes = o.has("emotes") && o.get("emotes").getAsBoolean();
            } catch (Exception ignored) { /* half-written: next second */ }
        }
        // every few seconds, a few players start an emote
        if (emotes && mc.level != null && tick % 30 == 0) {
            String[] ids = Anim.EMOTES.keySet().toArray(new String[0]);
            int k = 0;
            for (Player p : mc.level.players()) {
                if (p == mc.player || ((p.getId() + tick / 30) % 4) != 0) continue;
                Anim.play(p.getUUID(), ids[Math.floorMod(p.getId() + tick, ids.length)]);
                if (++k > 6) break;
            }
        }
        long now = System.currentTimeMillis();
        if (now - lastLog >= 1000) {
            long alloc = threads != null ? threads.getThreadAllocatedBytes(Thread.currentThread().getId()) : 0;
            if (lastAlloc >= 0 && lastLog > 0) {
                double mbs = (alloc - lastAlloc) / 1048576.0 / ((now - lastLog) / 1000.0);
                int players = mc.level == null ? 0 : mc.level.players().size();
                VoidscarCosmetics.LOG.info(String.format("[Voidscar] bench fps=%d alloc=%.1f frame_max=%.1f players=%d looks=%s", mc.getFps(), mbs, worstFrame / 1e6, players, looks));
            }
            lastAlloc = alloc;
            lastLog = now;
            worstFrame = 0;
        }
    }
}
