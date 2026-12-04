package net.voidscar.client;

import com.mojang.blaze3d.ProjectionType;
import com.mojang.blaze3d.buffers.GpuBufferSlice;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.ByteBufferBuilder;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.voidscar.client.mixin.GameRendererAccessor;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.BiomeColors;
import net.minecraft.client.renderer.CachedPerspectiveProjectionMatrixBuffer;
import net.minecraft.client.renderer.ItemBlockRenderTypes;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.block.BlockRenderDispatcher;
import net.minecraft.client.renderer.block.ModelBlockRenderer;
import net.minecraft.client.renderer.fog.FogRenderer;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.util.Mth;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.BlockAndTintGetter;
import net.minecraft.world.level.ColorResolver;
import net.minecraft.world.level.LightLayer;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.RenderShape;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.lighting.LevelLightEngine;
import net.minecraft.world.level.material.FluidState;
import org.joml.Matrix4f;
import org.joml.Matrix4fStack;
import org.joml.Vector3f;

import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * The live main menu: instead of the spinning panorama, a floating shard of obsidian turns slowly
 * in the void behind the menu. Real blocks (with your resource pack): a crying-obsidian frame
 * holding a live rift, void flora that grows when you ask it to, rift motes streaming up from the
 * tear, a soul lantern, and a scar of light torn across the sky, under your Sky style's colours.
 * Other menus (Options, Multiplayer...) show it blurred.
 * It's drawn where the game draws its panorama, so if anything ever goes wrong it quietly falls
 * back to the panorama.
 */
public final class TitleScene {
    private TitleScene() {}

    static final String[] TIMES = {"night", "sunset", "morning", "day", "real time"};
    /** The island's flora (the setting is still called "trees"). */
    static final String[] TREES = {"amethyst", "chorus", "crimson", "warped", "mixed"};
    static final String[] CAMERAS = {"orbit", "sway", "still"};
    private static final int N = 16;
    private static final BlockState AIR = Blocks.AIR.defaultBlockState();

    private static BlockState[] blocks;           // the island, x/y/z in 0..15
    private static List<BlockPos> tree;           // the trees, in the order they grow
    private static java.util.Map<BlockPos, Integer> treeOrder = new java.util.HashMap<>();
    private static String builtTrees = null;      // which trees the island was built with
    private static final List<BlockPos> LANTERNS = new ArrayList<>();
    private static final List<BlockPos> RIFT = new ArrayList<>();    // the portal blocks: they glow violet
    private static long growStart = 0;            // when the tree started growing (0 = fully grown)
    private static boolean failed = false;        // something went wrong once: use the panorama
    private static long start = System.nanoTime();
    private static float shownSun = Float.NaN, shownWarm = 0;

    private static CachedPerspectiveProjectionMatrixBuffer projection;
    private static MultiBufferSource.BufferSource buffers;

    static boolean on() { return !failed && Hud.optBool("client", "liveMenu"); }

    /** Which side of the screen the island sits on: -1 left, 1 right (away from the Voidscar menu). */
    static int side = -1;

    /** Regrows the trees from saplings (the little seedling button). */
    static void grow() {
        growStart = System.nanoTime();
        VoidscarClient.LOG.info("[Voidscar] The menu's trees are growing again");
    }

    static String time() { return Hud.optStr("client", "menuTime"); }
    static String trees() { return Hud.optStr("client", "menuTrees"); }
    static String camera() { return Hud.optStr("client", "menuCamera"); }
    static void setTime(String t) { Hud.setOpt("client", "menuTime", t); }
    static void setCamera(String c) { Hud.setOpt("client", "menuCamera", c); }
    /** New trees: the island is rebuilt with them on the next frame, and they grow in. */
    static void setTrees(String t) { if (!t.equals(trees())) Hud.setOpt("client", "menuTrees", t); }

    /** Next time of day (the sun / moon button), and the name to show. */
    static String nextTime() {
        String cur = Hud.optStr("client", "menuTime");
        int i = 0;
        for (int j = 0; j < TIMES.length; j++) if (TIMES[j].equals(cur)) i = j;
        String next = TIMES[(i + 1) % TIMES.length];
        Hud.setOpt("client", "menuTime", next);
        return next;
    }

    // ------------------------------------------------------------------ drawing

    /** Draws the scene where the panorama would go. Returns false to let the panorama draw instead. */
    public static boolean render(GuiGraphics g, int w, int h) {
        if (!on()) return false;
        Minecraft mc = Minecraft.getInstance();
        try {
            String want = trees();
            if (blocks == null || !want.equals(builtTrees)) {
                boolean regrow = builtTrees != null;
                build(want);
                if (regrow) grow();
            }
            if (projection == null) projection = new CachedPerspectiveProjectionMatrixBuffer("Voidscar menu scene", 0.05F, 600F);
            if (buffers == null) buffers = MultiBufferSource.immediate(new ByteBufferBuilder(1 << 21));
            draw(mc);
            // a soft darkening at the top and bottom so the logo and the menu read well
            g.fillGradient(0, 0, w, h / 4, 0x44000000, 0x00000000);
            g.fillGradient(0, h - h / 4, w, h, 0x00000000, 0x55000000);
            return true;
        } catch (Throwable t) {
            failed = true;
            VoidscarClient.LOG.warn("[Voidscar] The live main menu couldn't draw, using the panorama instead: {}", t.toString());
            return false;
        }
    }

