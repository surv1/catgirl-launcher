package net.voidscar.client;

/**
 * A damped spring on System.nanoTime(): the value is pulled towards its target and carries a
 * little momentum, so the menu opens with a slight, settling overshoot. Steps in fixed 4 ms slices
 * (at most 25 per frame), so it moves the same at 30 or 1,500 FPS. No objects per frame.
 */
final class Spring {
    private float value, velocity, target;
    private final float stiffness, damping;
    private long last = System.nanoTime();

    /** stiffness ~ how fast; ratio < 1 overshoots a little (0.72 here: about 4%). */
    Spring(float start, float stiffness, float ratio) {
        value = target = start;
        this.stiffness = stiffness;
        this.damping = 2F * (float) Math.sqrt(stiffness) * ratio;
    }

    Spring to(float t) { target = t; return this; }
    float target() { return target; }
    boolean settled() { return value == target && velocity == 0; }

    float value() {
        long now = System.nanoTime();
        float dt = Math.min(0.1F, (now - last) / 1_000_000_000F);
        last = now;
        if (value == target && velocity == 0) return value;
        final float h = 0.004F;
        int steps = Math.min(25, Math.max(1, Math.round(dt / h)));
        float step = dt / steps;
        for (int i = 0; i < steps; i++) {
            velocity += (stiffness * (target - value) - damping * velocity) * step;
            value += velocity * step;
        }
        if (Math.abs(target - value) < 0.0005F && Math.abs(velocity) < 0.005F) { value = target; velocity = 0; }
        return value;
    }
}
