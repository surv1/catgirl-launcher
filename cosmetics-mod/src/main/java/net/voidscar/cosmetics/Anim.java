package net.voidscar.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.HumanoidModel;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.world.entity.player.Player;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Walk styles and emotes, played from the keyframes in shared/cosmetics-schema.ts (schema.json in
 * this jar) — the same data and the same maths as the launcher's 3D studio (studio.js), so what you
 * preview there is what other players see here.
 *
 * A key is [t, rotX, rotY, rotZ, posX, posY, posZ] in degrees and model pixels; between keys the
 * value eases with smoothstep. "root" moves the whole body, turning around a pivot (pixels below
 * the neck: 24 = the feet, 12 = the hips).
 */
public final class Anim {
    record Fx(float at, float every, String kind, String color, int count, float height, float spread) {}
    /** ease: SMOOTH (in and out of every key), LINEAR (steady) or SPLINE (a curve through the keys). */
    record Clip(float length, boolean loop, float pivot, float look, Map<String, float[][]> tracks, List<Fx> fx, float[][][] byBone, int ease) {}
    static final int SMOOTH = 0, LINEAR = 1, SPLINE = 2;
    record Walk(String id, String name, Clip cycle, float drag) {}
    record Emote(String id, String name, Clip clip, float blend, boolean cancelOnMove, int primary, int accent, float bloom, float soundVolume, boolean soundRepeat) {}
    /** An emote someone is playing: when it started, and when it was told to stop (or -1). */
    static final class Playing {
        final Emote emote; final long start; long end = -1; float lastU = -1;
        /** which time round the clip last made its sound (-1: not yet), and that sound */
        int soundRound = -1; net.minecraft.client.resources.sounds.SoundInstance sound;
        Playing(Emote e, long start) { this.emote = e; this.start = start; }
    }

    static final List<Walk> WALKS = new ArrayList<>();
    static final Map<String, Emote> EMOTES = new LinkedHashMap<>();
    static final int SLOTS = 8;
    private static String[] defaultWheel = new String[SLOTS];
    static final Map<UUID, Playing> PLAYING = new ConcurrentHashMap<>();
    private static final String[] BONES = {"head", "body", "rightArm", "leftArm", "rightLeg", "leftLeg"};
    private static final float D2R = (float) (Math.PI / 180);

    private Anim() {}

    // ------------------------------------------------------------------ the schema
    static void load() {
        try (InputStream in = Anim.class.getResourceAsStream("/assets/voidscar_cosmetics/schema.json")) {
            JsonObject s = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
            for (JsonElement el : s.getAsJsonArray("walks")) {
                JsonObject w = el.getAsJsonObject();
                WALKS.add(new Walk(w.get("id").getAsString(), w.get("name").getAsString(), w.get("cycle").isJsonNull() ? null : clip(w.getAsJsonObject("cycle")), w.get("drag").getAsFloat()));
            }
            for (JsonElement el : s.getAsJsonArray("emotes")) {
                JsonObject e = el.getAsJsonObject(), d = e.getAsJsonObject("defaults");
                EMOTES.put(e.get("id").getAsString(), new Emote(e.get("id").getAsString(), e.get("name").getAsString(), clip(e.getAsJsonObject("clip")),
                    e.get("blend").getAsFloat(), e.get("cancelOnMove").getAsBoolean(), hex(d.get("primary").getAsString()), hex(d.get("accent").getAsString()), d.get("bloom").getAsFloat() / 100F,
                    e.has("sound") ? e.getAsJsonObject("sound").get("volume").getAsFloat() : 0F, e.has("sound") && e.getAsJsonObject("sound").get("repeat").getAsBoolean()));
            }
            JsonArray w = s.getAsJsonObject("wheel").getAsJsonArray("defaults");
            for (int i = 0; i < SLOTS && i < w.size(); i++) defaultWheel[i] = w.get(i).isJsonNull() ? null : w.get(i).getAsString();
        } catch (Exception ex) {
            VoidscarCosmetics.LOG.error("[Voidscar] Couldn't read the animation schema", ex);
        }
    }