    private static void draw(Minecraft mc) {
        float secs = (System.nanoTime() - start) / 1e9F;
        // ---- time of day: the sun's height (1 noon, -1 midnight) and how warm the light is
        float[] want = timeOfDay();
        if (Float.isNaN(shownSun)) { shownSun = want[0]; shownWarm = want[1]; }
        shownSun = Anim.on() ? Mth.lerp(0.04F, shownSun, want[0]) : want[0];
        shownWarm = Anim.on() ? Mth.lerp(0.04F, shownWarm, want[1]) : want[1];
        float day = Sky.smooth(-0.22F, 0.28F, shownSun);
        Sky.Style style = Sky.style();

        // ---- camera: a slow orbit around the island, a little above it. The camera looks past the
        // island so it sits to one side of the screen and a little low, clear of the menu buttons.
        var win = mc.getWindow();
        float aspect = win.getWidth() / (float) Math.max(1, win.getHeight());
        float orbit = cameraAngle(secs);
        float dist = 36F, elev = 0.3F;
        float halfH = dist * (float) Math.tan(Math.toRadians(25)), halfW = halfH * aspect;
        Vector3f center = new Vector3f(8F, 8F, 8F);
        Vector3f eye = new Vector3f(8F + Mth.sin(orbit) * dist * Mth.cos(elev), 8F + dist * Mth.sin(elev), 8F + Mth.cos(orbit) * dist * Mth.cos(elev));
        Vector3f fwd = new Vector3f(center).sub(eye).normalize();
        Vector3f right = new Vector3f(fwd).cross(0, 1, 0).normalize();
        Vector3f target = new Vector3f(center)
            .add(new Vector3f(right).mul(-side * halfW * 0.5F))   // island at about a quarter of the width from its side
            .add(0, halfH * 0.22F, 0);                            // and a little below the middle
        Matrix4f view = new Matrix4f().lookAt(eye, target, new Vector3f(0, 1, 0));

        GpuBufferSlice oldFog = RenderSystem.getShaderFog();
        RenderSystem.backupProjectionMatrix();
        Matrix4fStack mv = RenderSystem.getModelViewStack();
        mv.pushMatrix();
        try {
            RenderSystem.setProjectionMatrix(projection.getBuffer(win.getWidth(), win.getHeight(), 50F), ProjectionType.PERSPECTIVE);
            RenderSystem.setShaderFog(((GameRendererAccessor) mc.gameRenderer).voidscar$fogRenderer().getBuffer(FogRenderer.FogMode.NONE));
            mv.set(view);
            var depth = mc.getMainRenderTarget().getDepthTexture();
            if (depth != null) RenderSystem.getDevice().createCommandEncoder().clearDepthTexture(depth, 1.0);
            PoseStack ps = new PoseStack();
            Matrix4f m = ps.last().pose();

            sky(m, eye, style, day, shownWarm, secs);
            clouds(m, style, day, shownWarm, secs);
            buffers.endBatch();
            island(mc, ps, style, day, shownWarm);
            riftMotes(m, eye, day, secs);
            buffers.endBatch();
            if (depth != null) RenderSystem.getDevice().createCommandEncoder().clearDepthTexture(depth, 1.0);
        } finally {
            mv.popMatrix();
            RenderSystem.restoreProjectionMatrix();
            RenderSystem.setShaderFog(oldFog);
        }
    }

    private static float camAngle = 0.6F, swayFrom = 0.6F, swayStartSecs = -1, lastSecs = -1;
    private static String lastCamera = null;

    /** Orbit: a slow circle. Sway: gently back and forth from where it is. Still: stays where it is. */
    private static float cameraAngle(float secs) {
        float dt = lastSecs < 0 ? 0 : Math.min(0.1F, Math.max(0, secs - lastSecs));
        lastSecs = secs;
        if (!Anim.on()) return camAngle;
        String mode = camera();
        if (!mode.equals(lastCamera)) { lastCamera = mode; swayFrom = camAngle; swayStartSecs = secs; }
        switch (mode) {
            case "sway" -> {
                float target = swayFrom + Mth.sin((secs - swayStartSecs) * 0.22F) * 0.38F;
                camAngle = Mth.lerp(Math.min(1F, dt * 3F), camAngle, target);
            }
            case "still" -> {}
            default -> camAngle += dt * 0.045F;
        }
        return camAngle;
    }

    /** {sun height, warmth} for the chosen time (or the real clock). */
    private static float[] timeOfDay() {
        String t = Hud.optStr("client", "menuTime");
        if (t.equals("real time")) {
            int hr = LocalTime.now().getHour();
            t = hr >= 5 && hr < 9 ? "morning" : hr >= 9 && hr < 17 ? "day" : hr >= 17 && hr < 20 ? "sunset" : "night";
        }
        return switch (t) {
            case "morning" -> new float[] {0.22F, 0.65F};
            case "sunset" -> new float[] {0.03F, 1F};
            case "night" -> new float[] {-0.85F, 0F};
            default -> new float[] {1F, 0F};
        };
    }

    // ------------------------------------------------------------------ sky

    private static final Vector3f SUN_DIR = new Vector3f(-0.85F, 0F, -0.53F).normalize(); // where the sun sets

