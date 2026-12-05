package net.voidscar.client;

import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.core.Direction;
import net.minecraft.core.Holder;
import net.minecraft.resources.Identifier;
import net.minecraft.world.effect.MobEffect;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;

/**
 * The HUD pieces. Drawing creates no objects: every number is compared with the one shown last
 * frame, and only a changed number turns into new text (Draw.Label). Pieces that are off cost one
 * boolean check each; with every HUD piece off this draws nothing at all.
 */
final class Hud {
    private Hud() {}

    static final int PAD = 4, H = 16;

    // ---------------------------------------------------------------- cached text
    private static final Draw.Label FPS_V = new Draw.Label(false, false), FPS_U = new Draw.Label(" fps", false, false);
    private static final Draw.Label PING_V = new Draw.Label(false, false), PING_U = new Draw.Label(" ms", false, false);
    private static final Draw.Label CPS_V = new Draw.Label(false, false), CPS_U = new Draw.Label(" cps", false, false);
    private static final Draw.Label XYZ = new Draw.Label("XYZ ", false, false), COORD_V = new Draw.Label(false, false), FACING = new Draw.Label(false, false);
    private static final Draw.Label SPRINT = new Draw.Label("Sprinting (toggled)", false, false);
    private static final Draw.Label LMB = new Draw.Label("LMB", false, false), RMB = new Draw.Label("RMB", false, false);
    private static final Draw.Label LCPS = new Draw.Label(false, false), RCPS = new Draw.Label(false, false);
    private static int lastCpsMode = -1, lastFps = -1, lastPing = -2, lastL = -1, lastR = -1, lastBx = Integer.MIN_VALUE, lastBy, lastBz, lastKL = -1, lastKR = -1;
    private static Direction lastDir = null;
    private static final String[] DIRS = new String[6];
    static {
        for (Direction d : Direction.values()) {
            String axis = switch (d) { case NORTH -> " (-Z)"; case SOUTH -> " (+Z)"; case WEST -> " (-X)"; case EAST -> " (+X)"; default -> ""; };
            DIRS[d.ordinal()] = "Facing " + d.getName() + axis;
        }
    }

    // keystrokes: the keys, their labels (rebuilt only if you rebind a key) and their pressed animation
    private static final KeyMapping[] KEY_MAPS = new KeyMapping[7];
    private static final String[] KEY_SAVED = new String[7];
    private static final Draw.Label[] KEY_LABEL = new Draw.Label[7];
    private static final Smooth[] KEY_SPRING = new Smooth[7];
    static {
        for (int i = 0; i < 7; i++) { KEY_LABEL[i] = new Draw.Label(false, false); KEY_SPRING[i] = new Smooth(0, 30F); }
    }

