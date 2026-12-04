package net.voidscar.client;

import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Voidscar used to be called Catgirl. On the first start after the rename, your saved settings
 * (HUD layout, configs, waypoints, cosmetics, cape cache, key choices) move over to their Voidscar names, so
 * nothing is lost. A file is only moved when its Voidscar version doesn't exist yet, and a copy
 * is made rather than a move if anything goes wrong mid-way, so it's safe to run every start.
 */
final class Migrate {
    /** The old name, used only to find files from before the rename. */
    private static final String OLD = "catgirl";

    private Migrate() {}

    static void run() {
        FabricLoader fl = FabricLoader.getInstance();
        moveAll(fl.getConfigDir(), OLD + "-", "voidscar-");
        moveOne(fl.getGameDir().resolve(OLD + "-capes"), fl.getGameDir().resolve("voidscar-capes"));
        moveOne(fl.getGameDir().resolve("." + OLD), fl.getGameDir().resolve(".voidscar"));
        keepKeys(fl.getGameDir().resolve("options.txt"));
    }

    /** Your key choices for the menu, zoom, freelook... (options.txt) keep working under the new names. */
    private static void keepKeys(Path options) {
        try {
            if (!Files.isRegularFile(options)) return;
            String text = Files.readString(options, java.nio.charset.StandardCharsets.UTF_8);
            String oldKey = "key_key." + OLD + ".";
            if (!text.contains(oldKey) || text.contains("key_key.voidscar.")) return;
            Files.writeString(options, text.replace(oldKey, "key_key.voidscar."), java.nio.charset.StandardCharsets.UTF_8);
        } catch (IOException e) {
            System.err.println("[Voidscar] Couldn't carry over your keys: " + e.getMessage());
        }
    }

    private static void moveAll(Path dir, String from, String to) {
        if (!Files.isDirectory(dir)) return;
        try (DirectoryStream<Path> ds = Files.newDirectoryStream(dir, from + "*")) {
            for (Path p : ds) moveOne(p, dir.resolve(to + p.getFileName().toString().substring(from.length())));
        } catch (IOException e) {
            System.err.println("[Voidscar] Couldn't look for old settings: " + e.getMessage());
        }
    }

    private static void moveOne(Path from, Path to) {
        if (!Files.exists(from)) return;
        if (Files.exists(to)) return; // already moved (or made fresh): keep the Voidscar one
        try {
            Files.move(from, to);
        } catch (IOException e) {
            try {
                if (Files.isRegularFile(from)) Files.copy(from, to);
            } catch (IOException e2) {
                System.err.println("[Voidscar] Couldn't move " + from.getFileName() + ": " + e2.getMessage());
            }
        }
    }
}
