package net.voidscar.cosmetics;

/**
 * A small spring for UI motion, driven by System.nanoTime() so it moves at the same speed at 30 FPS
 * and at 300 FPS. Call value() once a frame; set the target with to(). Critically damped by default
 * (no wobble); a lower damping ratio gives a little overshoot.
 */
public final class Spring {
    private final float stiffness, damping;
    private float x, v, target;
    private long last = 0;

    public Spring(float start, float stiffness, float dampingRatio) {
        this.x = start; this.target = start;
        this.stiffness = stiffness;
        this.damping = 2F * dampingRatio * (float) Math.sqrt(stiffness);
    }

    public Spring to(float t) { target = t; return this; }
    public Spring snap(float t) { target = t; x = t; v = 0; last = 0; return this; }
    public float target() { return target; }

    public float value() {
        long now = System.nanoTime();
        float dt = last == 0 ? 0F : Math.min(0.05F, (now - last) / 1e9F);
        last = now;
        // a few small steps keep stiff springs stable at low frame rates
        int n = Math.max(1, (int) Math.ceil(dt / 0.008F));
        float h = dt / n;
        for (int i = 0; i < n; i++) {
            float a = stiffness * (target - x) - damping * v;
            v += a * h;
            x += v * h;
        }
        if (Math.abs(target - x) < 1e-4F && Math.abs(v) < 1e-3F) { x = target; v = 0; }
        return x;
    }

    /** Cubic ease-out, for one-off timed moves. */
    public static float cubicOut(float t) { t = Math.max(0F, Math.min(1F, t)); float u = 1F - t; return 1F - u * u * u; }
}