    private static void sky(Matrix4f m, Vector3f eye, Sky.Style s, float day, float warm, float secs) {
        int top = Sky.mix(s.nightTop(), s.dayTop(), day), hor = Sky.mix(s.nightHorizon(), s.dayHorizon(), day);
        hor = Sky.mix(hor, s.glow(), warm * 0.35F);
        VertexConsumer vc = buffers.getBuffer(RenderTypes.debugQuads());
        int lon = 32;
        float[] lats = {-90, -30, -8, 0, 6, 14, 26, 42, 62, 90};
        float r = 300;
        for (int i = 0; i + 1 < lats.length; i++) {
            for (int j = 0; j < lon; j++) {
                float a0 = (float) (Math.PI * 2 * j / lon), a1 = (float) (Math.PI * 2 * (j + 1) / lon);
                float b0 = lats[i] * Mth.DEG_TO_RAD, b1 = lats[i + 1] * Mth.DEG_TO_RAD;
                skyVertex(vc, m, eye, r, a0, b0, top, hor, s.glow(), warm);
                skyVertex(vc, m, eye, r, a1, b0, top, hor, s.glow(), warm);
                skyVertex(vc, m, eye, r, a1, b1, top, hor, s.glow(), warm);
                skyVertex(vc, m, eye, r, a0, b1, top, hor, s.glow(), warm);
            }
        }
        buffers.endBatch();
        // stars, the moon and the sun glow: added light
        vc = buffers.getBuffer(RenderTypes.lightning());
        float night = 1F - day;
        if (night > 0.02F) {
            Random rnd = new Random(42);
            for (int i = 0; i < 220; i++) {
                float az = rnd.nextFloat() * Mth.TWO_PI, el = (float) Math.asin(0.08 + rnd.nextFloat() * 0.92);
                float tw = 0.55F + 0.45F * Mth.sin(secs * (1.2F + rnd.nextFloat() * 2F) + i);
                float size = 0.5F + rnd.nextFloat() * 0.7F;
                glow(vc, m, eye, dirOf(az, el), 280, size, 255, 250, 240, Math.round(220 * night * tw), false);
            }
            Vector3f moon = new Vector3f(SUN_DIR).negate().mul(1, 0, 1).normalize().mul(Mth.cos(0.7F)).add(0, Mth.sin(0.7F), 0);
            glow(vc, m, eye, moon, 260, 26, 200, 190, 255, Math.round(70 * night), true);
            glow(vc, m, eye, moon, 260, 7, 255, 248, 236, Math.round(255 * night), true);
        }
        float sunH = Mth.clamp(0.08F + day * 0.6F, 0F, 1F);
        if (day > 0.05F) {
            Vector3f sun = new Vector3f(SUN_DIR).mul(Mth.sqrt(1 - sunH * sunH)).add(0, sunH, 0);
            int gr = (s.glow() >> 16) & 255, gg = (s.glow() >> 8) & 255, gb = s.glow() & 255;
            glow(vc, m, eye, sun, 260, 60, gr, gg, gb, Math.round(90 * day * (0.4F + warm)), true);
            glow(vc, m, eye, sun, 260, 14, 255, 250, 235, Math.round(255 * day), true);
        }
        skyScar(vc, m, eye, s, secs);
    }

    /**
     * The scar: a jagged tear of light across the upper sky. A wide violet haze, a crimson edge
     * and a hot white core along a fixed zigzag, breathing slowly.
     */
    private static void skyScar(VertexConsumer vc, Matrix4f m, Vector3f eye, Sky.Style s, float secs) {
        float breathe = Anim.on() ? 0.78F + 0.22F * Mth.sin(secs * 0.9F) : 1F;
        int gr = (s.glow() >> 16) & 255, gg = (s.glow() >> 8) & 255, gb = s.glow() & 255;
        // two tears on opposite sides of the sky, so one is in view wherever the camera turns
        for (int tear = 0; tear < 2; tear++) {
        Random rnd = new Random(1313 + tear * 7);
        int steps = 46;
        float az0 = 0.35F + tear * Mth.PI, az1 = 2.25F + tear * Mth.PI;
        float el = tear == 0 ? 0.42F : 0.5F, jag = 0;
        for (int i = 0; i <= steps; i++) {
            float t = i / (float) steps;
            if (i % 3 == 0) jag = (rnd.nextFloat() - 0.5F) * 0.09F;
            float az = Mth.lerp(t, az0, az1), e = el + Mth.sin(t * 3.1F) * 0.12F + jag;
            float taper = Mth.sin(t * Mth.PI);          // thin at the ends, widest in the middle
            Vector3f d = dirOf(az, e);
            float flick = 0.85F + 0.15F * Mth.sin(secs * 3.3F + i * 1.7F);
            glow(vc, m, eye, d, 270, 16 * taper + 2, 147, 51, 234, Math.round(34 * breathe * taper), true);   // violet haze
            glow(vc, m, eye, d, 270, 4.5F * taper + 0.8F, gr, gg, gb, Math.round(150 * breathe * flick * taper), true); // crimson edge
            glow(vc, m, eye, d, 270, 1.4F * taper + 0.3F, 255, 236, 244, Math.round(235 * breathe * taper), true);     // core
        }
        }
    }

    private static void skyVertex(VertexConsumer vc, Matrix4f m, Vector3f eye, float r, float az, float el, int top, int hor, int glow, float warm) {
        Vector3f d = dirOf(az, el);
        float up = Math.max(0, d.y);
        int c = Sky.mix(hor, top, (float) Math.pow(up, 0.55));
        if (d.y < 0) c = Sky.mix(hor, Sky.mix(hor, 0x000000, 0.35F), Math.min(1, -d.y * 2.5F));
        float toSun = Math.max(0, d.x * SUN_DIR.x + d.z * SUN_DIR.z);
        float sunset = warm * (float) Math.pow(toSun, 3) * (1 - Math.min(1, Math.abs(d.y) * 2.2F));
        c = Sky.mix(c, glow, sunset * 0.8F);
        vc.addVertex(m, eye.x + d.x * r, eye.y + d.y * r, eye.z + d.z * r).setColor((c >> 16) & 255, (c >> 8) & 255, c & 255, 255);
    }

