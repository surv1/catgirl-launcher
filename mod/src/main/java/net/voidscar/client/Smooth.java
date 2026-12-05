package net.voidscar.client;

/**
 * Frame-rate independent exponential smoothing on System.nanoTime():
 *
 *     value += (target - value) * (1 - exp(-rate * dt))
 *
 * Each frame closes the same fraction of the gap per second whether the game runs at 30 or 1,500
 * FPS, so motion feels identical everywhere, and very responsive (rate 18: 90% there in ~0.13 s).
 * No objects are created; a value that has arrived stops changing.
 */
final class Smooth {
    static final float RATE = 18F;

    private float value, target;
    private final float rate;
    private long last = System.nanoTime();

    Smooth(float start) { this(start, RATE); }
    Smooth(float start, float rate) { this.value = start; this.target = start; this.rate = rate; }

    Smooth to(float t) { target = t; return this; }
    Smooth snap(float v) { value = target = v; last = System.nanoTime(); return this; }
    float target() { return target; }

    float value() {
        long now = System.nanoTime();
        float dt = Math.min(0.1F, (now - last) / 1_000_000_000F); // a hitch can't jump it past the target
        last = now;
        if (value != target) {
            value += (target - value) * (1F - (float) Math.exp(-rate * dt));
            if (Math.abs(target - value) < 0.0005F) value = target;
        }
        return value;
    }
}
