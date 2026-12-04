package net.voidscar.cosmetics;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Custom cape pictures. Each is a PNG "film strip": frames of 60×96 stacked top to bottom.
 * Your own comes from a file the launcher saved; other players' are downloaded once from the
 * cosmetics service and kept in .minecraft/voidscar-capes so they load instantly next time.
 */
public final class CapeTextures {
    public static final int FRAME_W = 60, FRAME_H = 96;

    private enum State { LOADING, READY, FAILED }
    private record Entry(State state, Identifier id, long failedAt) {}

    private static final Map<String, Entry> ENTRIES = new ConcurrentHashMap<>();
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NORMAL).build();
    private static final long RETRY_MS = 2 * 60 * 1000;

    // One background thread loads pictures one after another (joining a busy server used to start a
    // thread per cape at once), and the game thread uploads at most one finished picture a tick, so a
    // crowd of capes never lands in a single frame.
    private static final java.util.regex.Pattern SHA = java.util.regex.Pattern.compile("[0-9a-f]{64}");
    private static final java.util.concurrent.ExecutorService LOADER = java.util.concurrent.Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "voidscar-capes");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY);
        return t;
    });
    private static final java.util.Queue<Runnable> UPLOADS = new java.util.concurrent.ConcurrentLinkedQueue<>();

    private CapeTextures() {}

    /** Every client tick: upload one finished picture. */
    public static void tick() {
        Runnable r = UPLOADS.poll();
        if (r != null) r.run();
    }

    /** The texture for this picture, or null while it's still loading (or if it can't be loaded). */
    public static Identifier get(String sha, String localFile, String api) {
        if (sha == null || !SHA.matcher(sha).matches()) return null;
        Entry e = ENTRIES.get(sha);
        if (e != null) {
            if (e.state == State.READY) return e.id;
            if (e.state == State.LOADING || System.currentTimeMillis() - e.failedAt < RETRY_MS) return null;
        }
        ENTRIES.put(sha, new Entry(State.LOADING, null, 0));
        LOADER.execute(() -> load(sha, localFile, api));
        return null;
    }

    private static void load(String sha, String localFile, String api) {
        try {
            byte[] bytes = null;
            Path cache = Minecraft.getInstance().gameDirectory.toPath().resolve("voidscar-capes").resolve(sha + ".png");
            if (localFile != null && !localFile.isEmpty() && Files.isRegularFile(Path.of(localFile))) bytes = Files.readAllBytes(Path.of(localFile));
            else if (Files.isRegularFile(cache)) bytes = Files.readAllBytes(cache);
            else if (api != null && !api.isEmpty()) {
                HttpRequest req = HttpRequest.newBuilder(URI.create(api + "/v1/cape/" + sha + ".png"))
                    .timeout(Duration.ofSeconds(20)).header("User-Agent", "VoidscarCosmetics").GET().build();
                HttpResponse<byte[]> res = HTTP.send(req, HttpResponse.BodyHandlers.ofByteArray());
                if (res.statusCode() == 200 && res.body().length <= 2 * 1024 * 1024) {
                    bytes = res.body();
                    try { Files.createDirectories(cache.getParent()); Files.write(cache, bytes); } catch (Exception ignored) {}
                }
            }
            if (bytes == null) throw new IllegalStateException("no picture");
            NativeImage img = NativeImage.read(bytes);
            if (img.getWidth() != FRAME_W || img.getHeight() < FRAME_H || img.getHeight() % FRAME_H != 0) { img.close(); throw new IllegalStateException("wrong size"); }
            Identifier id = Identifier.fromNamespaceAndPath("voidscar_cosmetics", "capes/" + sha.substring(0, 32));
            UPLOADS.add(() -> {
                try {
                    Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(() -> "Voidscar cape " + sha.substring(0, 8), img));
                    ENTRIES.put(sha, new Entry(State.READY, id, 0));
                } catch (Exception ex) {
                    img.close();
                    ENTRIES.put(sha, new Entry(State.FAILED, null, System.currentTimeMillis()));
                }
            });
        } catch (Exception ex) {
            ENTRIES.put(sha, new Entry(State.FAILED, null, System.currentTimeMillis()));
        }
    }
}