    private static Vector3f dirOf(float az, float el) {
        return new Vector3f(Mth.cos(el) * Mth.cos(az), Mth.sin(el), Mth.cos(el) * Mth.sin(az));
    }

    /** A soft round glow (or a small star) facing the camera, dist away from the eye in direction dir. */
    private static void glow(VertexConsumer vc, Matrix4f m, Vector3f eye, Vector3f dir, float dist, float size, int r, int g, int b, int a, boolean soft) {
        if (a <= 0) return;
        Vector3f c = new Vector3f(dir).normalize().mul(dist).add(eye);
        Vector3f side = new Vector3f(dir).cross(0, 1, 0);
        if (side.lengthSquared() < 1e-4F) side.set(1, 0, 0);
        side.normalize();
        Vector3f up = new Vector3f(side).cross(dir).normalize();
        if (!soft) { quadAt(vc, m, c, side, up, size, r, g, b, a, a); return; }
        // a fan of rings, bright in the middle and clear at the edge
        int seg = 20;
        for (int i = 0; i < seg; i++) {
            float t0 = Mth.TWO_PI * i / seg, t1 = Mth.TWO_PI * (i + 1) / seg;
            Vector3f p0 = new Vector3f(side).mul(Mth.cos(t0) * size).add(new Vector3f(up).mul(Mth.sin(t0) * size)).add(c);
            Vector3f p1 = new Vector3f(side).mul(Mth.cos(t1) * size).add(new Vector3f(up).mul(Mth.sin(t1) * size)).add(c);
            vc.addVertex(m, c.x, c.y, c.z).setColor(r, g, b, a);
            vc.addVertex(m, c.x, c.y, c.z).setColor(r, g, b, a);
            vc.addVertex(m, p1.x, p1.y, p1.z).setColor(r, g, b, 0);
            vc.addVertex(m, p0.x, p0.y, p0.z).setColor(r, g, b, 0);
        }
    }

    private static void quadAt(VertexConsumer vc, Matrix4f m, Vector3f c, Vector3f side, Vector3f up, float size, int r, int g, int b, int a0, int a1) {
        float sx = side.x * size, sy = side.y * size, sz = side.z * size, ux = up.x * size, uy = up.y * size, uz = up.z * size;
        vc.addVertex(m, c.x - sx - ux, c.y - sy - uy, c.z - sz - uz).setColor(r, g, b, a0);
        vc.addVertex(m, c.x + sx - ux, c.y + sy - uy, c.z + sz - uz).setColor(r, g, b, a0);
        vc.addVertex(m, c.x + sx + ux, c.y + sy + uy, c.z + sz + uz).setColor(r, g, b, a1);
        vc.addVertex(m, c.x - sx + ux, c.y - sy + uy, c.z - sz + uz).setColor(r, g, b, a1);
        vc.addVertex(m, c.x - sx + ux, c.y - sy + uy, c.z - sz + uz).setColor(r, g, b, a1);
        vc.addVertex(m, c.x + sx + ux, c.y + sy + uy, c.z + sz + uz).setColor(r, g, b, a1);
        vc.addVertex(m, c.x + sx - ux, c.y + sy - uy, c.z + sz - uz).setColor(r, g, b, a0);
        vc.addVertex(m, c.x - sx - ux, c.y - sy - uy, c.z - sz - uz).setColor(r, g, b, a0);
    }

    // ------------------------------------------------------------------ clouds (blocky, like the game's)

    private static final int[][] CLOUDS = {
        {-30, 24, -20, 7, 4}, {12, 27, -34, 9, 5}, {34, 23, 6, 6, 4}, {-24, 29, 28, 8, 6}, {6, 25, 38, 7, 3}, {-44, 26, -2, 6, 5},
    };

    private static void clouds(Matrix4f m, Sky.Style s, float day, float warm, float secs) {
        VertexConsumer vc = buffers.getBuffer(RenderTypes.debugQuads());
        int c = Sky.mix(s.nightCloud(), s.dayCloud(), day);
        c = Sky.mix(c, s.glow(), warm * 0.3F);
        float drift = Anim.on() ? (secs * 0.6F) % 120F : 0;
        Random rnd = new Random(7);
        for (int[] cl : CLOUDS) {
            float x0 = cl[0] + drift;
            if (x0 > 60) x0 -= 120;
            for (int gx = 0; gx < cl[3]; gx++) for (int gz = 0; gz < cl[4]; gz++) {
                if (rnd.nextFloat() < 0.18F) continue;
                float x = x0 + gx * 4, z = cl[2] + gz * 4, y = cl[1];
                box(vc, m, x, y, z, x + 4, y + 1.5F, z + 4, c, 205);
            }
        }
    }

    private static void box(VertexConsumer vc, Matrix4f m, float x0, float y0, float z0, float x1, float y1, float z1, int c, int a) {
        int top = c, side = Sky.mix(c, 0x000000, 0.12F), bottom = Sky.mix(c, 0x000000, 0.25F);
        face(vc, m, x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1, top, a);
        face(vc, m, x0, y0, z1, x1, y0, z1, x1, y0, z0, x0, y0, z0, bottom, a);
        face(vc, m, x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, side, a);
        face(vc, m, x1, y0, z1, x0, y0, z1, x0, y1, z1, x1, y1, z1, side, a);
        face(vc, m, x0, y0, z1, x0, y0, z0, x0, y1, z0, x0, y1, z1, side, a);
        face(vc, m, x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0, side, a);
    }

