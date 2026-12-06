package net.voidscar.cosmetics;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * A skin you just put on in Voidscar Launcher shows on you at once, without rejoining: Minecraft only
 * reloads skins when a player joins. Your own comes from the file the launcher saved; other Voidscar
 * players' arrive over the live link as a link to Mojang's skin server (the only address accepted)
 * and are downloaded once. Overrides only the skin picture and arm shape; capes and elytras stay.
 *
 * getSkin() is called every frame for every player, so the lookup is one map read with no new
 * objects (the combined PlayerSkin is made once and kept while the game's own skin stays the same).
 */
public final class Skins {
    private Skins() {}

    private static final class Override {
        final ClientAsset.ResourceTexture body; final PlayerModelType model; final String key;
        PlayerSkin base, made; // the game's skin we last combined with, and the result
        Override(Identifier id, boolean slim, String key) { body = new ClientAsset.ResourceTexture(id, id); model = slim ? PlayerModelType.SLIM : PlayerModelType.WIDE; this.key = key; }
    }

    private static final Map<UUID, Override> BY_PLAYER = new ConcurrentHashMap<>();
    private static final Map<UUID, String> WANTED = new ConcurrentHashMap<>(); // what each player should show (file or URL), to skip repeats
    private static final Pattern MOJANG = Pattern.compile("https://textures\\.minecraft\\.net/texture/[0-9a-f]{16,128}");
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private static int made = 0;

    /** From the mixin on AbstractClientPlayer.getSkin(): the skin to draw instead, or null. */
    public static PlayerSkin forPlayer(UUID id, PlayerSkin game) {
        if (BY_PLAYER.isEmpty() || id == null || game == null) return null;
        Override o = BY_PLAYER.get(id);
        if (o == null) return null;
        if (o.base != game || o.made == null) { o.base = game; o.made = new PlayerSkin(o.body, game.cape(), game.elytra(), o.model, game.secure()); }
        return o.made;
    }

    /** Your own skin, from the launcher's file (background thread). Empty file = none. */
    static void mine(UUID me, String file, boolean slim) {
        if (me == null) return;
        if (file == null || file.isEmpty() || !Files.isRegularFile(Path.of(file))) { clear(me); return; }
        String key = "file:" + file + ":" + slim + ":" + fileStamp(file);
        if (key.equals(WANTED.put(me, key))) return;
        try { install(me, Files.readAllBytes(Path.of(file)), slim, key); }
        catch (Exception e) { VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't read your new skin: {}", e.toString()); }
    }

    /** Someone else's new skin, from the live link: a Mojang skin URL (checked) and the arm shape. */
    static void other(UUID who, String url, boolean slim) {
        if (who == null) return;
        if (url == null || !MOJANG.matcher(url).matches()) return;
        String key = "url:" + url + ":" + slim;
        if (key.equals(WANTED.put(who, key))) return;
        Io.run(() -> {
            try {
                HttpRequest req = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(15)).header("User-Agent", "VoidscarCosmetics").GET().build();
                HttpResponse<byte[]> res = HTTP.send(req, HttpResponse.BodyHandlers.ofByteArray());
                if (res.statusCode() == 200 && res.body().length <= 256 * 1024 && key.equals(WANTED.get(who))) install(who, res.body(), slim, key);
            } catch (Exception ignored) {
                WANTED.remove(who, key); // try again the next time it's sent
            }
        });
    }

    static void clear(UUID who) {
        if (who == null) return;
        WANTED.remove(who);
        BY_PLAYER.remove(who);
    }

    private static long fileStamp(String file) { try { return Files.getLastModifiedTime(Path.of(file)).toMillis(); } catch (Exception e) { return 0; } }

    /** Checks it's a Minecraft skin (64x64 or 64x32), then makes the texture on the game thread. */
    private static void install(UUID who, byte[] png, boolean slim, String key) throws Exception {
        NativeImage img = NativeImage.read(png);
        if (img.getWidth() != 64 || (img.getHeight() != 64 && img.getHeight() != 32)) { img.close(); return; }
        Minecraft.getInstance().execute(() -> {
            if (!key.equals(WANTED.get(who))) { img.close(); return; }
            Identifier id = Identifier.fromNamespaceAndPath("voidscar_cosmetics", "skins/" + who.toString().replace("-", "") + "_" + (made++));
            try {
                Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(() -> "Voidscar skin", img));
                Override old = BY_PLAYER.put(who, new Override(id, slim, key));
                if (old != null) Minecraft.getInstance().getTextureManager().release(old.body.texturePath());
            } catch (Exception e) {
                img.close();
            }
        });
    }
}
