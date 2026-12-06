package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

/**
 * Drag FPS, CPS and Ping where you want them. They snap to a grid (Alt places freely) and to the
 * screen's edges and middle; scroll (or + and -) resizes the one under the mouse, and its position
 * and size show beside it. Esc or Done goes back to the menu.
 */
final class HudEditorScreen extends Screen {
    private final MenuScreen parent;
    private final Smooth open = new Smooth(0);
    private Module dragging = null, hovered = null;
    private int grabX, grabY;
    private int guideX = -1, guideY = -1;
    private boolean logged = false;
    private int lastGrid = -1;

    private static final Draw.Label HINT = new Draw.Label("Drag to move, scroll to resize, hold Alt to place freely", false);
    private static final Draw.Label READOUT = new Draw.Label(false, true);
    private int lastRx = Integer.MIN_VALUE, lastRy, lastRs;
    private static final Draw.Label DONE = new Draw.Label("Done", true), RESET = new Draw.Label("Reset", false);
    private static final Draw.Label GRID = new Draw.Label(false, true);

    HudEditorScreen(MenuScreen parent) {
        super(Component.literal("HUD Editor"));
        this.parent = parent;
        open.to(1);
    }

    @Override public boolean isPauseScreen() { return false; }

    // ---------------------------------------------------------------- top bar
    private int barW() { return HINT.width() + 24 + 84 + 66 + 60; }
    private int barX() { return (width - barW()) / 2; }
    private int[] gridBtn() { int x = barX() + HINT.width() + 20; return new int[] {x, 8, 80, 16}; }
    private int[] resetBtn() { int[] b = gridBtn(); return new int[] {b[0] + b[2] + 4, 8, 62, 16}; }
    private int[] doneBtn() { int[] b = resetBtn(); return new int[] {b[0] + b[2] + 4, 8, 56, 16}; }

    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float delta) {
        float k = open.value();
        g.fill(0, 0, width, height, Draw.fade(0x38000000, k));
        int step = Settings.grid;
        if (dragging != null && step > 0 && !Minecraft.getInstance().hasAltDown()) {
            for (int y = 0; y < height; y += step) for (int x = 0; x < width; x += step) g.fill(x, y, x + 1, y + 1, 0x26FFFFFF);
        }
        // the middle of the screen, faintly
        g.fill(width / 2, 0, width / 2 + 1, height, 0x0EFFFFFF);
        g.fill(0, height / 2, width, height / 2 + 1, 0x0EFFFFFF);
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float delta) {
        super.render(g, mx, my, delta);
        float k = open.value();
        Hud.render(g, true);
        hovered = dragging != null ? dragging : at(mx, my);
        for (Module m : Settings.ALL) {
            if (!m.on) continue;
            int x = Hud.x(m, width), y = Hud.y(m, height), w = Math.round(m.w * m.scale), h = Math.round(m.h * m.scale);
            boolean hot = m == hovered;
            Draw.ring(g, x - 2, y - 2, w + 4, h + 4, 4, Draw.fade(hot ? Draw.alpha(Draw.ACCENT, 0xF0) : 0x40FFFFFF, k));
            if (hot) {
                // its name, where it is and how big, in a small glass tag beside it
                int pct = Math.round(m.scale * 100);
                if (x != lastRx || y != lastRy || pct != lastRs) { lastRx = x; lastRy = y; lastRs = pct; READOUT.set("x " + x + "   y " + y + "   " + pct + "%"); }
                // beside it (right, or left if there's no room), so it never covers another piece
                int tw = m.name.width() + READOUT.width() + 22, ty = Math.max(2, Math.min(height - 17, y + (h - 15) / 2));
                int tx = x + w + 8 + tw <= width ? x + w + 8 : Math.max(2, x - tw - 8);
                Draw.round(g, tx, ty, tw, 15, 5, Draw.fade(Draw.GLASS, k));
                m.name.draw(g, tx + 7, ty + 4, Draw.fade(Draw.TEXT, k));
                READOUT.draw(g, tx + 15 + m.name.width(), ty + 4, Draw.fade(Draw.SUB, k));
            }
            if (!logged && VoidscarClient.TESTING) VoidscarClient.widget("hud:" + m.id, x, y, w, h);
        }
        if (guideX >= 0) g.fill(guideX, 0, guideX + 1, height, Draw.alpha(Draw.ACCENT, 0xB0));
        if (guideY >= 0) g.fill(0, guideY, width, guideY + 1, Draw.alpha(Draw.ACCENT, 0xB0));

        // the bar along the top
        int bx = barX(), bw = barW();
        Draw.card(g, bx, 4, bw, 24, k);
        HINT.draw(g, bx + 10, 12, Draw.fade(Draw.SUB, k));
        if (Settings.grid != lastGrid) { lastGrid = Settings.grid; GRID.set(Settings.grid == 0 ? "Grid: off" : "Grid: " + Settings.grid + "px"); }
        button(g, gridBtn(), Icons.GRID, GRID, false, mx, my, k);
        button(g, resetBtn(), Icons.RESET, RESET, false, mx, my, k);
        button(g, doneBtn(), Icons.CHECK, DONE, true, mx, my, k);
        if (!logged && VoidscarClient.TESTING) {
            VoidscarClient.widget("editor:grid", gridBtn());
            VoidscarClient.widget("editor:reset", resetBtn());
            VoidscarClient.widget("editor:done", doneBtn());
        }
        logged = true;
    }

    private void button(GuiGraphics g, int[] b, int icon, Draw.Label label, boolean primary, int mx, int my, float k) {
        boolean hot = in(mx, my, b);
        int face = primary ? Draw.alpha(Draw.ACCENT, hot ? 0xFF : 0xE6) : (hot ? Draw.CARD_HOVER : Draw.CARD);
        Draw.round(g, b[0], b[1], b[2], b[3], 5, Draw.fade(face, k));
        int x = b[0] + (b[2] - label.width() - 13) / 2;
        Icons.draw(g, icon, x, b[1] + 3, 10, Draw.fade(Draw.TEXT, k));
        label.draw(g, x + 13, b[1] + 4, Draw.fade(Draw.TEXT, k));
    }

    private static boolean in(double mx, double my, int[] b) { return mx >= b[0] && my >= b[1] && mx < b[0] + b[2] && my < b[1] + b[3]; }

    private Module at(double mx, double my) {
        Module best = null;
        for (Module m : Settings.ALL) {
            if (!m.on) continue;
            int x = Hud.x(m, width), y = Hud.y(m, height), w = Math.round(m.w * m.scale), h = Math.round(m.h * m.scale);
            if (mx >= x - 2 && my >= y - 2 && mx < x + w + 2 && my < y + h + 2) best = m;
        }
        return best;
    }

    // ---------------------------------------------------------------- input
    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
        double mx = e.x(), my = e.y();
        if (e.button() == 0) {
            if (in(mx, my, doneBtn())) { onClose(); return true; }
            if (in(mx, my, resetBtn())) { Settings.resetLayout(); return true; }
            if (in(mx, my, gridBtn())) {
                Settings.grid = Settings.grid == 0 ? 4 : Settings.grid == 4 ? 8 : Settings.grid == 8 ? 16 : 0;
                Settings.changed();
                return true;
            }
            Module m = at(mx, my);
            if (m != null) {
                dragging = m;
                grabX = (int) Math.round(mx) - Hud.x(m, width);
                grabY = (int) Math.round(my) - Hud.y(m, height);
                return true;
            }
        }
        return super.mouseClicked(e, doubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
        if (dragging == null) return super.mouseDragged(e, dx, dy);
        Module m = dragging;
        int w = Math.round(m.w * m.scale), h = Math.round(m.h * m.scale);
        int x = (int) Math.round(e.x()) - grabX, y = (int) Math.round(e.y()) - grabY;
        guideX = -1; guideY = -1;
        final int SNAP = 5;
        boolean free = Minecraft.getInstance().hasAltDown();
        boolean sx = false, sy = false;
        if (!free) {
            // the screen's edges and middle win over the grid
            if (Math.abs(x) < SNAP) { x = 0; sx = true; }
            else if (Math.abs(width - w - x) < SNAP) { x = width - w; sx = true; }
            else if (Math.abs(x + w / 2 - width / 2) < SNAP) { x = width / 2 - w / 2; sx = true; guideX = width / 2; }
            if (Math.abs(y) < SNAP) { y = 0; sy = true; }
            else if (Math.abs(height - h - y) < SNAP) { y = height - h; sy = true; }
            else if (Math.abs(y + h / 2 - height / 2) < SNAP) { y = height / 2 - h / 2; sy = true; guideY = height / 2; }
            int step = Settings.grid;
            if (step > 0) {
                if (!sx) x = Math.round(x / (float) step) * step;
                if (!sy) y = Math.round(y / (float) step) * step;
            }
        }
        x = Math.max(0, Math.min(width - w, x));
        y = Math.max(0, Math.min(height - h, y));
        m.fx = width - w <= 0 ? 0 : x / (float) (width - w);
        m.fy = height - h <= 0 ? 0 : y / (float) (height - h);
        Settings.changed();
        return true;
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent e) {
        if (dragging != null) { dragging = null; guideX = guideY = -1; return true; }
        return super.mouseReleased(e);
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double sx, double sy) {
        Module m = at(mx, my);
        if (m == null || sy == 0) return super.mouseScrolled(mx, my, sx, sy);
        resize(m, sy > 0 ? 0.1F : -0.1F);
        return true;
    }

    private void resize(Module m, float by) {
        // keep its centre still while it grows or shrinks
        int cx = Hud.x(m, width) + Math.round(m.w * m.scale / 2), cy = Hud.y(m, height) + Math.round(m.h * m.scale / 2);
        m.scale = Math.max(0.5F, Math.min(2.5F, Math.round((m.scale + by) * 10) / 10F));
        int w = Math.round(m.w * m.scale), h = Math.round(m.h * m.scale);
        int x = Math.max(0, Math.min(width - w, cx - w / 2)), y = Math.max(0, Math.min(height - h, cy - h / 2));
        m.fx = width - w <= 0 ? 0 : x / (float) (width - w);
        m.fy = height - h <= 0 ? 0 : y / (float) (height - h);
        Settings.changed();
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        if (e.key() == GLFW.GLFW_KEY_ESCAPE) { onClose(); return true; }
        if (hovered != null && (e.key() == GLFW.GLFW_KEY_EQUAL || e.key() == GLFW.GLFW_KEY_KP_ADD)) { resize(hovered, 0.1F); return true; }
        if (hovered != null && (e.key() == GLFW.GLFW_KEY_MINUS || e.key() == GLFW.GLFW_KEY_KP_SUBTRACT)) { resize(hovered, -0.1F); return true; }
        return super.keyPressed(e);
    }

    @Override
    public void onClose() {
        Settings.saveIfChanged();
        parent.returnFromEditor();
        Minecraft.getInstance().setScreen(parent);
    }
}