    private static void face(VertexConsumer vc, Matrix4f m, float ax, float ay, float az, float bx, float by, float bz,
                             float cx, float cy, float cz, float dx, float dy, float dz, int c, int a) {
        int r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
        vc.addVertex(m, ax, ay, az).setColor(r, g, b, a);
        vc.addVertex(m, bx, by, bz).setColor(r, g, b, a);
        vc.addVertex(m, cx, cy, cz).setColor(r, g, b, a);
        vc.addVertex(m, dx, dy, dz).setColor(r, g, b, a);
    }

    // ------------------------------------------------------------------ the island

    private static void island(Minecraft mc, PoseStack ps, Sky.Style s, float day, float warm) {
        BlockRenderDispatcher br = mc.getBlockRenderer();
        Island level = new Island();
        // light: cool violet in the dark, paler by "day", warmer at sunrise and sunset, plus the glows
        int light = Sky.mix(Sky.mix(0x5A4C9A, 0xD9D2F2, day), s.glow(), warm * 0.25F);
        Tint tint = new Tint(light, 1F - day);
        ModelBlockRenderer.enableCaching();
        try {
            for (int pass = 0; pass < 3; pass++) {
                for (int y = 0; y < N; y++) for (int z = 0; z < N; z++) for (int x = 0; x < N; x++) {
                    BlockState st = level.state(x, y, z);
                    if (st.isAir()) continue;
                    BlockPos pos = new BlockPos(x, y, z);
                    FluidState fl = st.getFluidState();
                    if (!fl.isEmpty()) {
                        if (pass == 2) {
                            tint.inner = buffers.getBuffer(ItemBlockRenderTypes.getMovingBlockRenderType(fl.createLegacyBlock()));
                            br.renderLiquid(pos, level, tint, st, fl);
                        }
                        if (st.getRenderShape() != RenderShape.MODEL) continue;
                    }
                    if (st.getRenderShape() != RenderShape.MODEL) continue;
                    RenderType type = ItemBlockRenderTypes.getMovingBlockRenderType(st);
                    int p = type == RenderTypes.translucentMovingBlock() ? 2 : type == RenderTypes.solidMovingBlock() ? 0 : 1;
                    if (p != pass) continue;
                    tint.inner = buffers.getBuffer(type);
                    ps.pushPose();
                    ps.translate(x, y, z);
                    br.renderBatched(st, pos, level, ps, tint, true, br.getBlockModel(st).collectParts(RandomSource.create(st.getSeed(pos))));
                    ps.popPose();
                }
                buffers.endBatch();
            }
        } finally {
            ModelBlockRenderer.clearCache();
        }
    }

    /** Colours every vertex by the time of day's light, plus the lanterns' warm glow at night. */
    private static final class Tint implements VertexConsumer {
        VertexConsumer inner;
        private final float lr, lg, lb, night;
        private float x, y, z;

        Tint(int light, float night) {
            this.lr = ((light >> 16) & 255) / 255F; this.lg = ((light >> 8) & 255) / 255F; this.lb = (light & 255) / 255F;
            this.night = night;
        }

        private int shade(int r, int g, int b, int a, float px, float py, float pz) {
            float soul = 0, rift = 0;
            for (BlockPos l : LANTERNS) soul += near(l, px, py, pz, 5F);
            for (BlockPos l : RIFT) rift += near(l, px, py, pz, 4.5F) * 0.35F;
            float k = 0.35F + 0.65F * night;           // the glows show a little by day, fully at night
            soul = Math.min(1, soul) * k;
            rift = Math.min(1, rift) * k;
            float fr = Math.min(1, lr + soul * 0.25F + rift * 0.75F);
            float fg = Math.min(1, lg + soul * 0.7F + rift * 0.25F);
            float fb = Math.min(1, lb + soul * 0.95F + rift * 0.95F);
            return (a << 24) | (Math.round(r * fr) << 16) | (Math.round(g * fg) << 8) | Math.round(b * fb);
        }

        private static float near(BlockPos l, float px, float py, float pz, float reach) {
            float dx = px - (l.getX() + 0.5F), dy = py - (l.getY() + 0.5F), dz = pz - (l.getZ() + 0.5F);
            return Math.max(0, 1 - Mth.sqrt(dx * dx + dy * dy + dz * dz) / reach);
        }

        @Override public VertexConsumer addVertex(float x, float y, float z) { this.x = x; this.y = y; this.z = z; inner.addVertex(x, y, z); return this; }
        @Override public VertexConsumer setColor(int r, int g, int b, int a) { inner.setColor(shade(r, g, b, a, x, y, z)); return this; }
        @Override public VertexConsumer setColor(int argb) { inner.setColor(shade((argb >> 16) & 255, (argb >> 8) & 255, argb & 255, (argb >>> 24), x, y, z)); return this; }
        @Override public VertexConsumer setUv(float u, float v) { inner.setUv(u, v); return this; }
        @Override public VertexConsumer setUv1(int u, int v) { inner.setUv1(u, v); return this; }
        @Override public VertexConsumer setUv2(int u, int v) { inner.setUv2(u, v); return this; }
        @Override public VertexConsumer setNormal(float x, float y, float z) { inner.setNormal(x, y, z); return this; }
        @Override public VertexConsumer setLineWidth(float w) { inner.setLineWidth(w); return this; }
        @Override public void addVertex(float x, float y, float z, int color, float u, float v, int overlay, int light, float nx, float ny, float nz) {
            int c = shade((color >> 16) & 255, (color >> 8) & 255, color & 255, color >>> 24, x, y, z);
            inner.addVertex(x, y, z, c, u, v, overlay, light, nx, ny, nz);
        }
    }

