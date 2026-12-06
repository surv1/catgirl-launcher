package net.voidscar.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.joml.Quaternionf;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * Ears and tails: tinted fur (textures/entity/fur.png) on stacked voxel shells, with cut-out tufts.
 * The numbers for each style come from the schema in this jar (shared/cosmetics-schema.ts), and
 * the launcher's studio (furEars, furTail, TailChain in studio.js) draws the same shapes from the
 * same numbers. Drawing runs on the render thread and makes no objects.
 */
final class Fur {
    private Fur() {}

    /** Ear style: see EarFur in the schema. layers[i] = {w, h, d}; tuftKind 0 = fur, 1 = inner, 2 = dark. */
    record Ear(float x, float y, float z, float tiltRad, float[][] layers, float total, float innerW, float innerH, float innerY,
               float tuftLen, float tuftW, int tuftKind, float cheek) {}
    /** Tail style: see TailFur in the schema. */
    record Tail(int count, float spread, float scale, float lift, float curl, float fluff, int tip, float[] lengths, float[] widths) {}

    static final int SEGS = 7;
    static String[] EAR_STYLES = new String[0], TAIL_STYLES = new String[0];
    static Ear[] EARS = new Ear[0];
    static Tail[] TAILS = new Tail[0];

    static void load() {
        try (InputStream in = Fur.class.getResourceAsStream("/assets/voidscar_cosmetics/schema.json")) {
            JsonObject s = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
            for (JsonElement el : s.getAsJsonArray("items")) {
                JsonObject it = el.getAsJsonObject();
                String id = it.get("id").getAsString();
                if (!id.equals("ears") && !id.equals("tail")) continue;
                JsonArray styles = it.getAsJsonArray("styles");
                String[] names = new String[styles.size()];
                Ear[] ears = new Ear[styles.size()];
                Tail[] tails = new Tail[styles.size()];
                for (int i = 0; i < styles.size(); i++) {
                    JsonObject st = styles.get(i).getAsJsonObject();
                    names[i] = st.get("id").getAsString();
                    JsonObject f = st.getAsJsonObject("fur");
                    if (id.equals("ears")) ears[i] = ear(f); else tails[i] = tail(f);
                }
                if (id.equals("ears")) { EAR_STYLES = names; EARS = ears; }
                else { TAIL_STYLES = names; TAILS = tails; }
            }
        } catch (Exception e) {
            VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't read the ears and tails: {}", e.toString());
        }
    }

    private static float[] floats(JsonArray a) {
        float[] r = new float[a.size()];
        for (int i = 0; i < r.length; i++) r[i] = a.get(i).getAsFloat();
        return r;
    }

    private static Ear ear(JsonObject f) {
        JsonArray ls = f.getAsJsonArray("layers");
        float[][] layers = new float[ls.size()][];
        float total = 0;
        for (int i = 0; i < layers.length; i++) { layers[i] = floats(ls.get(i).getAsJsonArray()); total += layers[i][1]; }
        float[] in = floats(f.getAsJsonArray("inner"));
        JsonArray tu = f.getAsJsonArray("tuft");
        String kind = tu.get(2).getAsString();
        return new Ear(f.get("x").getAsFloat(), f.get("y").getAsFloat(), f.get("z").getAsFloat(), (float) Math.toRadians(f.get("tilt").getAsFloat()),
            layers, total, in[0], in[1], in[2], tu.get(0).getAsFloat(), tu.get(1).getAsFloat(), kind.equals("inner") ? 1 : kind.equals("dark") ? 2 : 0,
            f.get("cheek").getAsFloat());
    }

    private static Tail tail(JsonObject f) {
        return new Tail(f.get("count").getAsInt(), f.get("spread").getAsFloat(), f.get("scale").getAsFloat(), f.get("lift").getAsFloat(),
            f.get("curl").getAsFloat(), f.get("fluff").getAsFloat(), f.get("tip").getAsInt(), floats(f.getAsJsonArray("lengths")), floats(f.getAsJsonArray("widths")));
    }

    // ------------------------------------------------------------------ drawing (render thread only)

    private static final Quaternionf Q = new Quaternionf();
    private static final float[] A = new float[3], B = new float[3], C = new float[3], D = new float[3];
    private static float[] at(float[] v, float x, float y, float z) { v[0] = x; v[1] = y; v[2] = z; return v; }
    private static final float DEG = (float) Math.PI / 180F;

    /** a towards b by t (0..1), per channel, opaque. Same as the studio's mixc. */
    static int mix(int a, int b, float t) {
        t = Math.max(0F, Math.min(1F, t));
        int r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
        int g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
        int bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
        return 0xFF000000 | (r << 16) | (g << 8) | bl;
    }

