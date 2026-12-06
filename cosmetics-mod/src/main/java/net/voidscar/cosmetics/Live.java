package net.voidscar.cosmetics;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletionStage;

/**
 * The live connection to the Voidscar cosmetics service: when you play an emote, or change what you
 * wear, everyone on the same server who uses Voidscar sees it straight away, and you see theirs.
 *
 * One room per server (a hash of the server's address). When you join, the mod says hello with your
 * name, Minecraft version and the server's address, which Voidscar moderators can see in the admin
 * console. Nothing is sent in single player. Your pass comes from the launcher (it proved the
 * account is yours), so nobody can send emotes as you.
 *
 * Nothing here runs JSON or hashing on the game's threads: messages are read on the socket's own
 * thread, and only finished results (an emote to play) are handed to the game.
 */
final class Live {
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private static volatile WebSocket socket = null;
    private static volatile String room = null;      // the room we're in (or connecting to)
    private static volatile boolean connecting = false;
    private static long nextTry = 0, backoff = 2000, lastPing = 0;
    // the room for the server you're on, worked out once per address (not every tick)
    private static String hashedIp = null, hashedRoom = null;
    // a moderator kicked you from this room (don't rejoin until you change server) or banned this pass
    private static volatile String kickedFrom = null, bannedToken = null;
    public static final int KICKED = 4001, BANNED = 4003;

    private Live() {}

    /** Every client tick: join the right room, leave when you leave the server, keep the line alive. */
    static void tick(Minecraft mc) {
        String want = wantedRoom(mc);
        if (want == null || Cosmetics.liveUrl().isEmpty() || Cosmetics.liveToken().isEmpty()) { close(); return; }
        long now = System.currentTimeMillis();
        if (!want.equals(room)) { close(); room = want; nextTry = 0; backoff = 2000; }
        if (want.equals(kickedFrom) || Cosmetics.liveToken().equals(bannedToken)) return;
        if (Moderation.banned()) { close(); return; } // no Voidscar connections while banned
        if (kickedFrom != null && !want.equals(kickedFrom)) kickedFrom = null;
        if (socket == null && !connecting && now >= nextTry) connect(want, mc);
        if (socket != null && now - lastPing > 25_000) { lastPing = now; send("{\"t\":\"ping\"}"); }
    }