    /** The island as a tiny world the block renderer can ask about neighbours, tint and light. */
    private static final class Island implements BlockAndTintGetter {
        private final int grownBlocks;

        Island() {
            float t = growStart == 0 ? 1F : Math.min(1F, (System.nanoTime() - growStart) / 3.2e9F);
            if (t >= 1F) growStart = 0;
            float e = 1 - (1 - t) * (1 - t);
            this.grownBlocks = Math.round(e * tree.size());
        }

        BlockState state(int x, int y, int z) {
            if (x < 0 || y < 0 || z < 0 || x >= N || y >= N || z >= N) return AIR;
            BlockState s = blocks[(y * N + z) * N + x];
            if (growStart != 0 && !s.isAir()) {
                Integer i = treeOrder.get(new BlockPos(x, y, z));
                if (i != null && i >= grownBlocks) return AIR;
            }
            return s;
        }

        @Override public BlockState getBlockState(BlockPos p) { return state(p.getX(), p.getY(), p.getZ()); }
        @Override public FluidState getFluidState(BlockPos p) { return getBlockState(p).getFluidState(); }
        @Override public BlockEntity getBlockEntity(BlockPos p) { return null; }
        @Override public int getHeight() { return N; }
        @Override public int getMinY() { return 0; }
        @Override public float getShade(Direction d, boolean shade) {
            if (!shade) return 1F;
            return switch (d) { case DOWN -> 0.5F; case UP -> 1F; case NORTH, SOUTH -> 0.8F; default -> 0.6F; };
        }
        @Override public LevelLightEngine getLightEngine() { return LevelLightEngine.EMPTY; }
        @Override public int getBrightness(LightLayer layer, BlockPos p) { return layer == LightLayer.SKY ? 15 : getBlockState(p).getLightEmission(); }
        @Override public int getRawBrightness(BlockPos p, int amount) { return Math.max(0, 15 - amount); }
        @Override public int getBlockTint(BlockPos p, ColorResolver r) {
            if (r == BiomeColors.WATER_COLOR_RESOLVER) return 0x7C3AED;
            if (r == BiomeColors.FOLIAGE_COLOR_RESOLVER) return 0x4C3A66;
            return 0x5B4A75; // anything grassy: a dusky violet
        }
    }

    // ------------------------------------------------------------------ rift motes

    /** Rift motes stream up out of the tear and spiral away; dark ash drifts round the island. */
    private static void riftMotes(Matrix4f m, Vector3f eye, float day, float secs) {
        Random rnd = new Random(11);
        float t0 = Anim.on() ? secs : 0;
        VertexConsumer vc = buffers.getBuffer(RenderTypes.debugQuads());
        // ash: small dark flecks falling slowly past the island
        for (int i = 0; i < 26; i++) {
            float sx = 1F + rnd.nextFloat() * 14F, sz = 1F + rnd.nextFloat() * 14F, speed = 0.3F + rnd.nextFloat() * 0.3F, off = rnd.nextFloat() * 22F;
            float t = (t0 * speed + off) % 22F;
            float y = 17F - t;
            float x = sx + Mth.sin(t0 * 0.5F + i) * 0.9F, z = sz + Mth.cos(t0 * 0.4F + i * 1.7F) * 0.7F;
            float a = Mth.clamp(Math.min(t * 1.5F, (22F - t) * 0.5F), 0, 1) * 200;
            float spin = t0 * 1.4F + i;
            Vector3f side = new Vector3f(Mth.cos(spin), 0.3F, Mth.sin(spin)).normalize();
            Vector3f up = new Vector3f(-Mth.sin(spin) * 0.5F, 1, Mth.cos(spin) * 0.5F).normalize();
            int c = i % 3 == 0 ? 0x3A3546 : 0x221F2B;
            quadAt(vc, m, new Vector3f(x, y, z), side, up, 0.07F, (c >> 16) & 255, (c >> 8) & 255, c & 255, Math.round(a), Math.round(a));
        }
        // motes: added light, violet, magenta and crimson
        vc = buffers.getBuffer(RenderTypes.lightning());
        int[][] cols = {{168, 85, 247}, {192, 38, 211}, {244, 63, 94}, {216, 180, 254}};
        float rx = RIFT_X + 1F, ry = RIFT_Y + 1.5F, rz = RIFT_Z + 0.5F;
        float k = 0.55F + 0.45F * (1F - day);
        for (int i = 0; i < 44; i++) {
            float speed = 0.35F + rnd.nextFloat() * 0.45F, off = rnd.nextFloat() * 9F;
            float t = (t0 * speed + off) % 9F;            // 9 blocks up and away, then again from the rift
            float ang = i * 2.39F + t * 0.8F, rad = 0.4F + t * 0.55F;
            float x = rx + Mth.cos(ang) * rad, z = rz + Mth.sin(ang) * rad * 0.7F, y = ry + t * 1.1F;
            float a = Mth.clamp(Math.min(t * 2F, (9F - t) * 0.4F), 0, 1) * k;
            Vector3f to = new Vector3f(eye).sub(x, y, z).normalize();
            Vector3f side = new Vector3f(to).cross(0, 1, 0).normalize(), up = new Vector3f(side).cross(to).normalize();
            int[] c = cols[i % cols.length];
            quadAt(vc, m, new Vector3f(x, y, z), side, up, 0.2F, c[0], c[1], c[2], Math.round(70 * a), Math.round(70 * a));
            quadAt(vc, m, new Vector3f(x, y, z), side, up, 0.06F, 255, 240, 250, Math.round(230 * a), Math.round(230 * a));
        }
    }

