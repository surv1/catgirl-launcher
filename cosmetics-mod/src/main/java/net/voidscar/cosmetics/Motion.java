package net.voidscar.cosmetics;


/**
 * How each player's scarf, wings and cape move: a spring pulled towards how fast they move (walk
 * speed × their walk style's drag, plus how fast an emote throws them about), so cloth overshoots
 * and settles instead of snapping; and a sideways swing from how fast they turn (lastSway), so
 * scarf tails fling out on a turn and swing back. The launcher's studio does the same.
 *
 * Render thread only; a primitive-keyed map, so looking a player up creates nothing.
 */
final class Motion {
    private static final class State { float drag, vel, t, yaw, sway, swayVel; boolean hasYaw; }
    private static final float[] A = new float[6], B = new float[6];
    private static final it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<State> BY_ENTITY = new it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<>();
    /** The sideways swing worked out by the last drag() call (-1..1, + = tails swing to the player's right). */
    static float lastSway = 0;
    private Motion() {}

    /** target: walk amount × drag; t: the entity's age in ticks (frame time); bodyYaw in degrees. */
    static float drag(int entity, float target, float t, float bodyYaw) {
        Anim.Playing p = null;
        java.util.UUID id = Cosmetics.uuidOf(entity);
        if (id != null) p = Anim.PLAYING.get(id);
        float spin = 0;
        if (p != null) { // emotes that throw the body about (a backflip) whip the cloth up
            float[][] root = p.emote.clip().tracks().get("root");
            int ease = p.emote.clip().ease();
            if (root != null) {
                float el = (System.currentTimeMillis() - p.start) / 1000F, len = p.emote.clip().length();
                float u = Math.min(1F, el / len), du = 0.05F;
                float[] a = Anim.sampleInto(root, Math.max(0, u - du), A, ease, false), b = Anim.sampleInto(root, Math.min(1, u + du), B, ease, false);
                spin = Math.min(2F, Math.abs(b[0] - a[0]) * (float) Math.PI / 180F / (2 * du * len) * 0.16F + Math.abs(b[4] - a[4]) / (2 * du * len) * 0.05F);
            }
        }
        target += spin;
        State s = BY_ENTITY.get(entity);
        if (s == null) { if (BY_ENTITY.size() > 512) BY_ENTITY.clear(); s = new State(); BY_ENTITY.put(entity, s); s.t = -1000; }
        if (t < s.t || t - s.t > 40) { s.drag = target; s.vel = 0; s.t = t; s.yaw = bodyYaw; s.sway = s.swayVel = 0; lastSway = 0; return Math.min(1.8F, target); }
        float dt = Math.min(0.1F, (t - s.t) / 20F);
        if (dt <= 0) { lastSway = s.sway; return Math.min(1.8F, s.drag); }
        s.vel += ((target - s.drag) * 70F - s.vel * 11F) * dt;
        s.drag = Math.max(0F, Math.min(1.8F, s.drag + s.vel * dt));
        // turning: degrees per second, wrapped; a 200°/s turn swings the tails all the way out
        float dYaw = bodyYaw - s.yaw;
        dYaw -= 360F * (float) Math.floor((dYaw + 180F) / 360F);
        s.yaw = bodyYaw;
        // turning right (yaw up), the trailing tails lag and end up on your right: +, which rotationZ turns toward -x
        float swayTarget = Math.max(-1F, Math.min(1F, dYaw / dt / 200F));
        s.swayVel += ((swayTarget - s.sway) * 45F - s.swayVel * 7F) * dt;   // a little overshoot, then settles
        s.sway = Math.max(-1.3F, Math.min(1.3F, s.sway + s.swayVel * dt));
        s.t = t;
        lastSway = s.sway;
        return s.drag;
    }
}