    // armour: up to 6 stacks and their durability text
    private static final EquipmentSlot[] SLOTS = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET, EquipmentSlot.MAINHAND};
    private static final Draw.Label[] DURA = new Draw.Label[SLOTS.length];
    private static final int[] DURA_LEFT = new int[SLOTS.length], DURA_MAX = new int[SLOTS.length], DURA_MODE = new int[SLOTS.length];
    static { for (int i = 0; i < SLOTS.length; i++) { DURA[i] = new Draw.Label(false, false); DURA_LEFT[i] = -1; } }

    // potions: refreshed once a tick (not per frame) into fixed arrays
    static final int MAX_FX = 12;
    private static final MobEffectInstance[] FX = new MobEffectInstance[MAX_FX];
    private static final Holder<?>[] FX_KIND = new Holder<?>[MAX_FX];
    private static final int[] FX_AMP = new int[MAX_FX], FX_SECS = new int[MAX_FX];
    private static final Identifier[] FX_SPRITE = new Identifier[MAX_FX];
    private static final Draw.Label[] FX_NAME = new Draw.Label[MAX_FX], FX_TIME = new Draw.Label[MAX_FX];
    private static int fxCount = 0;
    static { for (int i = 0; i < MAX_FX; i++) { FX_NAME[i] = new Draw.Label(false, false); FX_TIME[i] = new Draw.Label(false, false); FX_SECS[i] = -2; } }
    private static final Draw.Label[] SAMPLE_FX = {new Draw.Label("Speed II", false, false), new Draw.Label("1:30", false, false), new Draw.Label("Strength", false, false), new Draw.Label("0:45", false, false)};

    // ---------------------------------------------------------------- placing
    static int x(Module m, int sw) { return Math.round(m.fx * Math.max(0, sw - m.w * m.scale)); }
    static int y(Module m, int sh) { return Math.round(m.fy * Math.max(0, sh - m.h * m.scale)); }

    /** Every frame (Fabric HUD layer). preview = drawn by the HUD editor, with sample values. */
    static void render(GuiGraphics g, boolean preview) {
        Minecraft mc = Minecraft.getInstance();
        if (!preview && (mc.options.hideGui || mc.player == null)) return;
        int sw = g.guiWidth(), sh = g.guiHeight();
        for (Module m : Settings.ALL) {
            if (!m.hud || !m.on) continue;
            if (m == Settings.SPRINT && !preview && !(Features.sprinting && m.bool("hud"))) continue;
            if (m == Settings.POTIONS && !preview && fxCount == 0) continue;
            int x = x(m, sw), y = y(m, sh);
            g.pose().pushMatrix();
            g.pose().translate(x, y);
            if (m.scale != 1F) g.pose().scale(m.scale, m.scale);
            draw(g, mc, m, preview);
            g.pose().popMatrix();
        }
    }

    private static void draw(GuiGraphics g, Minecraft mc, Module m, boolean preview) {
        switch (m.id) {
            case "fps" -> {
                int fps = mc.getFps();
                if (fps != lastFps) { lastFps = fps; FPS_V.set(Integer.toString(fps)); }
                pair(g, m, FPS_V, m.bool("label") ? FPS_U : null, Draw.TEXT);
            }
            case "ping" -> {
                int p = ping(mc);
                if (p != lastPing) { lastPing = p; PING_V.set(p < 0 ? "-" : Integer.toString(p)); }
                int c = p < 0 ? Draw.SUB : p < 80 ? 0xFF86EFAC : p < 160 ? 0xFFFDE68A : 0xFFFCA5A5;
                pair(g, m, PING_V, m.bool("label") ? PING_U : null, c);
            }
            case "cps" -> {
                int l = Clicks.left(), r = Clicks.right(), mode = m.bool("right") ? 1 : 0;
                if (l != lastL || r != lastR || mode != lastCpsMode) {
                    lastL = l; lastR = r; lastCpsMode = mode;
                    CPS_V.set(mode == 1 ? l + " | " + r : Integer.toString(l));
                }
                pair(g, m, CPS_V, CPS_U, Draw.TEXT);
            }
            case "coords" -> coords(g, mc, m);
            case "keystrokes" -> keys(g, mc, m);
            case "armor" -> armor(g, mc, m, preview);
            case "potions" -> potions(g, m, preview);
            case "sprint" -> pair(g, m, SPRINT, null, Draw.TEXT);
            default -> {}
        }
    }

    // ---------------------------------------------------------------- pieces
    private static void bg(GuiGraphics g, int w, int h) { bgAt(g, 0, 0, w, h); }

    // one nine-slice texture per piece (face, hairline and top highlight baked in, anti-aliased
    // corners): 9 quads, where building it from fills took about 26
    static final Identifier GLASS = Identifier.fromNamespaceAndPath("voidscar", "hud/glass");
    static final Identifier LIT = Identifier.fromNamespaceAndPath("voidscar", "hud/lit");

    // flat colour from the same atlas as the glass, so a whole HUD's backgrounds stay one batch
    // (a plain fill() uses another pipeline and splits the batch every time)
    static final Identifier SOLID = Identifier.fromNamespaceAndPath("voidscar", "hud/solid");

    private static void solid(GuiGraphics g, int x0, int y0, int x1, int y1, int argb) {
        if (x1 > x0 && y1 > y0) g.blitSprite(RenderPipelines.GUI_TEXTURED, SOLID, x0, y0, x1 - x0, y1 - y0, argb);
    }

    private static void bgAt(GuiGraphics g, int x, int y, int w, int h) {
        g.blitSprite(RenderPipelines.GUI_TEXTURED, GLASS, x, y, w, h);
    }

    private static void pair(GuiGraphics g, Module m, Draw.Label value, Draw.Label unit, int color) {
        boolean bg = m.opt("bg") == null || m.bool("bg");
        int w = value.width() + (unit == null ? 0 : unit.width()) + PAD * 2;
        m.w = w; m.h = H;
        if (bg) bg(g, w, H);
        value.draw(g, PAD, 4, color);
        if (unit != null) unit.draw(g, PAD + value.width(), 4, Draw.SUB);
        if (!bg) return;
        solid(g, 1, 4, 2, H - 4, Draw.alpha(Draw.accent, 0xC0)); // a hairline of your theme colour
    }

    private static int ping(Minecraft mc) {
        if (mc.getConnection() == null || mc.player == null) return -1;
        PlayerInfo info = mc.getConnection().getPlayerInfo(mc.player.getUUID());
        return info == null ? -1 : info.getLatency();
    }

    private static void coords(GuiGraphics g, Minecraft mc, Module m) {
        Player p = mc.player;
        int bx = p == null ? 0 : p.getBlockX(), by = p == null ? 64 : p.getBlockY(), bz = p == null ? 0 : p.getBlockZ();
        if (bx != lastBx || by != lastBy || bz != lastBz) { lastBx = bx; lastBy = by; lastBz = bz; COORD_V.set(bx + " " + by + " " + bz); }
        Direction d = p == null ? Direction.NORTH : p.getDirection();
        if (d != lastDir) { lastDir = d; FACING.set(DIRS[d.ordinal()]); }
        boolean facing = m.bool("facing"), bg = m.bool("bg");
        int w = Math.max(XYZ.width() + COORD_V.width(), facing ? FACING.width() : 0) + PAD * 2;
        int h = facing ? 26 : H;
        m.w = w; m.h = h;
        if (bg) bg(g, w, h);
        XYZ.draw(g, PAD, 4, Draw.accent);
        COORD_V.draw(g, PAD + XYZ.width(), 4, Draw.TEXT);
        if (facing) FACING.draw(g, PAD, 15, Draw.SUB);
    }

    private static void keys(GuiGraphics g, Minecraft mc, Module m) {
        var o = mc.options;
        KEY_MAPS[0] = o.keyUp; KEY_MAPS[1] = o.keyLeft; KEY_MAPS[2] = o.keyDown; KEY_MAPS[3] = o.keyRight;
        KEY_MAPS[4] = o.keyAttack; KEY_MAPS[5] = o.keyUse; KEY_MAPS[6] = o.keyJump;
        for (int i = 0; i < 4; i++) {
            String saved = KEY_MAPS[i].saveString();
            if (!saved.equals(KEY_SAVED[i])) { KEY_SAVED[i] = saved; KEY_LABEL[i].set(KEY_MAPS[i].getTranslatedKeyMessage().getString().toUpperCase(java.util.Locale.ROOT)); }
        }
        boolean live = mc.screen == null;
        for (int i = 0; i < 7; i++) KEY_SPRING[i].to(live && KEY_MAPS[i].isDown() ? 1 : 0);
        final int K = 20, G = 2, W3 = K * 3 + G * 2;
        key(g, K + G, 0, K, K, KEY_LABEL[0], null, KEY_SPRING[0].value());
        key(g, 0, K + G, K, K, KEY_LABEL[1], null, KEY_SPRING[1].value());
        key(g, K + G, K + G, K, K, KEY_LABEL[2], null, KEY_SPRING[2].value());
        key(g, (K + G) * 2, K + G, K, K, KEY_LABEL[3], null, KEY_SPRING[3].value());
        int y = (K + G) * 2;
        if (m.bool("mouse")) {
            boolean cps = m.bool("cps");
            if (cps) {
                int l = Clicks.left(), r = Clicks.right();
                if (l != lastKL) { lastKL = l; LCPS.set(l + " cps"); }
                if (r != lastKR) { lastKR = r; RCPS.set(r + " cps"); }
            }
            int mw = (W3 - G) / 2, mh = cps ? 22 : K;
            key(g, 0, y, mw, mh, LMB, cps ? LCPS : null, KEY_SPRING[4].value());
            key(g, mw + G, y, W3 - mw - G, mh, RMB, cps ? RCPS : null, KEY_SPRING[5].value());
            y += mh + G;
        }
        if (m.bool("space")) {
            float k = KEY_SPRING[6].value();
            bgAt(g, 0, y, W3, 10);
            if (k > 0.01F) g.blitSprite(RenderPipelines.GUI_TEXTURED, LIT, 0, y, W3, 10, Draw.alpha(Draw.accent, Math.round(k * 235)));
            solid(g, W3 / 2 - 10, y + 4, W3 / 2 + 10, y + 5, Draw.mix(Draw.SUB, 0xFFFFFFFF, k));
            y += 10 + G;
        }
        m.w = W3; m.h = y - G;
    }

    private static void key(GuiGraphics g, int x, int y, int w, int h, Draw.Label label, Draw.Label small, float k) {
        bgAt(g, x, y, w, h);
        if (k > 0.01F) g.blitSprite(RenderPipelines.GUI_TEXTURED, LIT, x, y, w, h, Draw.alpha(Draw.accent, Math.round(k * 235)));
        int c = Draw.mix(Draw.TEXT, 0xFFFFFFFF, k);
        if (small == null) { label.draw(g, x + (w - label.width()) / 2, y + (h - 8) / 2 + 1, c); return; }
        label.draw(g, x + (w - label.width()) / 2, y + 3, c);
        g.pose().pushMatrix();
        g.pose().translate(x + w / 2F - small.width() * 0.375F, y + 13);
        g.pose().scale(0.75F, 0.75F);
        small.draw(g, 0, 0, Draw.mix(Draw.SUB, 0xFFFFFFFF, k));
        g.pose().popMatrix();
    }

    private static void armor(GuiGraphics g, Minecraft mc, Module m, boolean preview) {
        Player p = mc.player;
        boolean held = m.bool("held");
        int mode = m.choice("dura");
        int y = 0, w = 18;
        for (int i = 0; i < SLOTS.length; i++) {
            if (i == 4 && !held) break;
            ItemStack st = p == null ? ItemStack.EMPTY : p.getItemBySlot(SLOTS[i]);
            if (st.isEmpty()) continue;
            g.renderItem(st, 0, y);
            if (mode != 2 && st.isDamageableItem() && st.getMaxDamage() > 0) {
                int max = st.getMaxDamage(), left = max - st.getDamageValue();
                if (left != DURA_LEFT[i] || max != DURA_MAX[i] || mode != DURA_MODE[i]) {
                    DURA_LEFT[i] = left; DURA_MAX[i] = max; DURA_MODE[i] = mode;
                    DURA[i].set(mode == 1 ? Math.round(left * 100F / max) + "%" : Integer.toString(left));
                }
                float k = left / (float) max;
                int c = k > 0.5F ? 0xFF86EFAC : k > 0.2F ? 0xFFFDE68A : 0xFFFCA5A5;
                DURA[i].drawShadow(g, 20, y + 4, c);
                w = Math.max(w, 20 + DURA[i].width());
            }
            y += 17;
        }
        if (y == 0 && preview) { bgAt(g, 0, 0, 60, 16); y = 17; w = 60; }
        m.w = w; m.h = Math.max(16, y - 1);
    }

    /** Once a tick while Potion Effects is on: copies your effects into the fixed arrays. */
    static void potionsTick(Minecraft mc) {
        if (!Settings.POTIONS.on || mc.player == null) { fxCount = 0; return; }
        int n = 0;
        for (MobEffectInstance e : mc.player.getActiveEffects()) {
            if (n >= MAX_FX) break;
            if (!e.showIcon()) continue;
            Holder<MobEffect> kind = e.getEffect();
            if (FX_KIND[n] != kind || FX_AMP[n] != e.getAmplifier()) {
                FX_KIND[n] = kind;
                FX_AMP[n] = e.getAmplifier();
                FX_SPRITE[n] = Gui.getMobEffectSprite(kind);
                String name = kind.value().getDisplayName().getString();
                FX_NAME[n].set(e.getAmplifier() > 0 ? name + " " + roman(e.getAmplifier() + 1) : name);
                FX_SECS[n] = -2;
            }
            int secs = e.isInfiniteDuration() ? -1 : e.getDuration() / 20;
            if (secs != FX_SECS[n]) { FX_SECS[n] = secs; FX_TIME[n].set(secs < 0 ? "**:**" : (secs / 60) + ":" + (secs % 60 < 10 ? "0" : "") + (secs % 60)); }
            FX[n] = e;
            n++;
        }
        for (int i = n; i < fxCount; i++) FX[i] = null;
        fxCount = n;
    }

    private static void potions(GuiGraphics g, Module m, boolean preview) {
        boolean names = m.bool("names"), bg = m.bool("bg");
        int rows = preview && fxCount == 0 ? 2 : fxCount;
        int w = 26;
        for (int i = 0; i < rows; i++) {
            Draw.Label name = preview && fxCount == 0 ? SAMPLE_FX[i * 2] : FX_NAME[i], time = preview && fxCount == 0 ? SAMPLE_FX[i * 2 + 1] : FX_TIME[i];
            w = Math.max(w, 24 + (names ? name.width() + 6 : 0) + time.width() + PAD);
        }
        int h = rows * 22 - 2;
        m.w = w; m.h = Math.max(H, h);
        boolean sample = preview && fxCount == 0;
        for (int i = 0; i < rows; i++) {
            int y = i * 22;
            if (bg) bgAt(g, 0, y, w, 20);
            Draw.Label name = sample ? SAMPLE_FX[i * 2] : FX_NAME[i], time = sample ? SAMPLE_FX[i * 2 + 1] : FX_TIME[i];
            if (!sample && FX_SPRITE[i] != null) g.blitSprite(RenderPipelines.GUI_TEXTURED, FX_SPRITE[i], 2, y + 1, 18, 18);
            else solid(g, 4, y + 3, 18, y + 17, Draw.alpha(Draw.accent, 0x60));
            int tx = 24;
            if (names) { name.draw(g, tx, y + 6, Draw.TEXT); tx += name.width() + 6; }
            boolean low = !sample && FX_SECS[i] >= 0 && FX_SECS[i] < 10;
            time.draw(g, tx, y + 6, low ? 0xFFFCA5A5 : Draw.SUB);
        }
    }

    private static String roman(int n) {
        return switch (n) { case 2 -> "II"; case 3 -> "III"; case 4 -> "IV"; case 5 -> "V"; case 6 -> "VI"; default -> Integer.toString(n); };
    }
}
