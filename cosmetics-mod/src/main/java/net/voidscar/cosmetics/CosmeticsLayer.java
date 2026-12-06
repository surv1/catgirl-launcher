package net.voidscar.cosmetics;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import org.joml.Quaternionf;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.resources.Identifier;

/**
 * Draws Voidscar cosmetics on players: Void Horns, the Rift Cloak (or a scarf), a Floating Crown or
 * Halo, Abyssal Wings (Seraph or Fallen) and a Void Aura. Shapes are plain coloured geometry, in
 * model pixels (y points down, -x is the player's right, -z is the front); the glowing parts are
 * drawn full-bright so they shine in the dark. They match the preview on the launcher's Cosmetics page.
 */
public class CosmeticsLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
    static final int SCAR = 0xFFF43F5E;
    /** Cosmetics (and their particles) are drawn only for players within this many blocks of the camera. */
    static final double RANGE = 24;
    /** 1 = full detail; 2 = every other spark and half the cloth slices (players over 8 blocks away). Render thread only. */
    private static int LOD = 1;
    /** Skip box faces turned away from the camera (other players in the world only; render thread only). */
    private static boolean CULL = false;
    private static final Quaternionf Q = new Quaternionf(); // reused for every rotation (render thread only)
    private static final RenderType TYPE = RenderTypes.entityCutoutNoCull(Identifier.fromNamespaceAndPath("voidscar_cosmetics", "textures/entity/grain.png"));
    private static final int FULL_BRIGHT = 0xF000F0;
    /** Ears and tails: tinted fur with cut-out tufts, double-sided. */
    private static final RenderType FUR = RenderTypes.entityCutoutNoCull(Identifier.fromNamespaceAndPath("voidscar_cosmetics", "textures/entity/fur.png"));

    public CosmeticsLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
        super(parent);
    }

    @Override
    public void submit(PoseStack poses, SubmitNodeCollector out, int light, AvatarRenderState s, float yRot, float xRot) {
        if (s.isInvisible || s.isSpectator) return;
        // strictly 24 blocks; the game has already left out players outside the camera's view
        if (s.distanceToCameraSq > RANGE * RANGE) return;
        long t0 = Perf.start();
        Cosmetics.Look look = Cosmetics.forEntity(s.id);
        if (look == null) { Perf.stop(t0, Perf.BUILD); return; }
        Perf.drewPlayer();
        boolean far = s.distanceToCameraSq > 8 * 8;
        // your own model also shows in inventory previews, where "the camera" is elsewhere: never cull it
        java.util.UUID who = Cosmetics.uuidOf(s.id);
        boolean cull = who != null && !who.equals(Cosmetics.mine());
        int overlay = LivingEntityRenderer.getOverlayCoords(s, 0.0F);
        float t = s.ageInTicks;
        int seed = s.id;
        // scarves, wings and capes stream out as hard as the body moves (walk style, backflips…)
        float walk = Motion.drag(s.id, Math.min(1F, s.walkAnimationSpeed * 1.4F) * Anim.walkDrag(look), s.ageInTicks, s.bodyRot);
        float sway = Motion.lastSway;
        PlayerModel model = getParentModel();
        Cosmetics.Part horns = look.horns(), crown = look.crown(), cloak = look.cloak(), scarf = look.scarf(), wings = look.wings(), aura = look.aura(), visor = look.visor();

        // one submit for everything on the head, one for everything on the body, one for the aura:
        // each is a pooled Job (no lambda, no new object per frame)
        if ((crown.on() || horns.on() || visor.on() || look.headwear().on()) && model.head.visible) {
            poses.pushPose();
            model.root().translateAndRotate(poses);
            model.head.translateAndRotate(poses);
            Job hj = Job.get(Job.HEAD, look, light, overlay, t, seed);
            hj.far = far; hj.cull = cull;
            out.submitCustomGeometry(poses, TYPE, hj);
            poses.popPose();
        }
        boolean body = model.body.visible && (cloak.on() || scarf.on() || wings.on() || look.back().on());
        if (body) {
            poses.pushPose();
            model.root().translateAndRotate(poses);
            model.body.translateAndRotate(poses);
            Job j = Job.get(Job.BODY, look, light, overlay, t, seed);
            j.walk = walk;
            j.sway = sway;
            j.far = far; j.cull = cull;
            if (cloak.on()) {
                j.swingDeg = 6F + s.capeLean / 2F + s.capeFlap;
                j.sideDeg = s.capeLean2 / 2F;
                j.bend = 0.2F + Math.min(0.6F, Math.max(0F, s.capeFlap) * 0.02F);
                j.ct = t + (seed % 30);
                Cosmetics.CapePicture pic = look.capePicture();
                Identifier tex = pic == null ? null : CapeTextures.get(pic.sha(), pic.file(), Cosmetics.api());
                j.picture = tex != null;
                out.submitCustomGeometry(poses, TYPE, j);
                if (tex != null) {
                    Job p = Job.get(Job.PICTURE, look, light, overlay, t, seed);
                    p.swingDeg = j.swingDeg; p.sideDeg = j.sideDeg; p.bend = j.bend; p.ct = j.ct;
                    p.frames = pic.frames();
                    p.frame = (int) ((System.currentTimeMillis() / pic.delay()) % p.frames);
                    out.submitCustomGeometry(poses, RenderTypes.entityCutoutNoCull(tex), p);
                }
            } else {
                out.submitCustomGeometry(poses, TYPE, j);
            }
            poses.popPose();
        }
        // ears and tails, in their own fur texture
        Cosmetics.Part ears = look.ears(), tail = look.tail();
        float speed = Math.min(1F, s.walkAnimationSpeed * 1.4F);
        if (ears.on() && model.head.visible && ears.style() < Fur.EARS.length) {
            poses.pushPose();
            model.root().translateAndRotate(poses);
            model.head.translateAndRotate(poses);
            Job e = Job.get(Job.FUR_HEAD, look, light, overlay, t, seed);
            e.walk = speed; e.crouch = s.isCrouching;
            out.submitCustomGeometry(poses, FUR, e);
            poses.popPose();
        }
        if (tail.on() && model.body.visible && tail.style() < Fur.TAILS.length) {
            Motion.tail(s.id, walk, (float) s.y, s.isCrouching, t);
            poses.pushPose();
            model.root().translateAndRotate(poses);
            model.body.translateAndRotate(poses);
            Job tj = Job.get(Job.FUR_BODY, look, light, overlay, t, seed);
            tj.pitch = Motion.lastPitch; tj.yaw = Motion.lastYaw; tj.far = far;
            out.submitCustomGeometry(poses, FUR, tj);
            poses.popPose();
        }
        if (aura.on() && s.distanceToCameraSq <= Particles.RANGE * Particles.RANGE) {
            Job a = Job.get(Job.AURA, look, light, overlay, t, seed);
            a.far = far; a.cull = cull;
            out.submitCustomGeometry(poses, TYPE, a);
        }
        Perf.stop(t0, Perf.BUILD);
    }

    /**
     * One submitted piece of geometry, kept in a small free list: taken when submitted, handed back
     * once the game has drawn it (the same frame), so no objects are made per frame.
     */
    private static final class Job implements SubmitNodeCollector.CustomGeometryRenderer {
        static final int HEAD = 0, BODY = 1, AURA = 2, PICTURE = 3, FUR_HEAD = 4, FUR_BODY = 5;
        private static final java.util.ArrayDeque<Job> FREE = new java.util.ArrayDeque<>();
        int kind, light, overlay, seed, frame, frames;
        boolean far, cull;
        float t, walk, sway, swingDeg, sideDeg, bend, ct;
        boolean picture, crouch;
        float[] pitch, yaw;
        Cosmetics.Look look;

        static Job get(int kind, Cosmetics.Look look, int light, int overlay, float t, int seed) {
            Job j = FREE.poll();
            if (j == null) j = new Job();
            j.kind = kind; j.look = look; j.light = light; j.overlay = overlay; j.t = t; j.seed = seed;
            j.picture = false;
            j.far = false;
            j.cull = false;
            return j;
        }

        @Override
        public void render(PoseStack.Pose pose, VertexConsumer vc) {
            long t0 = Perf.start();
            LOD = far ? 2 : 1;
            CULL = cull;
            try { draw(pose, vc); }
            finally {
                look = null; pitch = null; yaw = null;
                LOD = 1;
                CULL = false;
                if (FREE.size() < 512) FREE.push(this);
                Perf.stop(t0, Perf.DRAW);
            }
        }

        private void draw(PoseStack.Pose pose, VertexConsumer vc) {
            Cosmetics.Look l = look;
            switch (kind) {
                case HEAD -> {
                    Cosmetics.Part visor = l.visor(), horns = l.horns(), crown = l.crown();
                    if (visor.on()) visor(Mesh.get(0, pose, vc, light, overlay), Mesh.get(1, pose, vc, FULL_BRIGHT, overlay), visor.style() == 1,
                        visor.color(), glowc(visor.second(), visor.glow()), t + (seed % 40));
                    if (horns.on()) horns(Mesh.get(0, pose, vc, light, overlay), Mesh.get(1, pose, vc, FULL_BRIGHT, overlay),
                        horns.color(), glowc(horns.second(), horns.glow()), horns.style() == 1, t + (seed % 40));
                    if (crown.on()) {
                        Mesh g = Mesh.get(0, pose, vc, FULL_BRIGHT, overlay);
                        int c = glowc(crown.color(), crown.glow());
                        if (crown.style() == 1) halo(g, c, t + (seed % 60));
                        else crown(g, c, glowc(SCAR, crown.glow()), t + (seed % 60));
                    }
                    Cosmetics.Part hw = l.headwear();
                    if (hw.on() && hw.style() < Accessories.HEADWEAR.length)
                        accessory(Mesh.get(0, pose, vc, light, overlay), Mesh.get(1, pose, vc, FULL_BRIGHT, overlay), Accessories.HEADWEAR[hw.style()], hw, t + (seed % 70));
                }
                case BODY -> {
                    Cosmetics.Part cloak = l.cloak(), scarf = l.scarf(), wings = l.wings();
                    if (cloak.on()) cape(Mesh.get(0, pose, vc, light, overlay), Mesh.get(1, pose, vc, FULL_BRIGHT, overlay),
                        cloak.color(), cloak.second(), cloak.glow(), cloak.style(), swingDeg, sideDeg, picture, bend, ct);
                    if (scarf.on()) scarf(Mesh.get(0, pose, vc, light, overlay), Mesh.get(1, pose, vc, FULL_BRIGHT, overlay),
                        scarf.style(), scarf.color(), scarf.second(), scarf.glow(), t + (seed % 50), walk, sway);
                    if (wings.on()) wings(Mesh.get(0, pose, vc, light, overlay), Mesh.get(1, pose, vc, FULL_BRIGHT, overlay),
                        wings.color(), wings.glow(), wings.style() == 1, t + (seed % 90));
                    Cosmetics.Part bk = l.back();
                    if (bk.on() && bk.style() < Accessories.BACK.length)
                        accessory(Mesh.get(0, pose, vc, light, overlay), Mesh.get(1, pose, vc, FULL_BRIGHT, overlay), Accessories.BACK[bk.style()], bk, t + (seed % 70));
                }
                case AURA -> {
                    Cosmetics.Part aura = l.aura();
                    aura(Mesh.get(0, pose, vc, FULL_BRIGHT, overlay), Mesh.get(1, pose, vc, light, overlay),
                        aura.color(), aura.second(), aura.glow(), aura.style(), t + (seed % 100));
                }
                case FUR_HEAD -> {
                    Cosmetics.Part e = l.ears();
                    Fur.ears(Mesh.get(0, pose, vc, light, overlay), Fur.EARS[e.style()], e.color(), e.second(), t, walk, crouch, seed);
                }
                case FUR_BODY -> {
                    Cosmetics.Part tl = l.tail();
                    Fur.tail(Mesh.get(0, pose, vc, light, overlay), Fur.TAILS[tl.style()], tl.color(), tl.second(), pitch, yaw, far);
                }
                case PICTURE -> capePicture(Mesh.get(0, pose, vc, light, overlay), swingDeg, sideDeg, frame, frames, bend, ct, 0xFFE0E0E0);
                default -> { }
            }
        }
    }

    /** A glowing colour at a glow strength (0..1): 0.7 is the colour itself, less fades it, more burns hotter. */
    static int glowc(int c, float g) {
        return g >= 0.7F ? shade(c, 1F + (g - 0.7F) * 0.9F) : shade(c, 0.3F + g);
    }

    // ------------------------------------------------------------------ shapes

    // ---- Visor: a dark band round the eyes with one glowing slit (Rift), or an angled amethyst lens
    // (Shard). The same numbers as the launcher's studio.
    private static final float[][] SHARD_LENS = {{-4.3F, -5.9F}, {4.3F, -6.2F}, {3.7F, -3.3F}, {-3.9F, -3.1F}};
    private static void visor(Mesh m, Mesh glow, boolean shard, int band, int lens, float t) {
        int lit = shade(lens, 1F + 0.15F * (float) Math.sin(t * 0.13F));
        glow.from(m);
        if (shard) {
            glow.slab(lit, SHARD_LENS, -4.85F, -4.45F);
            m.box(band, -4.5F, -6.5F, -4.7F, 4.5F, -5.9F, -4.3F);
            m.box(band, 4.1F, -6.3F, -4.5F, 4.6F, -5.7F, 0.5F);
            m.box(band, -4.6F, -6.3F, -4.5F, -4.1F, -5.7F, 0.5F);
        } else {
            m.box(band, -4.45F, -5.4F, -4.65F, 4.45F, -3.3F, -4.15F);
            m.box(band, 4.15F, -5.4F, -4.65F, 4.65F, -3.3F, 1.5F);
            m.box(band, -4.65F, -5.4F, -4.65F, -4.15F, -3.3F, 1.5F);
            glow.box(lit, -3.5F, -4.6F, -4.85F, 3.5F, -4.0F, -4.6F);
        }
    }

    // ---- Void Horns: from the brow, either swept back over the head and drooping a little, or a
    // ram's curl out to the sides. The last two pieces glow.
    private static void horns(Mesh m, Mesh glow, int color, int tip, boolean ram, float t) {
        int lit = shade(tip, 1F + 0.2F * (float) Math.sin(t * 0.11F));
        int n = ram ? 9 : 7;
        for (int s = -1; s <= 1; s += 2) {
            m.save(1);
            m.p.translate(s * 2.6F, -7.8F, -1.6F);
            if (ram) { m.p.rotate(Q.rotationY(s * 1.25F)); m.p.rotate(Q.rotationX(0.75F)); }
            else { m.p.rotate(Q.rotationY(s * 0.35F)); m.p.rotate(Q.rotationX(0.6F)); }
            for (int i = 0; i < n; i++) {
                float w = (ram ? 1.7F - 0.15F * i : 1.5F - 0.17F * i) / 2F;
                if (i >= n - 2) {
                    glow.from(m);
                    glow.box(lit, -w, -w, -0.1F, w, w, 1.15F);
                } else {
                    m.box(i % 2 == 0 ? color : shade(color, 1.12F), -w, -w, -0.1F, w, w, 1.15F);
                }
                m.p.translate(0F, 0F, 1.05F);
                if (ram) { m.p.rotate(Q.rotationX(-0.42F)); m.p.rotate(Q.rotationY(-s * 0.12F)); }
                else m.p.rotate(Q.rotationX(-0.1F));
            }
            m.load(1);
        }
    }

    // ---- Floating Halo: a glowing ring above the head that turns slowly
    private static void ring(Mesh m, int color, float r, int n, float w) {
        for (int i = 0; i < n; i++) {
            m.save(1);
            m.p.rotate(Q.rotationY((float) (i * Math.PI * 2 / n)));
            m.p.translate(0F, 0F, r);
            m.box(color, -w, -0.3F, -0.3F, w, 0.3F, 0.3F);
            m.load(1);
        }
    }

    private static void halo(Mesh m, int color, float t) {
        m.p.translate(0F, -11F + (float) Math.sin(t * 0.1F) * 0.3F, 0F);
        m.p.rotate(Q.rotationX(0.3F));
        m.p.rotate(Q.rotationY(t * 0.02F));
        ring(m, color, 3.4F, 16, 0.75F);
    }

    // ---- Floating Crown: a ring of sharp spikes hovering over the head, a crimson gem in front
    private static void crown(Mesh m, int color, int gem, float t) {
        m.p.translate(0F, -10.2F + (float) Math.sin(t * 0.1F) * 0.35F, 0F);
        m.p.rotate(Q.rotationY(t * 0.015F));
        ring(m, shade(color, 0.85F), 4.0F, 24, 0.6F);
        int n = 8;
        for (int i = 0; i < n; i++) {
            m.save(1);
            m.p.rotate(Q.rotationY((float) (i * Math.PI * 2 / n)));
            m.p.translate(0F, 0F, 4.0F);
            float h = i % 2 == 0 ? 3.2F : 2.0F;
            float[][] spike = SPIKE; spike[2][1] = -h;
            m.slab(i % 2 == 0 ? color : shade(color, 0.85F), spike, -0.25F, 0.25F);
            if (i == 0) m.box(gem, -0.45F, -1.3F, -0.4F, 0.45F, -0.4F, 0.4F);
            m.load(1);
        }
    }

    // ---- Scarves (body space: y 0 is the neck, -z the front). A layered wrap round the neck, ends
    // draped down the front, and two tails at the back that hang and sway, and trail out behind you
    // as you walk. Void Scarf: a glowing trim line. Tattered Rift Scarf: torn tails with glowing rift
    // cracks. Crimson Wrap: longer tails and a band across the chest. Same numbers as the launcher.
    private static void band(Mesh m, int c, float w, float d, float y0, float y1) {
        m.box(c, -w, y0, -d, w, y1, -d + 0.6F);
        m.box(c, -w, y0, d - 0.6F, w, y1, d);
        m.box(c, -w, y0, -d, -w + 0.6F, y1, d);
        m.box(c, w - 0.6F, y0, -d, w, y1, d);
    }

    static float tailLift(float t, float walk, int i, int s) {
        return 0.12F + walk * 1.05F + (float) Math.sin(t * 0.08F + s) * 0.05F * (1F - walk)
            + (float) Math.sin(t * 0.55F - i * 0.8F + s) * 0.11F * walk;
    }

    private static void scarf(Mesh m, Mesh glow, int style, int color, int trim, float g, float t, float walk, float sway) {
        float pulse = 0.85F + 0.15F * (float) Math.sin(t * 0.1F);
        int dark = shade(color, 0.72F), lit = shade(color, 1.16F), gc = glowc(trim, g * pulse);
        // the wrap: two bands, the upper one tighter and a shade darker, with a light fold between
        band(m, color, 4.7F, 2.75F, -0.6F, 1.5F);
        band(m, dark, 4.35F, 2.45F, -1.7F, -0.5F);
        m.box(lit, -4.75F, -0.72F, -2.82F, 4.75F, -0.5F, -2.7F);
        if (style == 0) { // Void Scarf: a glowing line round the bottom of the wrap
            glow.box(gc, -4.76F, 1.15F, -2.84F, 4.76F, 1.4F, -2.72F);
            glow.box(gc, -4.76F, 1.15F, 2.72F, 4.76F, 1.4F, 2.84F);
        }
        if (style == 2) { // Crimson Wrap: a band across the chest, shoulder to hip, front and back
            for (int k = 0; k < 7; k++) {
                float f = k / 6F, x = 3.4F - f * 6.8F, y = 1.2F + f * 8.6F;
                m.box(k % 2 == 0 ? color : dark, x - 0.9F, y - 0.8F, -2.62F, x + 0.9F, y + 0.8F, -2.12F);
                m.box(k % 2 == 0 ? color : dark, -x - 0.9F, y - 0.8F, 2.12F, -x + 0.9F, y + 0.8F, 2.62F);
                glow.box(gc, x - 0.25F, y - 0.25F, -2.68F, x + 0.25F, y + 0.25F, -2.6F);
            }
        } else { // the ends draped down the front
            for (int s = -1; s <= 1; s += 2) {
                m.save(1);
                m.p.translate(s * 1.45F, 1.2F, -2.78F);
                m.p.rotate(Q.rotationZ(s * 0.07F));
                m.p.rotate(Q.rotationX(0.04F + walk * 0.12F + (float) Math.sin(t * 0.07F + s) * 0.03F));
                int n = s < 0 ? 4 : 3;
                for (int i = 0; i < n; i++) {
                    float w = 0.95F - i * 0.08F;
                    if (style == 1 && i == n - 1) w *= 0.7F;
                    m.box(i == n - 1 && style == 0 ? trim : i % 2 == 0 ? color : dark, -w, 0F, -0.2F, w, 1.6F, 0.2F);
                    if (style == 1 && i == 1) glow.box(gc, -0.12F, 0.2F, -0.26F, 0.12F, 1.4F, -0.18F);
                    m.p.translate(0F, 1.5F, 0F);
                }
                m.load(1);
            }
        }
        // the tails at the back
        int n = style == 2 ? 8 : 7;
        for (int s = -1; s <= 1; s += 2) {
            m.save(1);
            glow.from(m);
            m.p.translate(s * 1.5F, 1.0F, 2.75F);
            m.p.rotate(Q.rotationZ(-s * 0.06F + sway * 0.22F));
            m.p.rotate(Q.rotationX(tailLift(t, walk, 0, s) + Math.abs(sway) * 0.18F));
            for (int i = 0; i < n; i++) {
                float w = 1.0F - i * 0.05F, len = 1.5F;
                boolean tip = i == n - 1;
                float off = 0F;
                if (style == 1 && i >= n - 3) { w *= (i % 2 == 0 ? 0.62F : 0.8F); off = (i % 2 == 0 ? 0.25F : -0.2F) * s; }
                int c = tip && style != 1 ? trim : i % 2 == 0 ? color : dark;
                m.box(c, off - w, 0F, -0.18F, off + w, len, 0.18F);
                if (style == 1 && (i == 2 || i == 4)) { glow.from(m); glow.box(gc, off - 0.1F, 0.2F, 0.16F, off + 0.1F, 1.3F, 0.24F); }
                if (tip && style == 2) { glow.from(m); glow.box(gc, -w, len - 0.3F, -0.24F, w, len, 0.24F); }
                m.p.translate(0F, len - 0.05F, 0F);
                m.p.rotate(Q.rotationX(walk * -0.05F + 0.02F + (float) Math.sin(t * 0.55F - i * 0.8F + s) * 0.07F * walk));
                m.p.rotate(Q.rotationY((float) Math.sin(t * 0.09F - i * 0.5F + s) * 0.04F));
                m.p.rotate(Q.rotationZ(sway * 0.045F)); // a turn curls the tail further out, segment by segment
            }
            m.load(1);
        }
    }

    // ---- Void Aura effects (all glowing; y 0 is the neck, 24 the feet). Same numbers as the launcher.
    static final String[][] RUNES = {
        {"..#..", ".###.", "#.#.#", "..#..", "..#.."},
        {"#...#", ".#.#.", "..#..", ".#.#.", "#...#"},
        {"###..", "#..#.", "###..", "#.#..", "#..#."},
        {".###.", "#...#", "#.#.#", "#...#", ".###."},
    };

    static float hash(int i, int k) {
        int h = i * 73856093 ^ k * 19349663;
        h ^= h >>> 13; h *= 0x5bd1e995; h ^= h >>> 15;
        return (h & 0xFFFF) / 65535F;
    }

    private static void aura(Mesh m, Mesh shadow, int color, int accent, float g, int style, float t) {
        float pulse = 1F + 0.2F * (float) Math.sin(t * 0.12F);
        int c = glowc(color, g * pulse), a = glowc(accent, g * pulse);
        m.save(0);
        switch (style) {
            case 1 -> { // Shadow Rift Aura: a turning ring at your feet, slivers of light and dark wisps rising
                m.load(0);
                m.p.translate(0F, 23.6F, 0F);
                m.p.rotate(Q.rotationY(t * 0.03F));
                ring(m, c, 8F, 28, 0.9F);
                for (int i = 0; i < 6; i++) {
                    float k = ((t * 0.02F) + i / 6F) % 1F;
                    m.save(1);
                    m.p.rotate(Q.rotationY((float) (i * Math.PI / 3)));
                    m.p.translate(0F, 0F, 8F);
                    float h = 6F * (1F - k);
                    m.box(i % 2 == 0 ? a : c, -0.18F, -h - k * 8F, -0.18F, 0.18F, -k * 8F, 0.18F);
                    m.load(1);
                }
                for (int i = 0; i < 10; i += LOD) {
                    float k = ((t * 0.008F) + i / 10F) % 1F, ang = i * 2.4F + t * 0.01F, r = 6.5F - k * 2F;
                    float size = 0.9F * (1F - k * 0.7F);
                    shadow.from(m, 0);
                    shadow.p.translate((float) Math.cos(ang) * r, 23F - k * 22F, (float) Math.sin(ang) * r);
                    shadow.box(0xFF0B0812, -size, -size, -size, size, size, size);
                }
            }
            case 2 -> { // Crimson Sparks: bursts thrown out from your chest, falling as they fade
                for (int i = 0; i < 22; i += LOD) {
                    float k = ((t * 0.035F) + hash(i, 1)) % 1F;
                    float ang = hash(i, 2) * 6.283F, up = 0.3F + hash(i, 3) * 0.7F, speed = 9F + hash(i, 4) * 7F;
                    float ease = 1F - (1F - k) * (1F - k);
                    float x = (float) Math.cos(ang) * speed * ease, z = (float) Math.sin(ang) * speed * ease;
                    float y = 7F - up * 10F * ease + 14F * k * k;
                    float size = 0.42F * (1F - k) + 0.08F;
                    m.load(0);
                    m.p.translate(x, y, z);
                    m.box(i % 4 == 0 ? shade(a, 1.4F) : a, -size, -size, -size, size, size, size);
                }
            }
            case 3 -> { // Orbiting Amethyst Runes: four runes circling your waist, always facing out
                for (int i = 0; i < 4; i++) {
                    float ang = t * 0.045F + i * (float) (Math.PI / 2);
                    m.load(0);
                    m.p.translate((float) Math.cos(ang) * 9.5F, 10F + (float) Math.sin(t * 0.08F + i * 1.7F) * 1.4F, (float) Math.sin(ang) * 9.5F);
                    m.p.rotate(Q.rotationY(-ang + (float) Math.PI / 2F));
                    String[] rune = RUNES[i];
                    float cell = 0.55F;
                    int col = i % 2 == 0 ? c : a;
                    for (int r = 0; r < 5; r++) for (int q = 0; q < 5; q++) {
                        if (rune[r].charAt(q) != '#') continue;
                        float x0 = (q - 2.5F) * cell, y0 = (r - 2.5F) * cell;
                        m.box(col, x0, y0, -0.12F, x0 + cell, y0 + cell, 0.12F);
                    }
                }
            }
            default -> { // Void Embers: sparks spiralling up round you, easing out as they rise
                for (int i = 0; i < 18; i += LOD) {
                    float k = ((t * 0.012F) + i / 18F) % 1F;
                    float ease = 1F - (1F - k) * (1F - k);
                    float ang = i * 2.39F + ease * 5F, r = 7F - ease * 2.5F;
                    float size = 0.55F * (1F - k) + 0.12F;
                    m.load(0);
                    m.p.translate((float) Math.cos(ang) * r, 24F - ease * 34F, (float) Math.sin(ang) * r);
                    m.box(i % 3 == 0 ? a : c, -size, -size, -size, size, size, size);
                }
            }
        }
        m.load(0);
    }

    // ---- Abyssal Wings (on the back; Seraph = feathers, Fallen = torn membrane with crimson veins). Local u goes outwards, v down.
    private static final float[][] SERAPH_ARM = {{0F, -0.6F}, {7.2F, -5.8F}, {7.6F, -4.6F}, {0F, 0.8F}};
    private static final float[] FEATHERS = {3.5F, 4.5F, 5.5F, 6.2F, 6.5F, 6.0F};
    private static final float[][] FALLEN_BONE = {{0F, -0.4F}, {7.5F, -6.4F}, {8.0F, -5.6F}, {0F, 0.6F}};
    private static final float[][] CLAW = {{7.3F, -6.0F}, {8.3F, -6.2F}, {8.4F, -8.0F}};
    private static final float[] WRIST = {7.7F, -5.9F};
    private static final float[][] FINGERS = {{9.6F, 1.6F}, {6.5F, 3.5F}, {3.5F, 4.5F}};

    private static final float[][][] FEATHER_SHAPES = new float[6][][];
    private static float[][] feather(int k) {
        if (FEATHER_SHAPES[k] == null) FEATHER_SHAPES[k] = featherShape(k);
        return FEATHER_SHAPES[k];
    }
    private static float[][] featherShape(int k) {
        float t = k / 5F, ax = 0.6F + 6.6F * t, ay = 0.3F - 5.3F * t, l = FEATHERS[k];
        float dx = 0.287F, dy = 0.958F;
        return new float[][]{{ax - 0.75F, ay}, {ax + 0.75F, ay}, {ax + 0.75F + dx * l * 0.85F, ay + dy * l * 0.85F}, {ax + dx * l, ay + dy * l}, {ax - 0.75F + dx * l * 0.85F, ay + dy * l * 0.85F}};
    }

    private static float[][] bone(float[] a, float[] b, float w0, float w1) {
        float l = (float) Math.hypot(b[0] - a[0], b[1] - a[1]), px = -(b[1] - a[1]) / l, py = (b[0] - a[0]) / l;
        float[][] o = BONE_OUT;
        o[0][0] = a[0] + px * w0; o[0][1] = a[1] + py * w0; o[1][0] = b[0] + px * w1; o[1][1] = b[1] + py * w1;
        o[2][0] = b[0] - px * w1; o[2][1] = b[1] - py * w1; o[3][0] = a[0] - px * w0; o[3][1] = a[1] - py * w0;
        return o;
    }
    private static final float[][] BONE_OUT = new float[4][2];
    private static final float[][][] MIRROR_OUT = new float[9][][];
    private static final float[][] MEMBRANE_A = {{0F, 0.6F}, WRIST, FINGERS[2]}, MEMBRANE_B = {WRIST, FINGERS[1], FINGERS[2]}, MEMBRANE_C = {WRIST, FINGERS[0], FINGERS[1]};

    private static float[][] mirror(float[][] poly, int s) {
        int n = poly.length;
        if (MIRROR_OUT[n] == null) MIRROR_OUT[n] = new float[n][2];
        float[][] out = MIRROR_OUT[n];
        for (int i = 0; i < n; i++) { out[i][0] = s * poly[i][0]; out[i][1] = poly[i][1]; }
        return out;
    }

    // ---- Voxel accessories (shared/accessories/*.json): the studio's accessory() draws the same cubes
    private static void rot(Mesh m, int axis, float rad) {
        m.p.rotate(axis == 0 ? Q.rotationX(rad) : axis == 1 ? Q.rotationY(rad) : Q.rotationZ(rad));
    }

    private static void accessory(Mesh m, Mesh glow, Accessories.Mesh mesh, Cosmetics.Part p, float t) {
        if (mesh.swayAxis() >= 0 && mesh.swayRad() != 0) {
            float a = mesh.swayRad() * (float) Math.sin(t * mesh.swaySpeed());
            m.p.translate(mesh.sx(), mesh.sy(), mesh.sz());
            rot(m, mesh.swayAxis(), a);
            m.p.translate(-mesh.sx(), -mesh.sy(), -mesh.sz());
        }
        m.save(2);
        for (Accessories.Cube c : mesh.cubes()) {
            int col = c.colorKind() == 0 ? p.color() : c.colorKind() == 1 ? p.second() : c.rgb();
            if (c.shade() != 1F) col = shade(col, c.shade());
            Mesh into = m;
            if (c.glow()) { col = glowc(col, p.glow()); glow.from(m, 2); into = glow; }
            if (c.rotAxis() >= 0) {
                into.p.translate(c.ox(), c.oy(), c.oz());
                rot(into, c.rotAxis(), c.rotRad());
                into.p.translate(-c.ox(), -c.oy(), -c.oz());
            }
            into.box(col, c.x0(), c.y0(), c.z0(), c.x1(), c.y1(), c.z1());
            m.load(2);
        }
    }

    private static void wings(Mesh m, Mesh glow, int color, float g, boolean fallen, float t) {
        int vein = glowc(SCAR, g);
        float flap = fallen ? (float) Math.sin(t * 0.09F) * 0.12F : (float) Math.sin(t * 0.12F) * 0.15F;
        for (int s = -1; s <= 1; s += 2) {
            m.save(1);
            m.p.translate(s * 1.5F, 2.5F, 2.1F);
            m.p.rotate(Q.rotationY(-s * (0.4F + flap)));
            m.p.scale(1.5F, 1.5F, 1.5F);
            glow.from(m);
            if (fallen) {
                int mem = shade(color, 0.7F);
                m.slab(mem, mirror(MEMBRANE_A, s), -0.1F, 0.1F);
                m.slab(mem, mirror(MEMBRANE_B, s), -0.1F, 0.1F);
                m.slab(mem, mirror(MEMBRANE_C, s), -0.1F, 0.1F);
                for (float[] f : FINGERS) {
                    m.slab(color, mirror(bone(WRIST, f, 0.3F, 0.15F), s), -0.2F, 0.2F);
                    glow.slab(vein, mirror(bone(WRIST, f, 0.07F, 0.04F), s), -0.22F, 0.22F); // a crimson vein along each finger
                }
                m.slab(color, mirror(FALLEN_BONE, s), -0.25F, 0.25F);
                glow.slab(vein, mirror(CLAW, s), -0.2F, 0.2F);
            } else {
                for (int k = 5; k >= 0; k--) m.slab(k % 2 == 1 ? shade(color, 0.86F) : color, mirror(feather(k), s), -0.2F + k * 0.03F, 0.2F + k * 0.03F);
                m.slab(color, mirror(SERAPH_ARM, s), -0.3F, 0.3F);
                glow.slab(glowc(shade(color, 1.5F), g), mirror(bone(SERAPH_ARM[0], SERAPH_ARM[1], 0.12F, 0.08F), s), -0.32F, 0.32F); // a bright edge
            }
            m.load(1);
        }
    }

    // ---- Rift Cloak: hangs from the shoulders and swings like the vanilla cape, with an edge in your
    // trim colour and, on the back, a glowing rift seam, the Voidscar sigil or a scar.
    private static final String[][] EMBLEMS = {
        {"....X....", "...XX....", "...X.....", "..XX.....", "...XX....", "....X....", "...XX....", "...X.....", "..XX.....", "...X.....", "...XX....", "....X...."}, // rift seam
        {"....X....", "...XXX...", "..XX.XX..", ".XX.X.XX.", "XX..X..XX", ".XX.X.XX.", "..XX.XX..", "...XXX...", "....X...."},                            // the sigil
        {"........X", ".......X.", "......XX.", ".....X...", "....XX...", "...X.....", "..XX.....", ".X.......", "X........"},                           // a scar
        {},
    };

    private static final int CAPE_SLICES = 16;

    private static void capePose(Mesh m, float swingDeg, float sideDeg, float bend, float t) {
        m.bendCape(bend, t);
        m.p.translate(0F, 0F, 2.1F);
        m.p.rotate(Q.rotationX((float) Math.PI / 180F * swingDeg));
        m.p.rotate(Q.rotationZ((float) Math.PI / 180F * sideDeg));
    }

    private static final float[][] SPIKE = {{-0.8F, 0F}, {0.8F, 0F}, {0F, -1F}};
    private static final float[] QA = new float[3], QB = new float[3], QC = new float[3], QD = new float[3];
    private static float[] at(float[] v, float x, float y, float z) { v[0] = x; v[1] = y; v[2] = z; return v; }

    /** Your own picture or GIF on the back of the cape (and, a little darker, on the inside). */
    private static void capePicture(Mesh m, float swingDeg, float sideDeg, int frame, int frames, float bend, float t, int inside) {
        capePose(m, swingDeg, sideDeg, bend, t);
        float v0 = frame / (float) frames, v1 = (frame + 1) / (float) frames;
        // Cut into slices so the picture bends with the cloth. Seen from behind, the picture's
        // left edge is on the player's left (+x).
        for (int i = 0; i < CAPE_SLICES; i++) {
            float ya = 16F * i / CAPE_SLICES, yb = 16F * (i + 1) / CAPE_SLICES;
            float va = v0 + (v1 - v0) * i / CAPE_SLICES, vb = v0 + (v1 - v0) * (i + 1) / CAPE_SLICES;
            m.texQuad(0xFFFFFFFF, at(QA, 5F, ya, 1.02F), at(QB, -5F, ya, 1.02F), at(QC, -5F, yb, 1.02F), at(QD, 5F, yb, 1.02F), 0F, va, 1F, vb, 0F, ya, 0F);
            m.texQuad(inside, at(QA, -4.8F, ya, -0.1F), at(QB, 4.8F, ya, -0.1F), at(QC, 4.8F, yb, -0.1F), at(QD, -4.8F, yb, -0.1F), 0F, va, 1F, vb, 0F, ya, 1F);
        }
    }

    private static void cape(Mesh m, Mesh glow, int color, int trim, float g, int style, float swingDeg, float sideDeg, boolean picture, float bend, float t) {
        capePose(m, swingDeg, sideDeg, bend, t);
        capePose(glow, swingDeg, sideDeg, bend, t);
        m.boxY(color, -5F, 0F, 0F, 5F, 16F, 1F, CAPE_SLICES);
        if (picture) return; // the picture covers the back and the inside
        m.boxY(shade(color, 0.72F), -4.8F, 0.2F, -0.08F, 4.8F, 15.8F, 0F, CAPE_SLICES); // lining
        m.boxY(trim, -5F, 0F, 1F, -4.2F, 16F, 1.1F, CAPE_SLICES);
        m.boxY(trim, 4.2F, 0F, 1F, 5F, 16F, 1.1F, CAPE_SLICES);
        m.box(trim, -5F, 15.2F, 1F, 5F, 16F, 1.1F);
        String[] rows = EMBLEMS[Math.max(0, Math.min(EMBLEMS.length - 1, style))];
        float cell = rows.length == 0 ? 0.75F : Math.min(0.75F, 7.6F / rows[0].length()), top = style == 0 ? 2F : 4.5F;
        int seam = glowc(trim, g * (1.05F + 0.2F * (float) Math.sin(t * 0.1F)));
        for (int r = 0; r < rows.length; r++) {
            String row = rows[r];
            for (int i = 0; i < row.length(); ) {
                if (row.charAt(i) != 'X') { i++; continue; }
                int j = i;
                while (j < row.length() && row.charAt(j) == 'X') j++;
                glow.box(seam, (i - row.length() / 2F) * cell, top + r * cell, 1F, (j - row.length() / 2F) * cell, top + (r + 1) * cell, 1.12F); // glows in the dark
                i = j;
            }
        }
    }

    /** f < 1 darkens, f > 1 mixes towards white. */
    static int shade(int argb, float f) {
        return (argb & 0xFF000000) | (sh((argb >> 16) & 255, f) << 16) | (sh((argb >> 8) & 255, f) << 8) | sh(argb & 255, f);
    }
    private static int sh(int c, float f) { return Math.max(0, Math.min(255, Math.round(f >= 1 ? c + (255 - c) * (f - 1) : c * f))); }

    // ------------------------------------------------------------------ geometry helper
    /** Writes coloured quads in model pixels. Normals always face away from the shape's middle. */
    static final class Mesh {
        PoseStack.Pose p;
        private VertexConsumer vc;
        private int light;
        private int overlay;
        private float[] bendBufY = new float[34], bendBufZ = new float[34], bendBufTh = new float[34], bendBufCos = new float[34], bendBufSin = new float[34];

        // Meshes are reused (render thread only): a geometry callback uses slot 0 and slot 1 at most at once.
        private static final Mesh[] POOL = new Mesh[3];
        static Mesh get(int slot, PoseStack.Pose base, VertexConsumer vc, int light, int overlay) {
            Mesh m = POOL[slot];
            if (m == null) { m = new Mesh(base, vc, light, overlay); POOL[slot] = m; return m; }
            m.p.pose().set(base.pose());
            m.p.normal().set(base.normal());
            m.p.scale(1F / 16F, 1F / 16F, 1F / 16F);
            m.vc = vc; m.light = light; m.overlay = overlay;
            m.bendY = null; m.bendZ = null; m.bendTh = null; m.bendCos = null; m.bendSin = null;
            return m;
        }

        // Optional cloth bend (used by the cape): local y runs down the cloth, and the cloth curls
        // backwards more and more towards the bottom, with a soft ripple travelling down it.
        private float[] bendY, bendZ, bendTh, bendCos, bendSin;
        private static final float BEND_STEP = 0.5F;

        void bendCape(float amount, float t) {
            int n = 34;
            bendY = bendBufY; bendZ = bendBufZ; bendTh = bendBufTh; bendCos = bendBufCos; bendSin = bendBufSin;
            java.util.Arrays.fill(bendY, 0F); java.util.Arrays.fill(bendZ, 0F);
            for (int k = 0; k < n; k++) {
                float y = k * BEND_STEP, f = Math.min(1F, y / 16F);
                bendTh[k] = amount * f * f + 0.06F * f * (float) Math.sin(t * 0.15F - y * 0.45F);
                bendCos[k] = (float) Math.cos(bendTh[k]);
                bendSin[k] = (float) Math.sin(bendTh[k]);
                if (k > 0) {
                    float mid = (bendTh[k] + bendTh[k - 1]) / 2F;
                    bendY[k] = bendY[k - 1] + BEND_STEP * (float) Math.cos(mid);
                    bendZ[k] = bendZ[k - 1] + BEND_STEP * (float) Math.sin(mid);
                }
            }
        }

        /** A box cut into n slices down its height, so it can bend. */
        void boxY(int color, float x0, float y0, float z0, float x1, float y1, float z1, int n) {
            n = Math.max(2, n / LOD); // fewer slices far away
            for (int i = 0; i < n; i++) box(color, x0, y0 + (y1 - y0) * i / n, z0, x1, y0 + (y1 - y0) * (i + 1) / n, z1);
        }

        // Everything below runs on the render thread only, so these are shared scratch space.
        private static final float[][] C = new float[8][3];
        private static final float[][] SLAB_F = new float[16][3], SLAB_K = new float[16][3];
        private static float[] set(float[] v, float x, float y, float z) { v[0] = x; v[1] = y; v[2] = z; return v; }
        private final PoseStack.Pose[] slots = new PoseStack.Pose[3];

        /** Remembers the current pose in slot k (0 or 1). */
        void save(int k) {
            if (slots[k] == null) slots[k] = p.copy();
            else { slots[k].pose().set(p.pose()); slots[k].normal().set(p.normal()); }
        }
        /** Goes back to the pose saved in slot k. */
        void load(int k) { p.pose().set(slots[k].pose()); p.normal().set(slots[k].normal()); }
        /** Takes the other mesh's current pose. */
        void from(Mesh o) { p.pose().set(o.p.pose()); p.normal().set(o.p.normal()); }
        /** Takes the pose the other mesh saved in slot k. */
        void from(Mesh o, int k) { p.pose().set(o.slots[k].pose()); p.normal().set(o.slots[k].normal()); }

        Mesh(PoseStack.Pose base, VertexConsumer vc, int light, int overlay) {
            this.p = base.copy();
            this.p.scale(1F / 16F, 1F / 16F, 1F / 16F);
            this.vc = vc;
            this.light = light;
            this.overlay = overlay;
        }

        void box(int color, float x0, float y0, float z0, float x1, float y1, float z1) {
            // axis-aligned: the normals and texture spans are known, so no cross products or square roots
            float lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1), lz = Math.min(z0, z1), hz = Math.max(z0, z1);
            float cx = (lx + hx) / 2, cy = (ly + hy) / 2, cz = (lz + hz) / 2;
            float[] a = set(C[0], x0, y0, z0), b = set(C[1], x1, y0, z0), c = set(C[2], x1, y1, z0), d = set(C[3], x0, y1, z0);
            float[] e = set(C[4], x0, y0, z1), f = set(C[5], x1, y0, z1), g = set(C[6], x1, y1, z1), h = set(C[7], x0, y1, z1);
            float sx = Math.signum(x1 - x0), sy = Math.signum(y1 - y0), sz = Math.signum(z1 - z0);
            boolean wx = hx > lx, wy = hy > ly, wz = hz > lz;
            if (wx && wy) { face(color, a, b, c, d, 0, 0, -sz, 0, 1, lx, hx, ly, hy, cx, cy, z0); face(color, e, h, g, f, 0, 0, sz, 0, 1, lx, hx, ly, hy, cx, cy, z1); }
            if (wx && wz) { face(color, a, e, f, b, 0, -sy, 0, 0, 2, lx, hx, lz, hz, cx, y0, cz); face(color, d, c, g, h, 0, sy, 0, 0, 2, lx, hx, lz, hz, cx, y1, cz); }
            if (wy && wz) { face(color, a, d, h, e, -sx, 0, 0, 2, 1, lz, hz, ly, hy, x0, cy, cz); face(color, b, f, g, c, sx, 0, 0, 2, 1, lz, hz, ly, hy, x1, cy, cz); }
        }

        /** One face of a box: grain texture placed like quad() does, from a cheap hash of where it is. */
        private void face(int color, float[] a, float[] b, float[] c, float[] d, float nx, float ny, float nz,
                          int i1, int i2, float lo1, float hi1, float lo2, float hi2, float px, float py, float pz) {
            if (CULL && bendTh == null) {
                // camera-relative world space: the camera is at the origin, so a face whose normal points
                // the same way as the line from the camera to it can't be seen
                org.joml.Matrix4f m = p.pose();
                float wx = m.m00() * px + m.m10() * py + m.m20() * pz + m.m30();
                float wy = m.m01() * px + m.m11() * py + m.m21() * pz + m.m31();
                float wz = m.m02() * px + m.m12() * py + m.m22() * pz + m.m32();
                float qx = m.m00() * nx + m.m10() * ny + m.m20() * nz;
                float qy = m.m01() * nx + m.m11() * ny + m.m21() * nz;
                float qz = m.m02() * nx + m.m12() * ny + m.m22() * nz;
                if (wx * qx + wy * qy + wz * qz > 0) return;
            }
            final float k = 1F / 32F;
            float span1 = Math.min(1F, (hi1 - lo1) * k), span2 = Math.min(1F, (hi2 - lo2) * k);
            float hsh = hash01(px, py, pz);
            float s1 = hsh * (1F - span1), s2 = frac(hsh * 7.13F) * (1F - span2);
            float d1 = hi1 > lo1 ? span1 / (hi1 - lo1) : 0F, d2 = hi2 > lo2 ? span2 / (hi2 - lo2) : 0F;
            vertex(a, color, s1 + (a[i1] - lo1) * d1, s2 + (a[i2] - lo2) * d2, nx, ny, nz);
            vertex(b, color, s1 + (b[i1] - lo1) * d1, s2 + (b[i2] - lo2) * d2, nx, ny, nz);
            vertex(c, color, s1 + (c[i1] - lo1) * d1, s2 + (c[i2] - lo2) * d2, nx, ny, nz);
            vertex(d, color, s1 + (d[i1] - lo1) * d1, s2 + (d[i2] - lo2) * d2, nx, ny, nz);
        }

        private static float frac(float v) { return v - (float) Math.floor(v); }
        /** 0..1 from a position, with integer maths only (was a sine hash per face). */
        private static float hash01(float x, float y, float z) {
            int hb = Float.floatToRawIntBits(x) * 73856093 ^ Float.floatToRawIntBits(y) * 19349663 ^ Float.floatToRawIntBits(z) * 83492791;
            hb ^= hb >>> 15; hb *= 0x2C1B3C6D; hb ^= hb >>> 12;
            return (hb >>> 8) / 16777216F;
        }

        /** A triangle (in x/y) pushed out between z0 and z1. */
        void prism(int color, float[][] t, float z0, float z1) {
            slab(color, t, z0, z1);
        }

        /** A flat convex shape (in x/y) with thickness between z0 and z1. */
        void slab(int color, float[][] poly, float z0, float z1) {
            int n = poly.length;
            float cx = 0, cy = 0, cz = (z0 + z1) / 2;
            for (float[] q : poly) { cx += q[0] / n; cy += q[1] / n; }
            float[][] f = SLAB_F, k = SLAB_K;
            for (int i = 0; i < n; i++) { set(f[i], poly[i][0], poly[i][1], z0); set(k[i], poly[i][0], poly[i][1], z1); }
            for (int i = 1; i + 1 < n; i++) {
                quad(color, f[0], f[i], f[i + 1], f[i + 1], cx, cy, cz);
                quad(color, k[0], k[i + 1], k[i], k[i], cx, cy, cz);
            }
            for (int i = 0; i < n; i++) {
                int j = (i + 1) % n;
                quad(color, f[i], k[i], k[j], f[j], cx, cy, cz);
            }
        }

        /** A flat triangle at z, facing away from insideZ. */
        private static final float[][] TRI = new float[3][3];
        void flatTri(int color, float[][] t, float z, float insideZ) {
            float[] a = set(TRI[0], t[0][0], t[0][1], z), b = set(TRI[1], t[1][0], t[1][1], z), c = set(TRI[2], t[2][0], t[2][1], z);
            quad(color, a, b, c, c, (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, insideZ);
        }

        void quad(int color, float[] a, float[] b, float[] c, float[] d, float ix, float iy, float iz) {
            float ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
            float vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
            float nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (len < 1e-6F) return;
            nx /= len; ny /= len; nz /= len;
            float mx = (a[0] + b[0] + c[0] + d[0]) / 4 - ix, my = (a[1] + b[1] + c[1] + d[1]) / 4 - iy, mz = (a[2] + b[2] + c[2] + d[2]) / 4 - iz;
            if (mx * nx + my * ny + mz * nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
            // Map the soft grain texture across the face (1 texture pixel = half a model pixel),
            // starting at a spot picked from the face's position so neighbours don't repeat.
            int i1, i2;
            float ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
            if (ax >= ay && ax >= az) { i1 = 2; i2 = 1; } else if (ay >= az) { i1 = 0; i2 = 2; } else { i1 = 0; i2 = 1; }
            float min1 = Math.min(Math.min(a[i1], b[i1]), Math.min(c[i1], d[i1])), max1 = Math.max(Math.max(a[i1], b[i1]), Math.max(c[i1], d[i1]));
            float min2 = Math.min(Math.min(a[i2], b[i2]), Math.min(c[i2], d[i2])), max2 = Math.max(Math.max(a[i2], b[i2]), Math.max(c[i2], d[i2]));
            float k = 1F / 32F;
            float span1 = Math.min(1F, (max1 - min1) * k), span2 = Math.min(1F, (max2 - min2) * k);
            float h = hash01(mx + ix, my + iy, mz + iz);
            float s1 = h * (1F - span1), s2 = frac(h * 7.13F) * (1F - span2);
            float d1 = max1 > min1 ? span1 / (max1 - min1) : 0F, d2 = max2 > min2 ? span2 / (max2 - min2) : 0F;
            vertex(a, color, s1 + (a[i1] - min1) * d1, s2 + (a[i2] - min2) * d2, nx, ny, nz);
            vertex(b, color, s1 + (b[i1] - min1) * d1, s2 + (b[i2] - min2) * d2, nx, ny, nz);
            vertex(c, color, s1 + (c[i1] - min1) * d1, s2 + (c[i2] - min2) * d2, nx, ny, nz);
            vertex(d, color, s1 + (d[i1] - min1) * d1, s2 + (d[i2] - min2) * d2, nx, ny, nz);
        }

        /** A quad with its own texture corners: a→(u0,v0), b→(u1,v0), c→(u1,v1), d→(u0,v1). */
        void texQuad(int color, float[] a, float[] b, float[] c, float[] d, float u0, float v0, float u1, float v1, float ix, float iy, float iz) {
            float ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
            float vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
            float nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (len < 1e-6F) return;
            nx /= len; ny /= len; nz /= len;
            float mx = (a[0] + c[0]) / 2 - ix, my = (a[1] + c[1]) / 2 - iy, mz = (a[2] + c[2]) / 2 - iz;
            if (mx * nx + my * ny + mz * nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
            vertex(a, color, u0, v0, nx, ny, nz);
            vertex(b, color, u1, v0, nx, ny, nz);
            vertex(c, color, u1, v1, nx, ny, nz);
            vertex(d, color, u0, v1, nx, ny, nz);
        }

        private void vertex(float[] v, int color, float u, float w, float nx, float ny, float nz) {
            float x = v[0], y = v[1], z = v[2];
            if (bendTh != null) {
                float k = Math.max(0F, Math.min(bendTh.length - 1.001F, y / BEND_STEP));
                int i = (int) k;
                float f = k - i;
                // the angle changes little per step: blend the step's cos/sin instead of computing them per vertex
                float cy = bendY[i] + (bendY[i + 1] - bendY[i]) * f, cz = bendZ[i] + (bendZ[i + 1] - bendZ[i]) * f;
                float c = bendCos[i] + (bendCos[i + 1] - bendCos[i]) * f, sn = bendSin[i] + (bendSin[i + 1] - bendSin[i]) * f;
                y = cy - z * sn;
                z = cz + z * c;
                float ny2 = ny * c - nz * sn, nz2 = ny * sn + nz * c;
                ny = ny2; nz = nz2;
            }
            vc.addVertex(p, x, y, z).setColor(color).setUv(u, w).setOverlay(overlay).setLight(light).setNormal(p, nx, ny, nz);
            if (Perf.ON) Perf.verts++;
        }
    }
}