    private static Clip clip(JsonObject c) {
        Map<String, float[][]> tracks = new HashMap<>();
        for (Map.Entry<String, JsonElement> t : c.getAsJsonObject("tracks").entrySet()) {
            JsonArray keys = t.getValue().getAsJsonArray();
            float[][] k = new float[keys.size()][7];
            for (int i = 0; i < keys.size(); i++) {
                JsonArray key = keys.get(i).getAsJsonArray();
                for (int j = 0; j < 7 && j < key.size(); j++) k[i][j] = key.get(j).getAsFloat();
            }
            tracks.put(t.getKey(), k);
        }
        List<Fx> fx = new ArrayList<>();
        for (JsonElement el : c.getAsJsonArray("fx")) {
            JsonObject f = el.getAsJsonObject();
            fx.add(new Fx(f.has("at") ? f.get("at").getAsFloat() : -1, f.has("every") ? f.get("every").getAsFloat() : 0, f.get("kind").getAsString(),
                f.get("color").getAsString(), f.get("count").getAsInt(), f.get("height").getAsFloat(), f.get("spread").getAsFloat()));
        }
        float[][][] byBone = new float[7][][]; // root, then BONES
        byBone[0] = tracks.get("root");
        for (int i = 0; i < BONES.length; i++) byBone[i + 1] = tracks.get(BONES[i]);
        return new Clip(c.get("length").getAsFloat(), c.get("loop").getAsBoolean(), c.get("pivot").getAsFloat(), c.get("look").getAsFloat(), tracks, fx, byBone,
            !c.has("ease") ? SMOOTH : switch (c.get("ease").getAsString()) { case "linear" -> LINEAR; case "spline" -> SPLINE; default -> SMOOTH; });
    }

    private static int hex(String s) { return 0xFF000000 | Integer.parseInt(s.substring(1), 16); }

    static Emote emote(String id) { return id == null ? null : EMOTES.get(id); }
    static String[] defaultWheel() { return defaultWheel.clone(); }
    static int walkIndex(String id) { for (int i = 0; i < WALKS.size(); i++) if (WALKS.get(i).id.equals(id)) return i; return 0; }
    static Walk walk(int idx) { return idx >= 0 && idx < WALKS.size() ? WALKS.get(idx) : null; }
    /** How much a player's walk style makes their scarf and wings stream behind. */
    static float walkDrag(Cosmetics.Look look) { Walk w = look == null ? null : walk(look.walk().style()); return w == null ? 1F : w.drag; }

    // ------------------------------------------------------------------ sampling (as in studio.js)
    private static float smooth(float u) { return u * u * (3 - 2 * u); }

    /** [rx, ry, rz, px, py, pz] in degrees and pixels at time u (0..1). */
    static float[] sample(float[][] keys, float u) { return sampleInto(keys, u, new float[6]); }

    /** The same, written into out (no allocation: this runs every frame for every player). */
    static float[] sampleInto(float[][] keys, float u, float[] out) { return sampleInto(keys, u, out, SMOOTH, false); }

