package net.voidscar.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * Voxel accessories (shared/accessories/*.json in the repo): the cubes of each style of the
 * "headwear" and "back" items, read once from the schema in this jar. CosmeticsLayer.accessory()
 * draws them, the launcher's studio draws the same lists.
 */
final class Accessories {
    private Accessories() {}

    /** One cube: from/to in model pixels; colour 0 = primary, 1 = second, 2 = fixed (rgb). */
    record Cube(float x0, float y0, float z0, float x1, float y1, float z1, int colorKind, int rgb, float shade, boolean glow,
                int rotAxis, float rotRad, float ox, float oy, float oz) {}
    record Mesh(Cube[] cubes, int swayAxis, float swayRad, float swaySpeed, float sx, float sy, float sz) {}

    static String[] HEADWEAR_STYLES = new String[0], BACK_STYLES = new String[0];
    static Mesh[] HEADWEAR = new Mesh[0], BACK = new Mesh[0];

    static void load() {
        try (InputStream in = Accessories.class.getResourceAsStream("/assets/voidscar_cosmetics/schema.json")) {
            JsonObject s = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
            for (JsonElement el : s.getAsJsonArray("items")) {
                JsonObject it = el.getAsJsonObject();
                String id = it.get("id").getAsString();
                if (!id.equals("headwear") && !id.equals("back")) continue;
                JsonArray styles = it.getAsJsonArray("styles");
                String[] names = new String[styles.size()];
                Mesh[] meshes = new Mesh[styles.size()];
                for (int i = 0; i < styles.size(); i++) {
                    JsonObject st = styles.get(i).getAsJsonObject();
                    names[i] = st.get("id").getAsString();
                    meshes[i] = mesh(st.getAsJsonObject("mesh"));
                }
                if (id.equals("headwear")) { HEADWEAR_STYLES = names; HEADWEAR = meshes; }
                else { BACK_STYLES = names; BACK = meshes; }
            }
        } catch (Exception e) {
            VoidscarCosmetics.LOG.warn("[Voidscar] Couldn't read the accessories: {}", e.toString());
        }
    }

    private static int axis(String a) { return "x".equals(a) ? 0 : "y".equals(a) ? 1 : 2; }
    private static float f(JsonArray a, int i) { return a.get(i).getAsFloat(); }

    private static Mesh mesh(JsonObject m) {
        if (m == null) return new Mesh(new Cube[0], 0, 0, 0, 0, 0, 0);
        JsonArray cs = m.getAsJsonArray("cubes");
        Cube[] cubes = new Cube[cs.size()];
        for (int i = 0; i < cs.size(); i++) {
            JsonObject c = cs.get(i).getAsJsonObject();
            JsonArray a = c.getAsJsonArray("from"), b = c.getAsJsonArray("to");
            String col = c.get("color").getAsString();
            int kind = col.equals("primary") ? 0 : col.equals("second") ? 1 : 2;
            int rgb = kind == 2 ? 0xFF000000 | Integer.parseInt(col.substring(1), 16) : 0;
            float shade = c.has("shade") ? c.get("shade").getAsFloat() : 1F;
            boolean glow = c.has("glow") && c.get("glow").getAsBoolean();
            int ax = -1; float rad = 0, ox = 0, oy = 0, oz = 0;
            if (c.has("rotate")) {
                JsonObject r = c.getAsJsonObject("rotate"); JsonArray o = r.getAsJsonArray("origin");
                ax = axis(r.get("axis").getAsString()); rad = (float) Math.toRadians(r.get("angle").getAsFloat());
                ox = f(o, 0); oy = f(o, 1); oz = f(o, 2);
            }
            cubes[i] = new Cube(f(a, 0), f(a, 1), f(a, 2), f(b, 0), f(b, 1), f(b, 2), kind, rgb, shade, glow, ax, rad, ox, oy, oz);
        }
        if (!m.has("sway")) return new Mesh(cubes, -1, 0, 0, 0, 0, 0);
        JsonObject w = m.getAsJsonObject("sway"); JsonArray o = w.getAsJsonArray("origin");
        return new Mesh(cubes, axis(w.get("axis").getAsString()), (float) Math.toRadians(w.get("degrees").getAsFloat()), w.get("speed").getAsFloat(), f(o, 0), f(o, 1), f(o, 2));
    }
}