    // ------------------------------------------------------------------ building the island

    /** Where the rift stands: a crying-obsidian frame, x RIFT_X..+3, y RIFT_Y..+4, at z RIFT_Z. */
    private static final int RIFT_X = 4, RIFT_Y = 9, RIFT_Z = 6;

    private static void build(String kinds) {
        blocks = new BlockState[N * N * N];
        java.util.Arrays.fill(blocks, AIR);
        Random rnd = new Random(20261204L);
        float c = 7.5F, R = 6.7F;
        int top = 8;
        BlockState obs = Blocks.OBSIDIAN.defaultBlockState(), cry = Blocks.CRYING_OBSIDIAN.defaultBlockState();
        BlockState black = Blocks.BLACKSTONE.defaultBlockState(), polished = Blocks.POLISHED_BLACKSTONE.defaultBlockState();
        BlockState basalt = Blocks.BASALT.defaultBlockState(), deep = Blocks.COBBLED_DEEPSLATE.defaultBlockState();
        for (int z = 0; z < N; z++) for (int x = 0; x < N; x++) {
            float dx = x - c, dz = z - c;
            float d = Mth.sqrt(dx * dx + dz * dz) + (rnd.nextFloat() - 0.5F) * 0.9F;
            if (d > R) continue;
            // a sharp shard underneath: deeper towards the middle, to a jagged point
            int bottom = Math.max(0, top - 1 - Math.round((R - d) * 1.35F + rnd.nextFloat() * 1.6F));
            for (int y = bottom; y <= top; y++) {
                float roll = rnd.nextFloat();
                BlockState st = y == top ? (roll < 0.42F ? obs : roll < 0.58F ? cry : roll < 0.86F ? black : polished)
                    : y >= top - 2 ? (roll < 0.5F ? black : roll < 0.8F ? obs : basalt)
                    : roll < 0.3F ? deep : roll < 0.62F ? obs : roll < 0.8F ? basalt : y == bottom ? cry : black;
                set(x, y, z, st);
            }
        }
        // the rift: a crying-obsidian frame holding a live tear (portal blocks)
        RIFT.clear();
        for (int y = RIFT_Y; y <= RIFT_Y + 4; y++) for (int x = RIFT_X; x <= RIFT_X + 3; x++) {
            boolean edge = x == RIFT_X || x == RIFT_X + 3 || y == RIFT_Y || y == RIFT_Y + 4;
            if (edge) set(x, y, RIFT_Z, (x + y) % 3 == 0 ? obs : cry);
            else {
                set(x, y, RIFT_Z, Blocks.NETHER_PORTAL.defaultBlockState());
                RIFT.add(new BlockPos(x, y, RIFT_Z));
            }
        }
        // the flora: each grows stem first, then its crown from the middle out
        builtTrees = kinds;
        Random trnd = new Random(77);
        List<List<BlockPos>> grown = new ArrayList<>();
        switch (kinds) {
            case "chorus" -> grown.add(chorus(11, 10, top, trnd));
            case "crimson" -> grown.add(fungus(11, 10, top, Blocks.CRIMSON_STEM.defaultBlockState(), Blocks.NETHER_WART_BLOCK.defaultBlockState(), trnd));
            case "warped" -> grown.add(fungus(11, 10, top, Blocks.WARPED_STEM.defaultBlockState(), Blocks.WARPED_WART_BLOCK.defaultBlockState(), trnd));
            case "mixed" -> {
                grown.add(fungus(11, 10, top, Blocks.CRIMSON_STEM.defaultBlockState(), Blocks.NETHER_WART_BLOCK.defaultBlockState(), trnd));
                grown.add(spire(10, 3, top, 5, trnd));
                grown.add(chorus(3, 11, top, trnd));
            }
            default -> {
                grown.add(spire(11, 10, top, 6, trnd));
                grown.add(spire(9, 3, top, 3, trnd));
            }
        }
        // all flora grows together: merge by how far along each one is
        tree = new ArrayList<>();
        List<float[]> keyed = new ArrayList<>();
        for (int t = 0; t < grown.size(); t++)
            for (int i = 0; i < grown.get(t).size(); i++) keyed.add(new float[] {i / (float) grown.get(t).size(), t, i});
        keyed.sort((a, b) -> Float.compare(a[0], b[0]));
        treeOrder = new java.util.HashMap<>();
        for (float[] k : keyed) {
            BlockPos p = grown.get((int) k[1]).get((int) k[2]);
            treeOrder.put(p, tree.size());
            tree.add(p);
        }
        // crystals and roots scattered over the top, and a soul lantern on a post
        BlockState[] bits = {Blocks.AMETHYST_CLUSTER.defaultBlockState(), Blocks.SMALL_AMETHYST_BUD.defaultBlockState(),
            Blocks.MEDIUM_AMETHYST_BUD.defaultBlockState(), Blocks.CRIMSON_ROOTS.defaultBlockState(), Blocks.WARPED_ROOTS.defaultBlockState(),
            Blocks.WITHER_ROSE.defaultBlockState()};
        Random frnd = new Random(5150);
        for (int z = 0; z < N; z++) for (int x = 0; x < N; x++) {
            float roll = frnd.nextFloat();
            int pick = frnd.nextInt(bits.length);
            if (get(x, top, z).isAir() || !get(x, top + 1, z).isAir()) continue;
            if (roll < 0.2F) set(x, top + 1, z, bits[pick]);
        }
        set(12, top + 1, 5, Blocks.POLISHED_BLACKSTONE_WALL.defaultBlockState());
        set(12, top + 2, 5, Blocks.SOUL_LANTERN.defaultBlockState());
        LANTERNS.clear();
        LANTERNS.add(new BlockPos(12, top + 2, 5));
    }


