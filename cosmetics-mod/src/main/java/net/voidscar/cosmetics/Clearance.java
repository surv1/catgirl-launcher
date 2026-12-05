package net.voidscar.cosmetics;

/**
 * Keeps an emote's arms out of the head and chest.
 *
 * <p>Minecraft's arms turn around a point 2 pixels below the top of the shoulder, right against the
 * chest, so a raised or crossed arm swings its corners into the body. While an emote plays (by how
 * much it has blended in, k) this:
 * <ol>
 *   <li>moves the shoulders and hips out a little (arms ±5.4 instead of ±5, legs ±2.1 instead of ±1.9);</li>
 *   <li>if the arm itself still passes through the chest or head (sleeves and hat included), turns it
 *       sideways to the nearest angle that clears, so a hand that crosses the body goes round it;</li>
 *   <li>if the top of the shoulder still digs in, slides that shoulder out until it clears (at most 1.2px).</li>
 * </ol>
 * Poses are {xRot, yRot, zRot, x, y, z} in Minecraft model space, as ModelPart holds them. The launcher's
 * studio runs the same steps, so the preview and the game agree. Allocates nothing.
 */
final class Clearance {
    private Clearance() {}
    static final int HEAD = 0, BODY = 1, RIGHT_ARM = 2, LEFT_ARM = 3, RIGHT_LEG = 4, LEFT_LEG = 5;

    private static final float TOL = 0.3F, STEP = 3F * (float) Math.PI / 180F;
    private static final float[] LEVELS = {3F, 6F, 9.5F};
    private static final float[] M = new float[9], MBODY = new float[9], MHEAD = new float[9];
    // the boxes, as {minX, minY, minZ, maxX, maxY, maxZ}: with the jacket and hat layers for the arm test,
    // without them for the shoulder-top test
    private static final float[] BODY_OUTER = {-4.25F, 0F, -2.25F, 4.25F, 12F, 2.25F}, HEAD_OUTER = {-4.5F, -8.5F, -4.5F, 4.5F, 0.5F, 4.5F};
    private static final float[] BODY_INNER = {-4F, 0F, -2F, 4F, 12F, 2F}, HEAD_INNER = {-4F, -8F, -4F, 4F, 0F, 4F};

    /** pose: six bones (head, body, right arm, left arm, right leg, left leg); k: 0..1 how far the emote is in. */
    static void apply(float[][] pose, float k) {
        if (k <= 0.001F) return;
        pose[RIGHT_ARM][3] -= 0.4F * k; pose[LEFT_ARM][3] += 0.4F * k;
        pose[RIGHT_LEG][3] -= 0.2F * k; pose[LEFT_LEG][3] += 0.2F * k;
        float[] b = pose[BODY], h = pose[HEAD];
        matrix(b[0], b[1], b[2], MBODY);
        matrix(h[0], h[1], h[2], MHEAD);
        for (int arm = RIGHT_ARM; arm <= LEFT_ARM; arm++) {
            pose[arm][2] += turn(pose, arm) * k;
            pose[arm][3] += shoulder(pose, arm) * k;
        }
    }

    /** The smallest sideways turn (radians, either way) that takes the arm out of the chest and head. */
    private static float turn(float[][] pose, int arm) {
        float p0 = armDepth(pose, arm, 0);
        if (p0 <= TOL) return 0;
        float best = 0, bestDepth = p0;
        for (int i = 1; i <= 20; i++) {
            for (int sign = 1; sign >= -1; sign -= 2) {
                float dz = sign * i * STEP, d = armDepth(pose, arm, dz);
                if (d <= TOL) {
                    // narrow it down between the last angle that touched and this one
                    float lo = (i - 1) * STEP, hi = i * STEP;
                    for (int n = 0; n < 4; n++) {
                        float mid = (lo + hi) * 0.5F;
                        if (armDepth(pose, arm, sign * mid) > TOL) lo = mid; else hi = mid;
                    }
                    return sign * hi;
                }
                if (d < bestDepth - 0.01F) { best = dz; bestDepth = d; }
            }
        }
        return best;
    }

