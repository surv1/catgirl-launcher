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
 * One room per server: the room is a hash of the server's address, so the service never learns
 * which server you're on. Nothing is sent in single player. Your pass comes from the launcher
 * (it proved the account is yours), so nobody can send emotes as you.
 */
final class Live {
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private static volatile WebSocket socket = null;
    private static volatile String room = null;      // the room we're in (or connecting to)
    private static volatile boolean connecting = false;
    private static long nextTry = 0, backoff = 2000, lastPing = 0;

    private Live() {}

    /** Every client tick: join the right room, leave when you leave the server, keep the line alive. */
    static void tick(Minecraft mc) {
        String want = wantedRoom(mc);
        if (want == null || Cosmetics.liveUrl().isEmpty() || Cosmetics.liveToken().isEmpty()) { close(); return; }
        long now = System.currentTimeMillis();
        if (!want.equals(room)) { close(); room = want; nextTry = 0; backoff = 2000; }
        if (socket == null && !connecting && now >= nextTry) connect(want);
        if (socket != null && now - lastPing > 25_000) { lastPing = now; send("{\"t\":\"ping\"}"); }
    }

    private static String wantedRoom(Minecraft mc) {
        if (mc.level == null || mc.player == null) return null;
        ServerData server = mc.getCurrentServer();
        if (server == null || server.ip == null || server.ip.isBlank()) return null; // single player
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(("voidscar:" + server.ip.trim().toLowerCase()).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(h).substring(0, 16);
        } catch (Exception e) {
            return null;
        }
    }

    private static void connect(String r) {
        connecting = true;
        String url = Cosmetics.liveUrl() + "?room=" + r + "&token=" + URLEncoder.encode(Cosmetics.liveToken(), StandardCharsets.UTF_8);
        HTTP.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(10)).header("User-Agent", "VoidscarCosmetics")
            .buildAsync(URI.create(url), new Listener(r))
            .whenComplete((ws, err) -> {
                connecting = false;
                if (err != null) { retryLater(); return; }
                if (!r.equals(room)) { ws.sendClose(WebSocket.NORMAL_CLOSURE, "moved"); return; }
                socket = ws;
                backoff = 2000;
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

    static void sendLook() {
        JsonObject items = Cosmetics.myItems();
        if (items == null || socket == null) return;
        JsonObject m = new JsonObject();
        m.addProperty("t", "look");
        m.add("look", items);
        send(m.toString());
    }

    static void sendEmote(String id) {
        JsonObject m = new JsonObject();
        m.addProperty("t", "emote");
        m.addProperty("id", id);
        send(m.toString());
    }

    static void sendStop() { send("{\"t\":\"stop\"}"); }

    /** Messages from the service, handled on the game thread. */
    private static void handle(String text) {
        JsonObject m;
        try { m = JsonParser.parseString(text).getAsJsonObject(); } catch (Exception e) { return; }
        String t = Cosmetics.str(m, "t");
        UUID u = Cosmetics.parseUuid(Cosmetics.str(m, "u"));
        switch (t) {
            case "peers" -> {
                JsonObject looks = Cosmetics.obj(m, "looks");
                if (looks != null) for (Map.Entry<String, JsonElement> e : looks.entrySet()) Cosmetics.fromLive(Cosmetics.parseUuid(e.getKey()), e.getValue());
            }
            case "look" -> Cosmetics.fromLive(u, m.get("look"));
            case "emote" -> Anim.play(u, Cosmetics.str(m, "id"));
            case "stop" -> Anim.stop(u);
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
                if (text.length() < 65536) Minecraft.getInstance().execute(() -> handle(text));
            }
            ws.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket ws, int code, String reason) {
            if (socket == ws) { socket = null; if (room.equals(Live.room)) retryLater(); }
            return null;
        }

        @Override
        public void onError(WebSocket ws, Throwable error) {
            if (socket == ws || socket == null) { socket = null; retryLater(); }
        }
    }
}