    // ------------------------------------------------------------------ flora (each returns its blocks in growing order)

    private static List<BlockPos> trunk(int x, int z, int top, int height, BlockState log) {
        List<BlockPos> out = new ArrayList<>();
        for (int y = top + 1; y <= top + height && y < N; y++) { set(x, y, z, log); out.add(new BlockPos(x, y, z)); }
        return out;
    }

    private static List<BlockPos> leaves(List<BlockPos> into, List<BlockPos> ls, int cx, int cy, int cz) {
        ls.sort((a, b) -> Double.compare(a.distSqr(new BlockPos(cx, cy, cz)), b.distSqr(new BlockPos(cx, cy, cz))));
        into.addAll(ls);
        return into;
    }

    private static boolean leaf(List<BlockPos> ls, int x, int y, int z, BlockState s) {
        if (x < 0 || z < 0 || y < 0 || x >= N || z >= N || y >= N || !get(x, y, z).isAir()) return false;
        set(x, y, z, s);
        ls.add(new BlockPos(x, y, z));
        return true;
    }

    /** An amethyst spire: a crystal column that narrows, with clusters bursting off it. */
    private static List<BlockPos> spire(int tx, int tz, int top, int h, Random rnd) {
        List<BlockPos> out = trunk(tx, tz, top, h, Blocks.AMETHYST_BLOCK.defaultBlockState());
        List<BlockPos> ls = new ArrayList<>();
        for (int y = top + 1; y <= top + h - 1; y++) {
            if (y <= top + 2) for (int[] d : new int[][] {{1, 0}, {-1, 0}, {0, 1}, {0, -1}}) {
                if (rnd.nextFloat() < 0.55F) leaf(ls, tx + d[0], y, tz + d[1], Blocks.AMETHYST_BLOCK.defaultBlockState());
            }
        }
        leaf(ls, tx, top + h + 1, tz, Blocks.AMETHYST_CLUSTER.defaultBlockState());
        for (int[] d : new int[][] {{1, 0}, {-1, 0}, {0, 1}, {0, -1}}) {
            int y = top + 3 + rnd.nextInt(Math.max(1, h - 2));
            if (rnd.nextFloat() < 0.7F) leaf(ls, tx + d[0], y, tz + d[1], Blocks.BUDDING_AMETHYST.defaultBlockState());
        }
        return leaves(out, ls, tx, top + h, tz);
    }

    /** Chorus: a branching purple stalk with flowers at the tips, like the End's. */
    private static List<BlockPos> chorus(int tx, int tz, int top, Random rnd) {
        BlockState stalk = Blocks.PURPUR_PILLAR.defaultBlockState(), flower = Blocks.CHORUS_FLOWER.defaultBlockState();
        List<BlockPos> out = trunk(tx, tz, top, 4, stalk);
        List<BlockPos> ls = new ArrayList<>();
        int[][] arms = {{1, 0}, {-1, 0}, {0, 1}};
        for (int a = 0; a < arms.length; a++) {
            int x = tx + arms[a][0] * 2, z = tz + arms[a][1] * 2, y = top + 2 + a;
            leaf(ls, tx + arms[a][0], y, tz + arms[a][1], stalk);
            leaf(ls, x, y, z, stalk);
            leaf(ls, x, y + 1, z, stalk);
            leaf(ls, x, y + 2, z, flower);
        }
        leaf(ls, tx, top + 5, tz, flower);
        return leaves(out, ls, tx, top + 4, tz);
    }

    /** A huge fungus: a stem with a wide cap of wart blocks and a glowing shroomlight or two. */
    private static List<BlockPos> fungus(int tx, int tz, int top, BlockState stem, BlockState wart, Random rnd) {
        int h = 5;
        List<BlockPos> out = trunk(tx, tz, top, h, stem);
        List<BlockPos> ls = new ArrayList<>();
        int cap = top + h;
        for (int y = cap - 1; y <= cap + 1; y++) {
            int r = y == cap + 1 ? 1 : 2;
            for (int z = tz - r; z <= tz + r; z++) for (int x = tx - r; x <= tx + r; x++) {
                boolean corner = Math.abs(x - tx) == r && Math.abs(z - tz) == r;
                if (corner && rnd.nextFloat() < 0.6F) continue;
                if (y == cap - 1 && Math.abs(x - tx) < 2 && Math.abs(z - tz) < 2) continue; // hollow under the cap
                leaf(ls, x, y, z, rnd.nextFloat() < 0.1F ? Blocks.SHROOMLIGHT.defaultBlockState() : wart);
            }
        }
        return leaves(out, ls, tx, cap, tz);
    }

    private static void set(int x, int y, int z, BlockState s) { if (x >= 0 && y >= 0 && z >= 0 && x < N && y < N && z < N) blocks[(y * N + z) * N + x] = s; }
    private static BlockState get(int x, int y, int z) { return x < 0 || y < 0 || z < 0 || x >= N || y >= N || z >= N ? AIR : blocks[(y * N + z) * N + x]; }
}