    /** How far (pixels) the shoulder has to slide out for the top of the arm to clear the chest and head. */
    private static float shoulder(float[][] pose, int arm) {
        float sign = arm == RIGHT_ARM ? -1F : 1F, x0 = pose[arm][3], shift = 0;
        while (shift < 1.2F && capDepth(pose, arm) > 0.02F) { shift += 0.1F; pose[arm][3] = x0 + sign * shift; }
        pose[arm][3] = x0;
        return sign * shift;
    }

    private static float armDepth(float[][] pose, int arm, float dz) {
        float[] a = pose[arm];
        matrix(a[0], a[1], a[2] + dz, M);
        float cx = arm == RIGHT_ARM ? -1F : 1F, worst = 0;
        for (float y : LEVELS) {
            for (int c = 0; c < 5; c++) {
                float x = c == 4 ? cx : cx + ((c & 1) == 0 ? -2.2F : 2.2F), z = c == 4 ? 0 : (c & 2) == 0 ? -2.2F : 2.2F;
                worst = Math.max(worst, depth(pose, M, a, x, y, z, true));
            }
        }
        return worst;
    }

    private static float capDepth(float[][] pose, int arm) {
        float[] a = pose[arm];
        matrix(a[0], a[1], a[2], M);
        float cx = arm == RIGHT_ARM ? -1F : 1F, worst = 0;
        for (int c = 0; c < 4; c++) worst = Math.max(worst, depth(pose, M, a, cx + ((c & 1) == 0 ? -2F : 2F), -2F, (c & 2) == 0 ? -2F : 2F, false));
        return worst;
    }

    /** One point of the arm, how deep it is inside the chest or the head (0 if outside both). */
    private static float depth(float[][] pose, float[] m, float[] a, float x, float y, float z, boolean outer) {
        float wx = m[0] * x + m[1] * y + m[2] * z + a[3], wy = m[3] * x + m[4] * y + m[5] * z + a[4], wz = m[6] * x + m[7] * y + m[8] * z + a[5];
        return Math.max(inside(pose[BODY], MBODY, outer ? BODY_OUTER : BODY_INNER, wx, wy, wz), inside(pose[HEAD], MHEAD, outer ? HEAD_OUTER : HEAD_INNER, wx, wy, wz));
    }

    private static float inside(float[] b, float[] r, float[] box, float wx, float wy, float wz) {
        float dx = wx - b[3], dy = wy - b[4], dz = wz - b[5];
        // into the bone's own space: the transpose of its rotation
        float lx = r[0] * dx + r[3] * dy + r[6] * dz, ly = r[1] * dx + r[4] * dy + r[7] * dz, lz = r[2] * dx + r[5] * dy + r[8] * dz;
        float d = Math.min(Math.min(lx - box[0], box[3] - lx), Math.min(Math.min(ly - box[1], box[4] - ly), Math.min(lz - box[2], box[5] - lz)));
        return Math.max(0F, d);
    }

    /** ModelPart's rotation: Z, then Y, then X (R = Rz·Ry·Rx), row-major. */
    private static void matrix(float x, float y, float z, float[] m) {
        float cx = (float) Math.cos(x), sx = (float) Math.sin(x), cy = (float) Math.cos(y), sy = (float) Math.sin(y), cz = (float) Math.cos(z), sz = (float) Math.sin(z);
        m[0] = cz * cy; m[1] = cz * sy * sx - sz * cx; m[2] = cz * sy * cx + sz * sx;
        m[3] = sz * cy; m[4] = sz * sy * sx + cz * cx; m[5] = sz * sy * cx - cz * sx;
        m[6] = -sy;     m[7] = cy * sx;                m[8] = cy * cx;
    }
}