    /** Where on the fur a face starts and how wide it is: about 2 texels a pixel, each face from its own place. */
    private static float u0(int k, float w) { return Math.min(0.5F - span(w), (k * 7 % 23) / 64F); }
    private static float span(float w) { return Math.min(0.5F, Math.max(0.03F, w * 2F / 64F)); }

    /** A fur box: axis Y (root at y1, tip at y0) or Z (root at z0, tip at z1); v0..v1 down the fur. Same as studio furBox. */
    static void box(CosmeticsLayer.Mesh m, int c, float x0, float y0, float z0, float x1, float y1, float z1, boolean axisY, float v0, float v1) {
        float cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
        float wx = x1 - x0, wy = y1 - y0, wz = z1 - z0, a, b;
        if (axisY) {
            a = u0(0, wx); b = a + span(wx); m.texQuad(c, at(A, x0, y1, z0), at(B, x1, y1, z0), at(C, x1, y0, z0), at(D, x0, y0, z0), a, v0, b, v1, cx, cy, cz);
            a = u0(1, wx); b = a + span(wx); m.texQuad(c, at(A, x1, y1, z1), at(B, x0, y1, z1), at(C, x0, y0, z1), at(D, x1, y0, z1), a, v0, b, v1, cx, cy, cz);
            a = u0(2, wz); b = a + span(wz); m.texQuad(c, at(A, x0, y1, z1), at(B, x0, y1, z0), at(C, x0, y0, z0), at(D, x0, y0, z1), a, v0, b, v1, cx, cy, cz);
            a = u0(3, wz); b = a + span(wz); m.texQuad(c, at(A, x1, y1, z0), at(B, x1, y1, z1), at(C, x1, y0, z1), at(D, x1, y0, z0), a, v0, b, v1, cx, cy, cz);
            a = u0(4, wx); b = a + span(wx); m.texQuad(c, at(A, x0, y0, z0), at(B, x1, y0, z0), at(C, x1, y0, z1), at(D, x0, y0, z1), a, v1, b, v1, cx, cy, cz);
            m.texQuad(c, at(A, x0, y1, z1), at(B, x1, y1, z1), at(C, x1, y1, z0), at(D, x0, y1, z0), a, v0, b, v0, cx, cy, cz);
        } else {
            a = u0(0, wx); b = a + span(wx); m.texQuad(c, at(A, x0, y0, z0), at(B, x1, y0, z0), at(C, x1, y0, z1), at(D, x0, y0, z1), a, v0, b, v1, cx, cy, cz);
            a = u0(1, wx); b = a + span(wx); m.texQuad(c, at(A, x1, y1, z0), at(B, x0, y1, z0), at(C, x0, y1, z1), at(D, x1, y1, z1), a, v0, b, v1, cx, cy, cz);
            a = u0(2, wy); b = a + span(wy); m.texQuad(c, at(A, x0, y1, z0), at(B, x0, y0, z0), at(C, x0, y0, z1), at(D, x0, y1, z1), a, v0, b, v1, cx, cy, cz);
            a = u0(3, wy); b = a + span(wy); m.texQuad(c, at(A, x1, y0, z0), at(B, x1, y1, z0), at(C, x1, y1, z1), at(D, x1, y0, z1), a, v0, b, v1, cx, cy, cz);
            a = u0(4, wx); b = a + span(wx); m.texQuad(c, at(A, x0, y0, z1), at(B, x1, y0, z1), at(C, x1, y1, z1), at(D, x0, y1, z1), a, v1, b, v1, cx, cy, cz);
            m.texQuad(c, at(A, x0, y1, z0), at(B, x1, y1, z0), at(C, x1, y0, z0), at(D, x0, y0, z0), a, v0, b, v0, cx, cy, cz);
        }
    }

    /** Two crossed cut-out tuft planes along local -y (axisY) or +z, len long and w wide. Same as studio tuft. */
    static void tuft(CosmeticsLayer.Mesh m, int c, boolean axisY, float len, float w) {
        float h = w / 2;
        if (axisY) {
            m.texQuad(c, at(A, -h, 0, 0), at(B, h, 0, 0), at(C, h, -len, 0), at(D, -h, -len, 0), 0.5F, 0F, 1F, 1F, 0, 0, -1);
            m.texQuad(c, at(A, 0, 0, -h), at(B, 0, 0, h), at(C, 0, -len, h), at(D, 0, -len, -h), 0.5F, 0F, 1F, 1F, -1, 0, 0);
        } else {
            m.texQuad(c, at(A, -h, 0, 0), at(B, h, 0, 0), at(C, h, 0, len), at(D, -h, 0, len), 0.5F, 0F, 1F, 1F, 0, 1, 0);
            m.texQuad(c, at(A, 0, -h, 0), at(B, 0, h, 0), at(C, 0, h, len), at(D, 0, -h, len), 0.5F, 0F, 1F, 1F, -1, 0, 0);
        }
    }

