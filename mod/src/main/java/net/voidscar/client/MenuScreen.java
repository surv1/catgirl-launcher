package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

/**
 * The Right Shift menu: one 420 x 280 frosted-glass card (scaled down to fit small windows) with
 * the three modules, each a row with its live value, inline options and a switch, and the way into
 * the HUD editor. It exists only while open: the world behind it is blurred once per frame (the
 * game's own blur), the card is a few textured quads. Opening and closing ride a damped spring
 * (a slight overshoot as it lands) and an exponential fade, both on System.nanoTime().
 */
final class MenuScreen extends Screen {
    static final int W = 420, H = 280, HEAD = 44, ROW = 60, ROW_GAP = 4, FOOT = 46, SIDE = 10;

    private final Spring scale = new Spring(0.94F, 260F, 0.72F);
    private final Smooth alpha = new Smooth(0);
    private final Smooth closeHover = new Smooth(0), editHover = new Smooth(0), resetHover = new Smooth(0);
    private final Smooth[][] chipHover;
    private boolean closing = false, logged = false;

    private static final Draw.Label BRAND = new Draw.Label("Voidscar", true), HINT = new Draw.Label("Right Shift to close", false);
    private static final Draw.Label EDIT = new Draw.Label("Edit HUD", true), RESET = new Draw.Label("Reset layout", false);
    private static final Draw.Label RESET_DONE = new Draw.Label("Layout reset", false);
    private long resetAt = 0;

    MenuScreen() {
        super(Component.literal("Voidscar"));
        scale.to(1F);
        alpha.to(1F);
        chipHover = new Smooth[Settings.ALL.length][];
        for (int i = 0; i < Settings.ALL.length; i++) {
            Module m = Settings.ALL[i];
            chipHover[i] = new Smooth[m.options.length];
            for (int j = 0; j < m.options.length; j++) chipHover[i][j] = new Smooth(0);
        }
    }

    @Override public boolean isPauseScreen() { return false; }

    // ---------------------------------------------------------------- geometry (card space: 0..W, 0..H)
    /** How much the card is scaled to fit the window (1 when it fits). */
    private float fit() { return Math.min(1F, Math.min((width - 12F) / W, (height - 12F) / H)); }
    private float lx(double mx, float s) { return (float) ((mx - width / 2.0) / s + W / 2.0); }
    private float ly(double my, float s) { return (float) ((my - height / 2.0) / s + H / 2.0); }
    private static int rowY(int i) { return HEAD + 8 + i * (ROW + ROW_GAP); }
    private static int[] rowBox(int i) { return new int[] {SIDE, rowY(i), W - SIDE * 2, ROW}; }
    private static int[] switchBox(int i) { int[] r = rowBox(i); return new int[] {r[0] + r[2] - 14 - 22, r[1] + (ROW - 12) / 2, 22, 12}; }
    private static int[] closeBox() { return new int[] {W - 36, 11, 22, 22}; }
    private static int[] editBox() { return new int[] {SIDE + 4, H - FOOT + 12, EDIT.width() + 36, 22}; }
    private static int[] resetBox() { int[] e = editBox(); return new int[] {e[0] + e[2] + 8, e[1], RESET.width() + 34, 22}; }
    /** Option chips run along under the module's name. */
    private static int[] chipBox(int row, int opt) {
        int x = SIDE + 52;
        Module m = Settings.ALL[row];
        for (int j = 0; j < opt; j++) x += m.options[j].label.width() + 16 + 4;
        return new int[] {x, rowY(row) + 37, m.options[opt].label.width() + 16, 14};
    }
    private static boolean in(float x, float y, int[] b) { return x >= b[0] && y >= b[1] && x < b[0] + b[2] && y < b[1] + b[3]; }

    // ---------------------------------------------------------------- open and close
    @Override
    public void onClose() {
        if (closing) return;
        closing = true;
        scale.to(0.96F);
        alpha.to(0F);
    }

    @Override
    public void tick() { if (closing && alpha.value() < 0.03F) Minecraft.getInstance().setScreen(null); }

    @Override
    public void removed() { Settings.saveIfChanged(); }

    /** Back from the HUD editor: already open, no animation. */
    void returnFromEditor() { closing = false; alpha.snap(1F); scale.to(1F); }