    private static String wantedRoom(Minecraft mc) {
        if (mc.level == null || mc.player == null) return null;
        ServerData server = mc.getCurrentServer();
        if (server == null || server.ip == null || server.ip.isBlank()) return null; // single player
        if (server.ip.equals(hashedIp)) return hashedRoom;
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(("voidscar:" + server.ip.trim().toLowerCase()).getBytes(StandardCharsets.UTF_8));
            hashedRoom = HexFormat.of().formatHex(h).substring(0, 16);
            hashedIp = server.ip;
            return hashedRoom;
        } catch (Exception e) {
            return null;
        }
    }

    private static void connect(String r, Minecraft mc) {
        connecting = true;
        // who you are and where, for the admin console (strings only; turned into JSON off this thread)
        String name = mc.getUser() == null ? "" : mc.getUser().getName();
        String server = mc.getCurrentServer() == null ? "" : mc.getCurrentServer().ip.trim();
        String url = Cosmetics.liveUrl() + "?room=" + r + "&token=" + URLEncoder.encode(Cosmetics.liveToken(), StandardCharsets.UTF_8);
        HTTP.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(10)).header("User-Agent", "VoidscarCosmetics")
            .buildAsync(URI.create(url), new Listener(r))
            .whenComplete((ws, err) -> {
                connecting = false;
                if (err != null) { retryLater(); return; }
                if (!r.equals(room)) { ws.sendClose(WebSocket.NORMAL_CLOSURE, "moved"); return; }
                socket = ws;
                backoff = 2000;
                send(hello(name, server));
                sendLook();
            });
    }

    private static void retryLater() {
        nextTry = System.currentTimeMillis() + backoff;
        backoff = Math.min(120_000, backoff * 2);
    }

    static void close() {
        WebSocket ws = socket;
        socket = null;
        room = null;
        if (ws != null) { try { ws.sendClose(WebSocket.NORMAL_CLOSURE, "bye"); } catch (Exception ignored) { /* already gone */ } }
    }

    private static void send(String text) {
        WebSocket ws = socket;
        if (ws == null) return;
        try { ws.sendText(text, true); } catch (Exception e) { socket = null; retryLater(); }
    }

    private static String hello(String name, String server) {
        JsonObject m = new JsonObject();
        m.addProperty("t", "hello");
        m.addProperty("name", name);
        m.addProperty("server", server);
        m.addProperty("mc", version("minecraft"));
        m.addProperty("mod", version("voidscar-cosmetics"));
        return m.toString();
    }

    private static String version(String modId) {
        return net.fabricmc.loader.api.FabricLoader.getInstance().getModContainer(modId)
            .map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("");
    }

    /** Sends your look (the message was built on the background thread when it changed). */
    static void sendLook() {
        String m = Cosmetics.lookMessage();
        if (m != null && socket != null) send(m);
    }

    static void sendEmote(String id) {
        if (Anim.emote(id) != null) send("{\"t\":\"emote\",\"id\":\"" + id + "\"}"); // ids are [a-z-]
    }

    static void sendStop() { send("{\"t\":\"stop\"}"); }

    /** Messages from the service, read on the socket's thread; only emotes are handed to the game. */
    private static void handle(String text) {
        JsonObject m;
        try { m = JsonParser.parseString(text).getAsJsonObject(); } catch (Exception e) { return; }
        String t = Cosmetics.str(m, "t");
        UUID u = Cosmetics.parseUuid(Cosmetics.str(m, "u"));
        // every message says whose name that is, so players on a cracked server can be matched up
        if (u != null) Cosmetics.learn(Cosmetics.str(m, "n"), u);
        switch (t) {
            case "peers" -> { // the look cache is thread-safe
                JsonObject names = Cosmetics.obj(m, "names");
                if (names != null) for (Map.Entry<String, JsonElement> e : names.entrySet())
                    if (e.getValue().isJsonPrimitive()) Cosmetics.learn(e.getValue().getAsString(), Cosmetics.parseUuid(e.getKey()));
                JsonObject looks = Cosmetics.obj(m, "looks");
                if (looks != null) for (Map.Entry<String, JsonElement> e : looks.entrySet()) Cosmetics.fromLive(Cosmetics.parseUuid(e.getKey()), e.getValue());
            }
            case "look" -> Cosmetics.fromLive(u, m.get("look"));
            case "reset" -> Cosmetics.fromLive(u, new JsonObject()); // a moderator cleared their cosmetics
            case "moderation" -> { // staff kicked or banned you: disconnect from the server and say why
                long until = m.has("until") && m.get("until").isJsonPrimitive() ? m.get("until").getAsLong() : 0;
                Moderation.received("ban".equals(Cosmetics.str(m, "action")), Cosmetics.str(m, "reason"), until);
            }
            case "emote" -> { String id = Cosmetics.str(m, "id"); if (u != null) Minecraft.getInstance().execute(() -> Anim.play(u, id)); }
            case "stop" -> { if (u != null) Minecraft.getInstance().execute(() -> Anim.stop(u)); }
            default -> { /* pong, leave */ }
        }
    }

    private static final class Listener implements WebSocket.Listener {
        private final String room;
        private final StringBuilder buf = new StringBuilder();
        Listener(String room) { this.room = room; }

        @Override
        public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
            buf.append(data);
            if (last) {
                String text = buf.toString();
                buf.setLength(0);
                if (text.length() < 65536) handle(text);
            }
            ws.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket ws, int code, String reason) {
            // the moderation message usually came first; if not, the close code still does the job
            if (code == KICKED) { kickedFrom = room; Moderation.received(false, reason, 0); }
            if (code == BANNED) { bannedToken = Cosmetics.liveToken(); Moderation.received(true, reason, 0); }
            if (socket == ws) { socket = null; if (room.equals(Live.room)) retryLater(); }
            return null;
        }

        @Override
        public void onError(WebSocket ws, Throwable error) {
            if (socket == ws || socket == null) { socket = null; retryLater(); }
        }
    }
}