    /**
     * Both ears on the head: a flick every 3.7 s (left) or 5.3 s (right), leaning back with speed
     * (sprinting lays them flat), drooping when sneaking. Same as studio furEars.
     */
    static void ears(CosmeticsLayer.Mesh m, Ear f, int fur, int inner, float t, float speed, boolean crouch, int seed) {
        int dark = CosmeticsLayer.shade(fur, 0.35F);
        int tuftCol = f.tuftKind() == 2 ? dark : f.tuftKind() == 1 ? inner : CosmeticsLayer.shade(fur, 1.12F);
        int innerCol = CosmeticsLayer.shade(inner, 0.9F), cheekCol = CosmeticsLayer.shade(mix(fur, inner, 0.5F), 1.05F);
        float[][] layers = f.layers();
        float d0 = layers[0][2];
        for (int s = -1; s <= 1; s += 2) {
            float P = s < 0 ? 3.7F : 5.3F;
            float x = (t / 20F + Math.floorMod(seed, 97) * 0.37F) % P;
            if (x < 0) x += P;
            float flick = 0.35F * (float) Math.exp(-x * 12F) * (float) Math.sin(x * 38F);
            float back = 0.42F * Math.min(1F, speed), droop = crouch ? 0.35F : 0F;
            m.save(1);
            m.p.translate(s * f.x(), f.y(), f.z());
            m.p.rotate(Q.rotationZ(s * (f.tiltRad() + droop + flick * 0.3F)));
            m.p.rotate(Q.rotationX(-(back + flick)));
            float y = 0;
            for (int i = 0; i < layers.length; i++) {
                float w = layers[i][0], h = layers[i][1], d = layers[i][2];
                box(m, fur, -w / 2, y - h, -d / 2, w / 2, y, d / 2, true, (float) i / layers.length, (float) (i + 1) / layers.length);
                y -= h;
            }
            // the inner ear, set into the front of the shell
            box(m, innerCol, -f.innerW() / 2, -f.innerY() - f.innerH(), -d0 / 2 - 0.06F, f.innerW() / 2, -f.innerY(), -d0 / 2 + 0.3F, true, 0.1F, 0.8F);
            // the tuft at the tip
            m.p.translate(0F, -f.total() + 0.2F, 0F);
            tuft(m, tuftCol, true, f.tuftLen(), f.tuftW());
            m.load(1);
            if (f.cheek() > 0) {
                m.save(1);
                m.p.translate(s * 4.4F, -1.4F, -1.0F);
                m.p.rotate(Q.rotationZ(s * 2.0F));
                m.p.rotate(Q.rotationY(s * 0.35F));
                tuft(m, cheekCol, true, f.cheek(), f.cheek() * 0.9F);
                m.load(1);
            }
        }
    }

    /** The tail (or a fan of them) from the lower back, bent joint by joint by the spring chain. Same as studio furTail. */
    static void tail(CosmeticsLayer.Mesh m, Tail f, int fur, int tip, float[] pitch, float[] yaw, boolean far) {
        float sc = f.scale();
        float[] L = f.lengths(), W = f.widths();
        int step = far && f.count() > 2 ? 2 : 1; // a far nine-tail: five tails are plenty
        for (int n = 0; n < f.count(); n += step) {
            float fan = f.count() > 1 ? ((float) n / (f.count() - 1) - 0.5F) * f.spread() : 0F;
            m.save(1);
            m.p.translate(0F, 10.6F, 2.0F);
            m.p.rotate(Q.rotationZ(fan * DEG));
            m.p.rotate(Q.rotationX(f.lift() * DEG));
            for (int i = 0; i < SEGS; i++) {
                float len = L[i] * sc, w = W[i] * sc, h = w / 2;
                int col = mix(fur, tip, (float) (i - f.tip() + 1) / (SEGS - f.tip()));
                m.p.rotate(Q.rotationX((i > 0 ? f.curl() * DEG : 0F) + pitch[i] * (n % 2 == 1 ? 0.92F : 1F)));
                m.p.rotate(Q.rotationY(yaw[i] * (1F + 0.08F * (n % 3))));
                box(m, col, -h, -h, 0F, h, h, len, false, (float) i / SEGS, (float) (i + 1) / SEGS);
                if (f.fluff() > 0 && !far) tuft(m, col, false, len * 1.15F, w * f.fluff());
                m.p.translate(0F, 0F, len * 0.94F);
            }
            tuft(m, tip, false, 2.4F * sc, W[SEGS - 1] * sc * Math.max(1.3F, f.fluff() * 1.2F));
            m.load(1);
        }
    }
}