    // ---------------------------------------------------------------- drawing
    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float delta) {
        float k = alpha.value();
        renderBlurredBackground(g); // one blur pass for everything behind the card
        g.fill(0, 0, width, height, Draw.fade(0x66060510, k));
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float delta) {
        super.render(g, mx, my, delta);
        float k = Math.max(0F, Math.min(1F, alpha.value()));
        if (closing && k < 0.03F) return;
        float s = fit() * scale.value();
        float x = closing ? -1 : lx(mx, s), y = closing ? -1 : ly(my, s);

        g.pose().pushMatrix();
        g.pose().translate(width / 2F, height / 2F);
        g.pose().scale(s, s);
        g.pose().translate(-W / 2F, -H / 2F);

        Draw.card(g, 0, 0, W, H, k);

        // header: the mark, the name, close
        Icons.draw(g, Icons.MARK, 18, 15, 14, Draw.fade(Draw.ACCENT, k));
        BRAND.draw(g, 38, 18, Draw.fade(Draw.TEXT, k));
        int[] cb = closeBox();
        closeHover.to(in(x, y, cb) ? 1 : 0);
        float ch = closeHover.value();
        if (ch > 0.01F) Draw.round(g, cb[0], cb[1], cb[2], cb[3], 6, Draw.fade(Draw.alpha(0xFFFFFF, Math.round(0x1A * ch)), k));
        Icons.draw(g, Icons.CLOSE, cb[0] + 5, cb[1] + 5, 12, Draw.fade(Draw.mix(Draw.SUB, Draw.TEXT, ch), k));
        g.fill(SIDE + 6, HEAD, W - SIDE - 6, HEAD + 1, Draw.fade(Draw.DIVIDER, k));

        // the three modules
        Minecraft mc = Minecraft.getInstance();
        for (int i = 0; i < Settings.ALL.length; i++) row(g, mc, i, x, y, k);

        // footer: the HUD editor and reset
        g.fill(SIDE + 6, H - FOOT, W - SIDE - 6, H - FOOT + 1, Draw.fade(Draw.DIVIDER, k));
        button(g, editBox(), Icons.MOVE, EDIT, true, editHover, x, y, k);
        boolean justReset = System.currentTimeMillis() - resetAt < 1500;
        button(g, resetBox(), justReset ? Icons.CHECK : Icons.RESET, justReset ? RESET_DONE : RESET, false, resetHover, x, y, k);
        HINT.draw(g, W - SIDE - 6 - HINT.width(), H - FOOT + 19, Draw.fade(Draw.DIM, k));

        g.pose().popMatrix();

        if (!logged && VoidscarClient.TESTING && k > 0.99F) {
            logged = true;
            for (int i = 0; i < Settings.ALL.length; i++) {
                VoidscarClient.widget("row:" + Settings.ALL[i].id, screen(rowBox(i), s));
                VoidscarClient.widget("switch:" + Settings.ALL[i].id, screen(switchBox(i), s));
                for (int j = 0; j < Settings.ALL[i].options.length; j++) VoidscarClient.widget("chip:" + Settings.ALL[i].id + ":" + Settings.ALL[i].options[j].key, screen(chipBox(i, j), s));
            }
            VoidscarClient.widget("menu:edit", screen(editBox(), s));
            VoidscarClient.widget("menu:reset", screen(resetBox(), s));
            VoidscarClient.widget("menu:close", screen(closeBox(), s));
        }
    }

    /** Card space to screen, for the test log. */
    private int[] screen(int[] b, float s) {
        return new int[] {Math.round(width / 2F + (b[0] - W / 2F) * s), Math.round(height / 2F + (b[1] - H / 2F) * s), Math.round(b[2] * s), Math.round(b[3] * s)};
    }

    private void row(GuiGraphics g, Minecraft mc, int i, float x, float y, float k) {
        Module m = Settings.ALL[i];
        int[] r = rowBox(i);
        boolean hot = in(x, y, r);
        m.hover.to(hot ? 1 : 0);
        m.toggle.to(m.on ? 1 : 0);
        float hv = m.hover.value(), on = m.toggle.value();
        if (hv > 0.01F) Draw.round(g, r[0], r[1], r[2], r[3], 6, Draw.fade(Draw.alpha(0xFFFFFF, Math.round(0x0C * hv)), k));

        // icon tile: amethyst when on
        int tx = r[0] + 10, ty = r[1] + 14;
        Draw.round(g, tx, ty, 30, 30, 6, Draw.fade(Draw.mix(0x14FFFFFF, Draw.alpha(Draw.ACCENT, 0x40), on), k));
        Icons.draw(g, m.icon, tx + 7, ty + 7, 16, Draw.fade(Draw.mix(Draw.SUB, 0xFFDDD6FE, on), k));

        // name, what it is, its options
        m.name.draw(g, r[0] + 52, r[1] + 11, Draw.fade(Draw.TEXT, k));
        m.sub.draw(g, r[0] + 52, r[1] + 23, Draw.fade(Draw.SUB, k));
        for (int j = 0; j < m.options.length; j++) chip(g, m.options[j], chipBox(i, j), chipHover[i][j], x, y, k * (0.45F + 0.55F * on));

        // live value, then the switch
        Draw.Label v = m == Settings.FPS ? Hud.fps(mc) : m == Settings.CPS ? Hud.cps(m) : Hud.ping(mc);
        String unit = m == Settings.FPS ? " fps" : m == Settings.CPS ? " cps" : " ms";
        int[] sb = switchBox(i);
        m.live.set(v.text() == null ? "" : v.text());
        int lw = m.live.width();
        UNIT[i].set(unit);
        int vx = sb[0] - 14 - lw - UNIT[i].width();
        m.live.draw(g, vx, r[1] + (ROW - 8) / 2, Draw.fade(Draw.mix(Draw.DIM, Draw.TEXT, on), k));
        UNIT[i].draw(g, vx + lw, r[1] + (ROW - 8) / 2, Draw.fade(Draw.DIM, k));
        Draw.pill(g, sb[0], sb[1], on, hv, k);
    }
    private static final Draw.Label[] UNIT = {new Draw.Label(false, true), new Draw.Label(false, true), new Draw.Label(false, true)};

    private static void chip(GuiGraphics g, Module.Option o, int[] b, Smooth hover, float x, float y, float k) {
        hover.to(in(x, y, b) ? 1 : 0);
        o.anim.to(o.value >= 0.5F ? 1 : 0);
        float h = hover.value(), on = o.anim.value();
        Draw.round(g, b[0], b[1], b[2], b[3], 6, Draw.fade(Draw.mix(Draw.alpha(0xFFFFFF, 0x0C + Math.round(0x0C * h)), Draw.alpha(Draw.ACCENT, 0x38 + Math.round(0x18 * h)), on), k));
        Draw.ring(g, b[0], b[1], b[2], b[3], 6, Draw.fade(Draw.mix(0x1FFFFFFF, Draw.alpha(Draw.ACCENT, 0xA0), on), k));
        o.label.draw(g, b[0] + 8, b[1] + 3, Draw.fade(Draw.mix(Draw.SUB, Draw.TEXT, Math.max(on, h * 0.6F)), k));
    }

    private static void button(GuiGraphics g, int[] b, int icon, Draw.Label label, boolean primary, Smooth hover, float x, float y, float k) {
        hover.to(in(x, y, b) ? 1 : 0);
        float h = hover.value();
        int face = primary ? Draw.mix(Draw.alpha(Draw.ACCENT, 0xD8), Draw.ACCENT, h) : Draw.alpha(0xFFFFFF, 0x0E + Math.round(0x10 * h));
        Draw.round(g, b[0], b[1], b[2], b[3], 6, Draw.fade(face, k));
        if (!primary) Draw.ring(g, b[0], b[1], b[2], b[3], 6, Draw.fade(0x1FFFFFFF, k));
        Icons.draw(g, icon, b[0] + 10, b[1] + 5, 12, Draw.fade(Draw.TEXT, k));
        label.draw(g, b[0] + 27, b[1] + 7, Draw.fade(Draw.TEXT, k));
    }

    // ---------------------------------------------------------------- input
    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
        if (closing || e.button() != 0) return super.mouseClicked(e, doubleClick);
        float s = fit() * scale.value(), x = lx(e.x(), s), y = ly(e.y(), s);
        if (in(x, y, closeBox())) { onClose(); return true; }
        if (in(x, y, editBox())) { Minecraft.getInstance().setScreen(new HudEditorScreen(this)); return true; }
        if (in(x, y, resetBox())) { Settings.resetLayout(); resetAt = System.currentTimeMillis(); return true; }
        for (int i = 0; i < Settings.ALL.length; i++) {
            Module m = Settings.ALL[i];
            for (int j = 0; j < m.options.length; j++) {
                if (in(x, y, chipBox(i, j))) { m.options[j].set(m.options[j].value >= 0.5F ? 0 : 1); Settings.changed(); return true; }
            }
            if (in(x, y, rowBox(i))) { m.on = !m.on; Settings.changed(); return true; }
        }
        // a click outside the card closes it
        if (x < 0 || y < 0 || x > W || y > H) { onClose(); return true; }
        return super.mouseClicked(e, doubleClick);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        int key = e.key();
        boolean menuKey = VoidscarClient.menuKey != null && net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper.getBoundKeyOf(VoidscarClient.menuKey).getValue() == key;
        if (menuKey || key == GLFW.GLFW_KEY_ESCAPE) { onClose(); return true; }
        return super.keyPressed(e);
    }
}
