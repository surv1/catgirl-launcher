package net.voidscar.cosmetics;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * How hard each player's scarf, wings and cape stream behind them: a spring pulled towards how fast
 * they move (walk speed × their walk style's drag, plus how fast an emote throws them about), so
 * cloth overshoots and settles instead of snapping. The launcher's studio does the same.
 */
final class Motion {
    private static final class State { float drag, vel, t; }
    private static final float[] A = new float[6], B = new float[6];
    private static final Map<Integer, State> BY_ENTITY = new ConcurrentHashMap<>();
    private Motion() {}

    /** target: walk amount × drag; t: the entity's age in ticks (frame time). */
    static float drag(int entity, float target, float t) {
        Anim.Playing p = null;
        java.util.UUID id = Cosmetics.uuidOf(entity);
        if (id != null) p = Anim.PLAYING.get(id);
        float spin = 0;
        if (p != null) { // emotes that throw the body about (a backflip) whip the cloth up
            float[][] root = p.emote.clip().tracks().get("root");
            if (root != null) {
                float el = (System.currentTimeMillis() - p.start) / 1000F, len = p.emote.clip().length();
                float u = Math.min(1F, el / len), du = 0.05F;
                float[] a = Anim.sampleInto(root, Math.max(0, u - du), A), b = Anim.sampleInto(root, Math.min(1, u + du), B);
                spin = Math.min(2F, Math.abs(b[0] - a[0]) * (float) Math.PI / 180F / (2 * du * len) * 0.16F + Math.abs(b[4] - a[4]) / (2 * du * len) * 0.05F);
            }
        }
        target += spin;
        State s = BY_ENTITY.get(entity);
        if (s == null) { if (BY_ENTITY.size() > 512) BY_ENTITY.clear(); s = new State(); BY_ENTITY.put(entity, s); s.t = -1000; }
        if (t < s.t || t - s.t > 40) { s.drag = target; s.vel = 0; s.t = t; return Math.min(1.8F, target); }
        float dt = Math.min(0.1F, (t - s.t) / 20F);
        if (dt <= 0) return Math.min(1.8F, s.drag);
        s.vel += ((target - s.drag) * 70F - s.vel * 11F) * dt;
        s.drag = Math.max(0F, Math.min(1.8F, s.drag + s.vel * dt));
        s.t = t;
        return s.drag;
    }
}