    /** Samples a track at u into out (6 values). Same maths as the launcher's preview (studio.js). */
    static float[] sampleInto(float[][] keys, float u, float[] out, int ease, boolean loop) {
        int n = keys.length;
        if (u <= keys[0][0] && !(ease == SPLINE && loop)) { System.arraycopy(keys[0], 1, out, 0, 6); return out; }
        for (int i = 1; i < n; i++) {
            float[] b = keys[i];
            if (u <= b[0]) {
                float[] a = keys[i - 1];
                float h = b[0] - a[0], f = h > 0 ? (u - a[0]) / h : 0;
                if (ease == SPLINE) return hermite(keys, i - 1, f, loop, out);
                float k = ease == LINEAR ? f : smooth(f);
                for (int j = 0; j < 6; j++) out[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * k;
                return out;
            }
        }
        System.arraycopy(keys[n - 1], 1, out, 0, 6);
        return out;
    }

    /**
     * A curve through the keys (time-aware Catmull-Rom / cubic Hermite) on the segment from key i to
     * i + 1; looping clips wrap round (the first and last keys are the same pose). No objects made.
     */
    private static float[] hermite(float[][] keys, int i, float f, boolean loop, float[] out) {
        int n = keys.length;
        float[] a = keys[i], b = keys[i + 1];
        float[] p0, p3;
        float t0, t3;
        if (i > 0) { p0 = keys[i - 1]; t0 = p0[0]; }
        else if (loop && n > 2) { p0 = keys[n - 2]; t0 = p0[0] - 1; }
        else { p0 = a; t0 = a[0] - (b[0] - a[0]); }
        if (i + 2 < n) { p3 = keys[i + 2]; t3 = p3[0]; }
        else if (loop && n > 2) { p3 = keys[1]; t3 = p3[0] + 1; }
        else { p3 = b; t3 = b[0] + (b[0] - a[0]); }
        float h = b[0] - a[0], f2 = f * f, f3 = f2 * f;
        float h00 = 2 * f3 - 3 * f2 + 1, h10 = f3 - 2 * f2 + f, h01 = -2 * f3 + 3 * f2, h11 = f3 - f2;
        for (int j = 1; j <= 6; j++) {
            float m0 = (b[j] - p0[j]) / (b[0] - t0) * h, m1 = (p3[j] - a[j]) / (t3 - a[0]) * h;
            out[j - 1] = h00 * a[j] + h10 * m0 + h01 * b[j] + h11 * m1;
        }
        return out;
    }

    // ------------------------------------------------------------------ playing
    static void play(UUID who, String id) {
        Emote e = emote(id);
        if (who == null || e == null) return;
        Playing before = PLAYING.put(who, new Playing(e, System.currentTimeMillis()));
        if (before != null) EmoteSounds.cut(before, true);
        if (who.equals(Cosmetics.mine())) lookAtYourself();
    }

    static void stop(UUID who) {
        Playing p = who == null ? null : PLAYING.get(who);
        if (p != null && p.end < 0) p.end = System.currentTimeMillis();
    }

    /** Where the clip is (0..1) and how strongly it shows (0..1); null when it has finished. */
    // scratch space for apply() (render thread only)
    private static final ModelPart[] PARTS = new ModelPart[6];
    private static final float[][] POSE = new float[6][6];
    private static final float[] ROOT = new float[6], V = new float[6], PR = new float[2];

    private static float[] progress(Playing p, long now) { return progress(p, now, new float[2]); }

    private static float[] progress(Playing p, long now, float[] out) {
        Clip c = p.emote.clip;
        float el = (now - p.start) / 1000F;
        float u = el / c.length;
        if (!c.loop && u >= 1) return null;
        if (c.loop) u %= 1F;
        float k = Math.min(1F, el / p.emote.blend);
        if (p.end >= 0) {
            k = Math.min(k, Math.max(0F, 1F - (now - p.end) / 1000F / p.emote.blend));
            if (k <= 0) return null;
        }
        out[0] = u; out[1] = k;
        return out;
    }

    // You can't see your own emote from inside your head: turn the camera round while it plays.
    private static CameraType cameraBefore = null;
    private static void lookAtYourself() {
        Minecraft mc = Minecraft.getInstance();
        if (cameraBefore == null && mc.options.getCameraType().isFirstPerson()) {
            cameraBefore = mc.options.getCameraType();
            mc.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
        }
    }

    /** Every client tick: end finished emotes, stop them when the player walks off, give off particles. */
    static void tick(Minecraft mc) {
        long t0 = Perf.start();
        try { tickTimed(mc); } finally { Perf.stop(t0, Perf.FX); }
    }

    private static void tickTimed(Minecraft mc) {
        long now = System.currentTimeMillis();
        UUID me = Cosmetics.mine();
        PLAYING.entrySet().removeIf(en -> { boolean done = progress(en.getValue(), now) == null; if (done) EmoteSounds.cut(en.getValue(), false); return done; });
        EmoteSounds.flush();
        if (mc.level == null) { PLAYING.clear(); return; }
        net.minecraft.world.phys.Vec3 cam = mc.gameRenderer.getMainCamera().position();
        // the way you look, for skipping particles behind the camera
        net.minecraft.world.entity.Entity viewer = mc.getCameraEntity();
        net.minecraft.world.phys.Vec3 view = viewer == null ? null : viewer.getViewVector(1F);
        boolean behindToo = !mc.options.getCameraType().isFirstPerson();
        Particles.newTick();
        for (Player pl : mc.level.players()) {
            UUID id = Cosmetics.who(pl); // the real UUID, also on cracked servers
            double dx = pl.getX() - cam.x, dy = pl.getY() + 1 - cam.y, dz = pl.getZ() - cam.z, d2 = dx * dx + dy * dy + dz * dz;
            // particles only within 24 blocks, and only in front of the camera (always within 4 blocks)
            boolean close = d2 <= Particles.RANGE * Particles.RANGE
                && (d2 < 16 || behindToo || view == null || (dx * view.x + dy * view.y + dz * view.z) > 0.25 * Math.sqrt(d2));
            Playing p = PLAYING.get(id);
            Cosmetics.Look look = Cosmetics.forUuid(id);
            if (p != null) {
                boolean moving = pl.walkAnimation.speed() > 0.25F || !pl.onGround() && pl.getDeltaMovement().y > 0.2;
                if (moving && p.end < 0 && (p.emote.cancelOnMove || p.emote.clip.loop)) {
                    p.end = now;
                    if (id.equals(me)) Live.sendStop();
                }
                EmoteSounds.tick(pl, p, now, d2);
                float[] pr = progress(p, now);
                if (pr != null) {
                    float u = pr[0];
                    for (Fx f : p.emote.clip.fx) {
                        boolean crossed = u >= p.lastU ? p.lastU < f.at && u >= f.at : f.at > p.lastU || f.at <= u;
                        if (crossed && pr[1] > 0.5F && close) {
                            Cosmetics.Part c = look == null ? null : look.emotes();
                            Particles.spawn(mc.level, pl, f, c == null ? p.emote.primary : c.color(), c == null ? p.emote.accent : c.second(), c == null ? p.emote.bloom : c.glow());
                        }
                    }
                    p.lastU = u;
                }
            }
            // walk trails
            Walk w = look == null ? null : walk(look.walk().style());
            if (close && w != null && w.cycle != null && pl.onGround() && pl.walkAnimation.speed() > 0.35F && !pl.isCrouching() && !pl.isInvisible()) {
                float stride = pl.walkAnimation.position() * 0.6662F / (float) (Math.PI * 2);
                float before = (pl.walkAnimation.position() - pl.walkAnimation.speed()) * 0.6662F / (float) (Math.PI * 2);
                for (Fx f : w.cycle.fx) {
                    if (f.every > 0 && Math.floor(stride / f.every) != Math.floor(before / f.every))
                        Particles.spawn(mc.level, pl, f, look.walk().color(), look.walk().second(), look.walk().glow());
                }
            }
        }
        if (cameraBefore != null && (me == null || !PLAYING.containsKey(me))) {
            mc.options.setCameraType(cameraBefore);
            cameraBefore = null;
        }
    }

    // ------------------------------------------------------------------ posing the model
    /** Called at the end of HumanoidModel.setupAnim for players (and their armour and cape models). */
    static void apply(HumanoidModel<?> model, AvatarRenderState s) {
        if (s.isInvisible) return;
        long t0 = Perf.start();
        try { applyTimed(model, s); } finally { Perf.stop(t0, Perf.POSE); }
    }

    private static void applyTimed(HumanoidModel<?> model, AvatarRenderState s) {
        UUID id = Cosmetics.uuidOf(s.id);
        if (id == null) return;
        Cosmetics.Look look = Cosmetics.forUuid(id);
        Playing p = PLAYING.get(id);
        float[] pr = p == null ? null : progress(p, System.currentTimeMillis(), PR);
        Walk w = look == null ? null : walk(look.walk().style());
        boolean plain = s.isCrouching || s.isFallFlying || s.isPassenger || s.swimAmount > 0;
        float amount = Math.min(1F, s.walkAnimationSpeed * 1.25F);
        if (pr == null && (w == null || w.cycle == null || plain || amount < 0.01F)) return;

        ModelPart[] parts = PARTS;
        parts[0] = model.head; parts[1] = model.body; parts[2] = model.rightArm; parts[3] = model.leftArm; parts[4] = model.rightLeg; parts[5] = model.leftLeg;
        float[][] pose = POSE;
        for (int i = 0; i < 6; i++) { float[] q = pose[i]; ModelPart pt = parts[i]; q[0] = pt.xRot; q[1] = pt.yRot; q[2] = pt.zRot; q[3] = pt.x; q[4] = pt.y; q[5] = pt.z; }
        float[] root = ROOT, v = V;
        java.util.Arrays.fill(root, 0F);
        float pivot = 24;
        boolean holdRight = s.rightArmPose != HumanoidModel.ArmPose.EMPTY && s.rightArmPose != HumanoidModel.ArmPose.ITEM;
        boolean holdLeft = s.leftArmPose != HumanoidModel.ArmPose.EMPTY && s.leftArmPose != HumanoidModel.ArmPose.ITEM;
        boolean swinging = s.attackTime > 0;

        // the walk style replaces the limbs' swing, as much as the player is walking
        if (w != null && w.cycle != null && !plain && amount > 0.01F) {
            float phase = s.walkAnimationPos * 0.6662F / (float) (Math.PI * 2);
            phase -= (float) Math.floor(phase);
            float[][][] tr = w.cycle.byBone;
            if (tr[0] != null) { sampleInto(tr[0], phase, v, w.cycle.ease, w.cycle.loop); for (int j = 0; j < 6; j++) root[j] = v[j] * amount; }
            for (int b = 0; b < 6; b++) {
                if (tr[b + 1] == null || (b == 2 && (holdRight || swinging)) || (b == 3 && (holdLeft || swinging))) continue;
                sampleInto(tr[b + 1], phase, v, w.cycle.ease, w.cycle.loop);
                if (b == 0) { for (int j = 0; j < 3; j++) pose[0][j] += v[j] * D2R * amount; continue; } // the head still looks around
                for (int j = 0; j < 3; j++) pose[b][j] += (v[j] * D2R - pose[b][j]) * amount;
                if ((b == 2 && s.rightArmPose == HumanoidModel.ArmPose.ITEM) || (b == 3 && s.leftArmPose == HumanoidModel.ArmPose.ITEM)) pose[b][0] -= 0.314F * amount;
                for (int j = 3; j < 6; j++) pose[b][j] += v[j] * amount;
            }
        }

        // an emote takes over the bones it moves
        if (pr != null) {
            Clip c = p.emote.clip;
            float k = pr[1];
            float[][][] tr = c.byBone;
            if (tr[0] != null) { sampleInto(tr[0], pr[0], v, c.ease, c.loop); for (int j = 0; j < 6; j++) root[j] += (v[j] - root[j]) * k; }
            for (int b = 0; b < 6; b++) {
                if (tr[b + 1] == null) continue;
                sampleInto(tr[b + 1], pr[0], v, c.ease, c.loop);
                for (int j = 0; j < 3; j++) { float target = v[j] * D2R + (b == 0 ? pose[0][j] * c.look : 0); pose[b][j] += (target - pose[b][j]) * k; }
                for (int j = 3; j < 6; j++) pose[b][j] += v[j] * k;
            }
            if (k > 0.5F) pivot = c.pivot;
            // standing still, the limbs the emote leaves alone stop swinging (no leftover walk swing
            // under a wave or a salute); walking, they keep walking
            float still = k * Math.max(0F, 1F - s.walkAnimationSpeed * 4F);
            for (int b = 2; b < 6 && still > 0; b++) {
                if (tr[b + 1] != null || (b == 2 && (holdRight || swinging)) || (b == 3 && (holdLeft || swinging))) continue;
                pose[b][0] -= pose[b][0] * still; pose[b][1] -= pose[b][1] * still;
                if (b >= 4) pose[b][2] -= pose[b][2] * still;
            }
            Clearance.apply(pose, k);
        }

        for (int i = 0; i < 6; i++) {
            ModelPart part = parts[i];
            part.xRot = pose[i][0]; part.yRot = pose[i][1]; part.zRot = pose[i][2];
            part.x = pose[i][3]; part.y = pose[i][4]; part.z = pose[i][5];
        }
        boolean moved = false;
        for (float rv : root) if (Math.abs(rv) > 1e-4F) { moved = true; break; }
        if (moved) {
            // the whole body turns around the pivot: lift the root to it, and the parts back down
            ModelPart r = model.root();
            r.xRot += root[0] * D2R; r.yRot += root[1] * D2R; r.zRot += root[2] * D2R;
            r.x += root[3]; r.y += pivot + root[4]; r.z += root[5];
            for (ModelPart part : parts) part.y -= pivot;
        }
    }

    private static int bone(String name) {
        for (int i = 0; i < BONES.length; i++) if (BONES[i].equals(name)) return i;
        return -1;
    }
}
