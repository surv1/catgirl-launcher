package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

/**
 * The Right Shift menu: a 640 x 400 glass window (smaller if your screen is) with a 135px rail of
 * tabs on the left. Nothing here exists or runs until you open it; the background is blurred once
 * for the whole window (Minecraft's own blur pass), never per card. All motion is exponential
 * smoothing on System.nanoTime() (see Smooth), so it moves the same at 30 or 1,500 FPS. Icons are
 * Lucide, baked into sprite atlases (see Icons).
 */
final class MenuScreen extends Screen {
    enum Tab { MODULES("Modules"), HUD("HUD Editor"), COSMETICS("Cosmetics"), EMOTES("Emotes"), THEMES("Themes");
        final Draw.Label label; Tab(String s) { label = new Draw.Label(s, false); } }
    private static final Tab[] TABS = Tab.values();
    private static Tab lastTab = Tab.MODULES;

    static final int MAX_W = 640, MAX_H = 400, RAIL = 135, ROW = 44, GAP = 6;

    // motion
    private final Smooth open = new Smooth(0);
    private final Smooth tabY = new Smooth(0);
    private final Smooth tabIn = new Smooth(1);
    private final Smooth scroll = new Smooth(0);
    private final Smooth[] tabHover = new Smooth[TABS.length];
    private final Smooth[] slotHover = new Smooth[8];
    private final Smooth[] themeHover = new Smooth[Draw.THEMES.length];
    private final Smooth closeHover = new Smooth(0), othersToggle = new Smooth(0);
    private final Smooth[] btnHover = new Smooth[4];

    private Tab tab = lastTab;
    private Module settingsFor = null;
    private Module.Option draggingSlider = null;
    private boolean closing = false;
    private float scrollTarget = 0;
    private int contentH = 0;
    private boolean logged = false;
    private int lastOn = -1, lastGrid = -1;
    private boolean still = false; // window fully open and not sliding: only then is the 3D preview drawn

    // labels (made once)
    private static final Draw.Label BRAND = new Draw.Label("Voidscar", true), BRAND_SUB = new Draw.Label("Client", false);
    private static final Draw.Label CLOSE_HINT = new Draw.Label("Right Shift to close", false);
    private static final Draw.Label COUNT = new Draw.Label(false, true);
    private static final Draw.Label T_MODULES = new Draw.Label("Modules", true), S_MODULES = new Draw.Label("Twelve essentials. Click a row to switch it, the gear for its settings.", false);
    private static final Draw.Label T_HUD = new Draw.Label("HUD Editor", true), S_HUD = new Draw.Label("Place and size every HUD piece.", false);
    private static final Draw.Label T_COS = new Draw.Label("Cosmetics", true), S_COS = new Draw.Label("What you wear, as everyone sees it.", false);
    private static final Draw.Label T_EMO = new Draw.Label("Emotes", true), S_EMO = new Draw.Label("Your wheel. Click to play, or press 1 to 8.", false);
    private static final Draw.Label T_THE = new Draw.Label("Themes", true), S_THE = new Draw.Label("The menu, HUD and Voidscar screens follow it.", false);
    private static final Draw.Label BACK = new Draw.Label("Modules", false), ENABLED = new Draw.Label("Enabled", false);
    private static final Draw.Label POSITION = new Draw.Label("Position and size", false), EDIT = new Draw.Label("Edit HUD", true);
    private static final Draw.Label OPEN_EDITOR = new Draw.Label("Open HUD editor", true), RESET = new Draw.Label("Reset layout", false);
    private static final Draw.Label HUD_LINE1 = new Draw.Label("Drag pieces anywhere; they snap to a grid and to the", false);
    private static final Draw.Label HUD_LINE2 = new Draw.Label("screen's edges and middle. Scroll over one to resize it.", false);
    private static final Draw.Label GRID = new Draw.Label("Snap grid", false), GRID_V = new Draw.Label(false, true);
    private static final Draw.Label NO_COS = new Draw.Label("Voidscar Cosmetics isn't running", true);
    private static final Draw.Label NO_COS2 = new Draw.Label("Turn it on in Voidscar Launcher, Settings, Game.", false);
    private static final Draw.Label OTHERS = new Draw.Label("Show other players' cosmetics", false), OTHERS_SUB = new Draw.Label("Off skips drawing them: handy in big lobbies", false);
    private static final Draw.Label STUDIO = new Draw.Label("Change what you wear in Voidscar Launcher, Studio.", false);
    private static final Draw.Label NOTHING = new Draw.Label("Nothing worn yet", false);
    private static final Draw.Label STOP = new Draw.Label("Stop emote", false), WHEEL_HINT = new Draw.Label("Hold B in game for the wheel.", false);
    private static final Draw.Label EMPTY = new Draw.Label("Empty slot", false), PLAY = new Draw.Label("Click to play", false);
    private static final Draw.Label[] NUMS = new Draw.Label[8];
    private static final Draw.Label[] THEME_NAME = new Draw.Label[Draw.THEMES.length], THEME_LINE = new Draw.Label[Draw.THEMES.length];
    static {
        for (int i = 0; i < 8; i++) NUMS[i] = new Draw.Label(Integer.toString(i + 1), true);
        for (int i = 0; i < Draw.THEMES.length; i++) { THEME_NAME[i] = new Draw.Label(Draw.THEMES[i].name(), true); THEME_LINE[i] = new Draw.Label(Draw.THEMES[i].line(), false); }
    }

    // what the cosmetics mod told us (refreshed when you open a tab, not every frame)
    private String[] wheel = new String[0];
    private final Draw.Label[] emoteNames = new Draw.Label[8];
    private Draw.Label[] wornName = new Draw.Label[0], wornStyle = new Draw.Label[0];
    private int[][] wornColors = new int[0][];

    MenuScreen() {
        super(Component.literal("Voidscar"));
        for (int i = 0; i < TABS.length; i++) tabHover[i] = new Smooth(0);
        for (int i = 0; i < 8; i++) { slotHover[i] = new Smooth(0); emoteNames[i] = new Draw.Label(false, true); }
        for (int i = 0; i < themeHover.length; i++) themeHover[i] = new Smooth(0);
        for (int i = 0; i < btnHover.length; i++) btnHover[i] = new Smooth(0);
        open.to(1);
        tabY.snap(tab.ordinal());
        enterTab(tab);
    }

    @Override public boolean isPauseScreen() { return false; }

    // ---------------------------------------------------------------- geometry
    private int winW() { return Math.min(MAX_W, width - 16); }
    private int winH() { return Math.min(MAX_H, height - 16); }
    private int x0() { return (width - winW()) / 2; }
    private int y0() { return (height - winH()) / 2; }
    private int cx() { return x0() + RAIL + 16; }
    private int cw() { return winW() - RAIL - 32; }
    private int bodyTop() { return y0() + 54; }
    private int bodyBottom() { return y0() + winH() - 12; }
    private int[] tabBox(int i) { return new int[] {x0() + 8, y0() + 52 + i * 32, RAIL - 16, 28}; }
    private int[] closeBox() { return new int[] {x0() + winW() - 26, y0() + 10, 16, 16}; }

    // ---------------------------------------------------------------- open, close, tabs
    @Override
    public void onClose() {
        if (settingsFor != null) { settingsFor = null; enterTab(Tab.MODULES); return; }
        closing = true;
        open.to(0);
    }

    @Override
    public void tick() {
        if (closing && open.value() < 0.04F) Minecraft.getInstance().setScreen(null);
    }

    @Override
    public void removed() { Settings.saveIfChanged(); }

    void returnFromEditor() { closing = false; open.snap(1); enterTab(Tab.HUD); }

    private void enterTab(Tab t) {
        tab = t;
        lastTab = t;
        if (t != Tab.MODULES) settingsFor = null;
        tabY.to(t.ordinal());
        tabIn.snap(0).to(1);
        scroll.snap(0);
        scrollTarget = 0;
        logged = false;
        if (t == Tab.EMOTES) {
            wheel = CosmeticsBridge.wheel();
            for (int i = 0; i < 8; i++) emoteNames[i].set(i < wheel.length && wheel[i] != null ? CosmeticsBridge.emoteName(wheel[i]) : "");
        }
        if (t == Tab.COSMETICS) {
            String[] worn = CosmeticsBridge.worn();
            wornName = new Draw.Label[worn.length]; wornStyle = new Draw.Label[worn.length]; wornColors = new int[worn.length][];
            for (int i = 0; i < worn.length; i++) {
                String[] p = worn[i].split("\\|", -1);
                wornName[i] = new Draw.Label(p.length > 0 ? p[0] : "", true);
                wornStyle[i] = new Draw.Label(p.length > 1 ? p[1] : "", false);
                wornColors[i] = new int[] {hex(p.length > 2 ? p[2] : ""), hex(p.length > 3 ? p[3] : "")};
            }
            othersToggle.snap(CosmeticsBridge.showOthers() ? 1 : 0);
        }
    }

    private static int hex(String s) {
        try { return 0xFF000000 | Integer.parseInt(s.replace("#", ""), 16); } catch (Exception e) { return 0xFF6C6880; }
    }

    // ---------------------------------------------------------------- drawing
    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float delta) {
        float k = Math.max(0F, Math.min(1F, open.value()));
        this.renderBlurredBackground(g);  // one blur pass for everything behind the window
        g.fill(0, 0, width, height, Draw.fade(0x70060510, k));
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float delta) {
        super.render(g, mx, my, delta);
        float o = open.value();
        float k = Math.max(0F, Math.min(1F, o));
        int x0 = x0(), y0 = y0(), w = winW(), h = winH();
        float s = o == 1F ? 1F : 0.94F + 0.06F * o;
        g.pose().pushMatrix();
        g.pose().translate(x0 + w / 2F, y0 + h / 2F);
        g.pose().scale(s, s);
        g.pose().translate(-(x0 + w / 2F), -(y0 + h / 2F));

        // the window: glow, glass, specular top line
        Draw.glow(g, x0, y0, w, h, 10, Draw.accent, k);
        Draw.glass(g, x0, y0, w, h, 10, Draw.GLASS, Draw.alpha(Draw.accent, 0x9C), k);
        g.fill(x0 + RAIL, y0 + 12, x0 + RAIL + 1, y0 + h - 12, Draw.fade(Draw.DIVIDER, k));

        rail(g, mx, my, k);
        // close
        int[] cb = closeBox();
        closeHover.to(in(mx, my, cb) ? 1 : 0);
        float ch = closeHover.value();
        if (ch > 0.01F) Draw.round(g, cb[0], cb[1], cb[2], cb[3], 5, Draw.fade(Draw.alpha(0xFFFFFF, Math.round(0x18 * ch)), k));
        Icons.draw(g, Icons.CLOSE, cb[0] + 2, cb[1] + 2, 12, Draw.fade(Draw.mix(Draw.SUB, Draw.TEXT, ch), k));

        // the open tab slides and fades in
        float t = tabIn.value();
        still = o > 0.999F && t > 0.999F && !closing;
        float ck = k * Math.max(0F, Math.min(1F, t));
        g.pose().pushMatrix();
        g.pose().translate(0, (1 - t) * 6);
        switch (tab) {
            case MODULES -> { if (settingsFor == null) modules(g, mx, my, ck); else settings(g, mx, my, ck); }
            case HUD -> hudTab(g, mx, my, ck);
            case COSMETICS -> cosmetics(g, mx, my, ck);
            case EMOTES -> emotes(g, mx, my, ck);
            case THEMES -> themes(g, mx, my, ck);
        }
        g.pose().popMatrix();
        g.pose().popMatrix();
        if (VoidscarClient.TESTING && !logged && k > 0.98F) logLayout();
    }

    private void rail(GuiGraphics g, int mx, int my, float k) {
        int x0 = x0(), y0 = y0();
        Icons.draw(g, Icons.MARK, x0 + 14, y0 + 13, 15, Draw.fade(Draw.accent, k));
        BRAND.draw(g, x0 + 34, y0 + 15, Draw.fade(Draw.TEXT, k));
        BRAND_SUB.draw(g, x0 + 34 + BRAND.width() + 4, y0 + 15, Draw.fade(Draw.SUB, k));
        // the active pill glides between tabs (exponential smoothing), drawn at sub-pixel positions
        float ty = tabY.value();
        int[] b0 = tabBox(0);
        float pyF = b0[1] + ty * 32;
        int py = (int) Math.floor(pyF);
        g.pose().pushMatrix();
        g.pose().translate(0, pyF - py);
        Draw.round(g, b0[0], py, b0[2], b0[3], 7, Draw.fade(Draw.alpha(Draw.accent, 0x2E), k));
        Draw.ring(g, b0[0], py, b0[2], b0[3], 7, Draw.fade(Draw.alpha(Draw.accent, 0x5A), k));
        Draw.gloss(g, b0[0], py, b0[2], 7, Draw.fade(Draw.GLOSS, k));
        g.fill(b0[0] + 1, py + 8, b0[0] + 3, py + b0[3] - 8, Draw.fade(Draw.accent, k));
        g.pose().popMatrix();
        for (int i = 0; i < TABS.length; i++) {
            int[] b = tabBox(i);
            boolean active = TABS[i] == tab;
            tabHover[i].to(!active && in(mx, my, b) ? 1 : 0);
            float hv = tabHover[i].value();
            if (hv > 0.01F) Draw.round(g, b[0], b[1], b[2], b[3], 7, Draw.fade(Draw.alpha(0xFFFFFF, Math.round(0x12 * hv)), k));
            float near = Math.max(0F, 1F - Math.abs(ty - i));
            int c = Draw.mix(Draw.mix(Draw.SUB, Draw.TEXT, hv), Draw.TEXT, near);
            Icons.draw(g, TAB_ICON[i], b[0] + 9, b[1] + 7, 14, Draw.fade(Draw.mix(c, Draw.accent, near), k));
            TABS[i].label.draw(g, b[0] + 29, b[1] + 10, Draw.fade(c, k));
        }
        CLOSE_HINT.draw(g, x0 + 14, y0 + winH() - 22, Draw.fade(Draw.DIM, k));
    }

    private static final int[] TAB_ICON = {Icons.TAB_MODULES, Icons.TAB_HUD, Icons.TAB_COSMETICS, Icons.TAB_EMOTES, Icons.TAB_THEMES};

    private void header(GuiGraphics g, Draw.Label title, Draw.Label sub, float k) {
        int x = cx(), y = y0() + 14;
        g.pose().pushMatrix();
        g.pose().translate(x, y);
        g.pose().scale(1.35F, 1.35F);
        title.draw(g, 0, 0, Draw.fade(Draw.TEXT, k));
        g.pose().popMatrix();
        sub.draw(g, x, y + 17, Draw.fade(Draw.SUB, k));
    }

    // ---------------------------------------------------------------- Modules
    private int colW() { return (cw() - GAP) / 2; }
    private int[] rowBox(int i) {
        int col = i % 2, row = i / 2;
        return new int[] {cx() + col * (colW() + GAP), bodyTop() + row * (ROW + GAP) - Math.round(scroll.value()), colW(), ROW};
    }
    private int[] gearBox(int[] r) { return new int[] {r[0] + r[2] - 54, r[1] + 12, 18, 20}; }
    private int[] pillBox(int[] r) { return new int[] {r[0] + r[2] - 32, r[1] + 16, 22, 12}; }

    private void modules(GuiGraphics g, int mx, int my, float k) {
        header(g, T_MODULES, S_MODULES, k);
        int on = 0;
        for (Module m : Settings.ALL) if (m.on) on++;
        if (on != lastOn) { lastOn = on; COUNT.set(on + " of " + Settings.ALL.length + " on"); }
        int px = closeBox()[0] - 10 - COUNT.width() - 14;
        Draw.round(g, px, y0() + 16, COUNT.width() + 14, 16, 8, Draw.fade(Draw.alpha(Draw.accent, 0x2A), k));
        COUNT.draw(g, px + 7, y0() + 20, Draw.fade(Draw.TEXT, k));

        contentH = ((Settings.ALL.length + 1) / 2) * (ROW + GAP) - GAP;
        scroll.to(scrollTarget);
        g.enableScissor(x0() + RAIL + 1, bodyTop() - 2, x0() + winW() - 1, bodyBottom());
        boolean inBody = my >= bodyTop() && my < bodyBottom();
        for (int i = 0; i < Settings.ALL.length; i++) {
            Module m = Settings.ALL[i];
            int[] r = rowBox(i);
            if (r[1] > bodyBottom() || r[1] + r[3] < bodyTop() - 2) continue;
            boolean hot = inBody && in(mx, my, r);
            boolean gearHot = hot && m.options.length > 0 && in(mx, my, gearBox(r));
            m.hover.to(hot ? 1 : 0);
            m.gear.to(gearHot ? 1 : 0);
            m.toggle.to(m.on ? 1 : 0);
            float hv = m.hover.value(), tk = m.toggle.value(), gk = m.gear.value();
            row(g, r, hv, tk, k);
            // icon badge
            Draw.round(g, r[0] + 8, r[1] + 8, 28, 28, 7, Draw.fade(Draw.mix(0x14FFFFFF, Draw.alpha(Draw.accent, 0x48), tk), k));
            Draw.gloss(g, r[0] + 8, r[1] + 8, 28, 7, Draw.fade(Draw.alpha(0xFFFFFF, 0x1C), k));
            Icons.draw(g, m.icon, r[0] + 14, r[1] + 14, 16, Draw.fade(Draw.mix(Draw.SUB, 0xFFFFFFFF, Math.max(tk, hv * 0.6F)), k));
            m.name.draw(g, r[0] + 44, r[1] + 10, Draw.fade(Draw.TEXT, k));
            m.sub.draw(g, r[0] + 44, r[1] + 24, Draw.fade(Draw.SUB, k));
            if (m.options.length > 0) {
                int[] gb = gearBox(r);
                if (gk > 0.01F) Draw.round(g, gb[0], gb[1], gb[2], gb[3], 5, Draw.fade(Draw.alpha(0xFFFFFF, Math.round(0x1A * gk)), k));
                Icons.draw(g, Icons.GEAR, gb[0] + 3, gb[1] + 4, 12, Draw.fade(Draw.mix(Draw.DIM, Draw.TEXT, Math.max(gk, hv * 0.5F)), k));
            }
            int[] pb = pillBox(r);
            Draw.pill(g, pb[0], pb[1], tk, hv, k);
        }
        g.disableScissor();
        scrollbar(g, k);
    }

    /** A 44px row card: glass face, hairline (warmer when on), top highlight. */
    private void row(GuiGraphics g, int[] r, float hover, float on, float k) {
        Draw.round(g, r[0], r[1], r[2], r[3], 8, Draw.fade(Draw.mix(Draw.CARD, Draw.CARD_HOVER, hover), k));
        Draw.ring(g, r[0], r[1], r[2], r[3], 8, Draw.fade(Draw.mix(Draw.EDGE, Draw.alpha(Draw.accent, 0x70), on * 0.8F), k));
        Draw.gloss(g, r[0], r[1], r[2], 8, Draw.fade(Draw.mix(Draw.alpha(0xFFFFFF, 0x14), Draw.GLOSS, hover), k));
    }

    private void scrollbar(GuiGraphics g, float k) {
        int view = bodyBottom() - bodyTop();
        if (contentH <= view) return;
        int x = x0() + winW() - 8, track = view - 4;
        int bar = Math.max(20, track * view / contentH);
        int y = bodyTop() + Math.round((track - bar) * (scroll.value() / (contentH - view)));
        Draw.round(g, x, y, 3, bar, 1, Draw.fade(0x40FFFFFF, k));
    }

    // ---------------------------------------------------------------- a module's settings
    private int[] optBox(int i) { return new int[] {cx(), bodyTop() + i * 38 - Math.round(scroll.value()), cw(), 32}; }

    private void settings(GuiGraphics g, int mx, int my, float k) {
        Module m = settingsFor;
        int x = cx(), y = y0() + 14;
        int[] back = backBox();
        boolean bh = in(mx, my, back);
        Icons.draw(g, Icons.BACK, x - 3, y + 2, 12, Draw.fade(bh ? Draw.TEXT : Draw.SUB, k));
        BACK.draw(g, x + 11, y + 4, Draw.fade(bh ? Draw.TEXT : Draw.SUB, k));
        g.pose().pushMatrix();
        g.pose().translate(x, y + 17);
        g.pose().scale(1.35F, 1.35F);
        m.name.draw(g, 0, 0, Draw.fade(Draw.TEXT, k));
        g.pose().popMatrix();
        m.sub.draw(g, x + Math.round(m.name.width() * 1.35F) + 8, y + 21, Draw.fade(Draw.SUB, k));

        int rows = 1 + m.options.length + (m.hud ? 1 : 0);
        contentH = rows * 38 - 6;
        scroll.to(scrollTarget);
        g.enableScissor(x0() + RAIL + 1, bodyTop() - 2, x0() + winW() - 1, bodyBottom());
        boolean inBody = my >= bodyTop() && my < bodyBottom();
        // Enabled
        int[] r = optBox(0);
        m.hover.to(inBody && in(mx, my, r) ? 1 : 0);
        m.toggle.to(m.on ? 1 : 0);
        row(g, r, m.hover.value(), 0, k);
        ENABLED.draw(g, r[0] + 12, r[1] + 12, Draw.fade(Draw.TEXT, k));
        Draw.pill(g, r[0] + r[2] - 34, r[1] + 10, m.toggle.value(), m.hover.value(), k);
        for (int i = 0; i < m.options.length; i++) {
            Module.Option op = m.options[i];
            int[] b = optBox(i + 1);
            op.hover.to(inBody && in(mx, my, b) ? 1 : 0);
            float hv = op.hover.value();
            row(g, b, hv, 0, k);
            op.label.draw(g, b[0] + 12, b[1] + 12, Draw.fade(Draw.TEXT, k));
            int right = b[0] + b[2] - 12;
            switch (op.kind) {
                case BOOL -> { op.anim.to(op.value >= 0.5F ? 1 : 0); Draw.pill(g, right - 22, b[1] + 10, op.anim.value(), hv, k); }
                case CHOICE -> {
                    if (op.swatches != null) {
                        for (int c = op.swatches.length - 1, sx = right - 14; c >= 0; c--, sx -= 18) {
                            boolean sel = Math.round(op.value) == c;
                            if (sel) Draw.ring(g, sx - 2, b[1] + 8, 16, 16, 8, Draw.fade(0xFFFFFFFF, k));
                            Draw.round(g, sx, b[1] + 10, 12, 12, 6, Draw.fade(op.swatches[c], k));
                        }
                    } else {
                        Draw.Label v = op.choices[Math.round(op.value)];
                        int vx = right - 8 - v.width();
                        Icons.draw(g, Icons.RIGHT, right - 7, b[1] + 11, 10, Draw.fade(Draw.mix(Draw.DIM, Draw.accent, hv), k));
                        v.draw(g, vx, b[1] + 12, Draw.fade(Draw.TEXT, k));
                        Icons.draw(g, Icons.LEFT, vx - 12, b[1] + 11, 10, Draw.fade(Draw.mix(Draw.DIM, Draw.accent, hv), k));
                    }
                }
                case SLIDER -> {
                    int tw = 120, tx = right - tw, ty = b[1] + 15;
                    float f = (op.value - op.min) / (op.max - op.min);
                    op.anim.to(f);
                    float a = Math.max(0F, Math.min(1F, op.anim.value()));
                    Draw.round(g, tx, ty, tw, 3, 1, Draw.fade(0x30FFFFFF, k));
                    Draw.round(g, tx, ty, Math.max(2, Math.round(tw * a)), 3, 1, Draw.fade(Draw.accent, k));
                    int kx = tx + Math.round(tw * a) - 4;
                    Draw.round(g, kx, ty - 3, 9, 9, 4, Draw.fade(0xFFFFFFFF, k));
                    op.valueLabel.draw(g, tx - 8 - op.valueLabel.width(), b[1] + 12, Draw.fade(Draw.SUB, k));
                }
            }
        }
        if (m.hud) {
            int[] b = optBox(1 + m.options.length);
            row(g, b, 0, 0, k);
            POSITION.draw(g, b[0] + 12, b[1] + 12, Draw.fade(Draw.TEXT, k));
            int[] eb = editBox(b);
            button(g, eb, Icons.MOVE, EDIT, true, in(mx, my, eb), 0, k);
        }
        g.disableScissor();
        scrollbar(g, k);
    }

    private int[] backBox() { return new int[] {cx() - 2, y0() + 14, 60, 14}; }
    private int[] editBox(int[] row) { return new int[] {row[0] + row[2] - 76, row[1] + 7, 64, 18}; }

    // ---------------------------------------------------------------- HUD Editor tab
    private int[] openEditorBox() { return new int[] {cx(), bodyTop() + 74, 130, 22}; }
    private int[] resetBox() { return new int[] {cx() + 138, bodyTop() + 74, 100, 22}; }
    private int[] gridRow() { return new int[] {cx(), bodyTop() + 110, cw(), 32}; }

    private void hudTab(GuiGraphics g, int mx, int my, float k) {
        header(g, T_HUD, S_HUD, k);
        int x = cx(), y = bodyTop();
        // a little picture of a screen with your pieces on it
        int pw = 92, ph = 52, pxx = x + cw() - pw;
        Draw.round(g, pxx, y, pw, ph, 6, Draw.fade(0x22000000, k));
        Draw.ring(g, pxx, y, pw, ph, 6, Draw.fade(Draw.EDGE, k));
        for (Module m : Settings.ALL) {
            if (!m.hud || !m.on) continue;
            int mw = Math.max(4, Math.round(m.w * m.scale * pw / (float) Math.max(1, width))), mh = Math.max(3, Math.round(m.h * m.scale * ph / (float) Math.max(1, height)));
            int mxp = pxx + 2 + Math.round(m.fx * (pw - 4 - mw)), myp = y + 2 + Math.round(m.fy * (ph - 4 - mh));
            Draw.round(g, mxp, myp, mw, mh, 1, Draw.fade(Draw.alpha(Draw.accent, 0xA0), k));
        }
        HUD_LINE1.draw(g, x, y + 8, Draw.fade(Draw.SUB, k));
        HUD_LINE2.draw(g, x, y + 20, Draw.fade(Draw.SUB, k));
        int[] ob = openEditorBox(), rb = resetBox();
        btnHover[0].to(in(mx, my, ob) ? 1 : 0);
        btnHover[1].to(in(mx, my, rb) ? 1 : 0);
        button(g, ob, Icons.MOVE, OPEN_EDITOR, true, false, btnHover[0].value(), k);
        button(g, rb, Icons.RESET, RESET, false, false, btnHover[1].value(), k);
        int[] gr = gridRow();
        row(g, gr, in(mx, my, gr) ? 1 : 0, 0, k);
        GRID.draw(g, gr[0] + 12, gr[1] + 12, Draw.fade(Draw.TEXT, k));
        if (Settings.grid != lastGrid) { lastGrid = Settings.grid; GRID_V.set(Settings.grid == 0 ? "Off" : Settings.grid + " px"); }
        int right = gr[0] + gr[2] - 12, vx = right - 8 - GRID_V.width();
        Icons.draw(g, Icons.RIGHT, right - 7, gr[1] + 11, 10, Draw.fade(Draw.SUB, k));
        GRID_V.draw(g, vx, gr[1] + 12, Draw.fade(Draw.TEXT, k));
        Icons.draw(g, Icons.LEFT, vx - 12, gr[1] + 11, 10, Draw.fade(Draw.SUB, k));
    }

    private void button(GuiGraphics g, int[] b, Draw.Label label, boolean primary, boolean hotNow, float hover, float k) {
        button(g, b, -1, label, primary, hotNow, hover, k);
    }

    /** A glass button; with an icon, the icon and label are centred together. */
    private void button(GuiGraphics g, int[] b, int icon, Draw.Label label, boolean primary, boolean hotNow, float hover, float k) {
        float hv = Math.max(hover, hotNow ? 1 : 0);
        int face = primary ? Draw.mix(Draw.alpha(Draw.accent, 0xE0), Draw.alpha(Draw.mix(Draw.accent, 0xFFFFFFFF, 0.15F), 0xFF), hv) : Draw.mix(Draw.CARD, Draw.CARD_HOVER, hv);
        Draw.round(g, b[0], b[1], b[2], b[3], 6, Draw.fade(face, k));
        if (!primary) Draw.ring(g, b[0], b[1], b[2], b[3], 6, Draw.fade(Draw.EDGE, k));
        Draw.gloss(g, b[0], b[1], b[2], 6, Draw.fade(primary ? 0x40FFFFFF : Draw.GLOSS, k));
        int w = label.width() + (icon >= 0 ? 14 : 0), x = b[0] + (b[2] - w) / 2;
        if (icon >= 0) { Icons.draw(g, icon, x, b[1] + (b[3] - 10) / 2, 10, Draw.fade(Draw.TEXT, k)); x += 14; }
        label.draw(g, x, b[1] + (b[3] - 8) / 2, Draw.fade(Draw.TEXT, k));
    }

    // ---------------------------------------------------------------- Cosmetics
    private int[] othersRow() { int pw = 132; return new int[] {cx() + pw + 10, bodyBottom() - 54, cw() - pw - 10, 36}; }

    private void cosmetics(GuiGraphics g, int mx, int my, float k) {
        header(g, T_COS, S_COS, k);
        if (!CosmeticsBridge.available()) { missing(g, k); return; }
        int x = cx(), top = bodyTop(), bottom = bodyBottom(), pw = 132;
        // you, turning to follow the mouse
        Draw.round(g, x, top, pw, bottom - top, 8, Draw.fade(0x26000000, k));
        g.fillGradient(x + 1, top + 1, x + pw - 1, bottom - 1, Draw.fade(Draw.alpha(Draw.accent, 0x26), k), 0x00000000);
        Draw.ring(g, x, top, pw, bottom - top, 8, Draw.fade(Draw.EDGE, k));
        g.fill(x + 16, bottom - 20, x + pw - 16, bottom - 19, Draw.fade(Draw.alpha(Draw.accent, 0x70), k));
        if (minecraft.player != null && still)
            InventoryScreen.renderEntityInInventoryFollowsMouse(g, x + 2, top + 2, x + pw - 2, bottom - 18, Math.min(68, (bottom - top) * 10 / 36), 0.0625F, mx, my, minecraft.player);
        int lx = x + pw + 10, lw = cw() - pw - 10, ly = top;
        if (wornName.length == 0) NOTHING.draw(g, lx + 2, ly + 4, Draw.fade(Draw.SUB, k));
        for (int i = 0; i < wornName.length; i++) {
            int ry = ly + i * 30;
            if (ry + 26 > othersRow()[1] - 22) break;
            int[] r = {lx, ry, lw, 26};
            row(g, r, 0, 0, k);
            wornName[i].draw(g, lx + 10, ry + 9, Draw.fade(Draw.TEXT, k));
            wornStyle[i].draw(g, lx + 16 + wornName[i].width(), ry + 9, Draw.fade(Draw.SUB, k));
            Draw.round(g, lx + lw - 32, ry + 7, 12, 12, 6, Draw.fade(wornColors[i][0], k));
            Draw.round(g, lx + lw - 17, ry + 7, 12, 12, 6, Draw.fade(wornColors[i][1], k));
        }
        int[] or = othersRow();
        boolean hot = in(mx, my, or);
        othersToggle.to(CosmeticsBridge.showOthers() ? 1 : 0);
        row(g, or, hot ? 1 : 0, 0, k);
        OTHERS.draw(g, or[0] + 10, or[1] + 7, Draw.fade(Draw.TEXT, k));
        OTHERS_SUB.draw(g, or[0] + 10, or[1] + 20, Draw.fade(Draw.SUB, k));
        Draw.pill(g, or[0] + or[2] - 32, or[1] + 12, othersToggle.value(), hot ? 1 : 0, k);
        STUDIO.draw(g, lx + 2, bottom - 12, Draw.fade(Draw.DIM, k));
    }

    private void missing(GuiGraphics g, float k) {
        int cy = (bodyTop() + bodyBottom()) / 2 - 12;
        int x = cx() + (cw() - NO_COS.width()) / 2;
        NO_COS.draw(g, x, cy, Draw.fade(Draw.TEXT, k));
        NO_COS2.draw(g, cx() + (cw() - NO_COS2.width()) / 2, cy + 14, Draw.fade(Draw.SUB, k));
    }

    // ---------------------------------------------------------------- Emotes
    private int[] slotBox(int i) {
        int col = i % 2, row = i / 2;
        return new int[] {cx() + col * (colW() + GAP), bodyTop() + row * (ROW + GAP), colW(), ROW};
    }
    private int[] stopBox() { return new int[] {cx(), bodyTop() + 4 * (ROW + GAP) + 2, 92, 20}; }

    private void emotes(GuiGraphics g, int mx, int my, float k) {
        header(g, T_EMO, S_EMO, k);
        if (!CosmeticsBridge.available()) { missing(g, k); return; }
        for (int i = 0; i < 8; i++) {
            int[] r = slotBox(i);
            if (r[1] + r[3] > bodyBottom() - 24) break;
            boolean has = i < wheel.length && wheel[i] != null;
            slotHover[i].to(has && in(mx, my, r) ? 1 : 0);
            float hv = slotHover[i].value();
            row(g, r, hv, has ? hv : 0, k);
            Draw.round(g, r[0] + 8, r[1] + 8, 28, 28, 7, Draw.fade(has ? Draw.mix(Draw.alpha(Draw.accent, 0x38), Draw.alpha(Draw.accent, 0xE0), hv) : 0x10FFFFFF, k));
            Draw.gloss(g, r[0] + 8, r[1] + 8, 28, 7, Draw.fade(0x22FFFFFF, k));
            NUMS[i].draw(g, r[0] + 22 - NUMS[i].width() / 2, r[1] + 18, Draw.fade(has ? Draw.TEXT : Draw.DIM, k));
            if (has) {
                emoteNames[i].draw(g, r[0] + 44, r[1] + 10, Draw.fade(Draw.TEXT, k));
                PLAY.draw(g, r[0] + 44, r[1] + 24, Draw.fade(Draw.mix(Draw.SUB, Draw.accent, hv), k));
                // a play button that lights up on hover
                Icons.draw(g, Icons.PLAY, r[0] + r[2] - 26, r[1] + 15, 14, Draw.fade(Draw.mix(Draw.DIM, Draw.TEXT, hv), k));
            } else EMPTY.draw(g, r[0] + 44, r[1] + 17, Draw.fade(Draw.DIM, k));
        }
        int[] sb = stopBox();
        btnHover[2].to(in(mx, my, sb) ? 1 : 0);
        button(g, sb, Icons.STOP, STOP, false, false, btnHover[2].value(), k);
        WHEEL_HINT.draw(g, sb[0] + sb[2] + 10, sb[1] + 6, Draw.fade(Draw.DIM, k));
    }

    // ---------------------------------------------------------------- Themes
    private int[] themeBox(int i) {
        int col = i % 2, row = i / 2, h = 78;
        return new int[] {cx() + col * (colW() + GAP), bodyTop() + row * (h + GAP), colW(), h};
    }

    private void themes(GuiGraphics g, int mx, int my, float k) {
        header(g, T_THE, S_THE, k);
        int current = Draw.themeIndex(Settings.theme);
        for (int i = 0; i < Draw.THEMES.length; i++) {
            int[] r = themeBox(i);
            Draw.Theme t = Draw.THEMES[i];
            boolean sel = i == current;
            themeHover[i].to(in(mx, my, r) ? 1 : 0);
            float hv = themeHover[i].value();
            Draw.round(g, r[0], r[1], r[2], r[3], 9, Draw.fade(Draw.mix(Draw.CARD, Draw.CARD_HOVER, hv), k));
            // the colour band
            Draw.round(g, r[0] + 6, r[1] + 6, r[2] - 12, 30, 6, Draw.fade(0xFF0B0A12, k));
            g.fillGradient(r[0] + 7, r[1] + 7, r[0] + r[2] - 7, r[1] + 35, Draw.fade(Draw.alpha(t.accent(), 0xE0), k), Draw.fade(Draw.alpha(Draw.mix(t.accent(), 0xFF0B0A12, 0.6F), 0xE0), k));
            Draw.gloss(g, r[0] + 6, r[1] + 6, r[2] - 12, 6, Draw.fade(0x40FFFFFF, k));
            THEME_NAME[i].draw(g, r[0] + 10, r[1] + 44, Draw.fade(Draw.TEXT, k));
            THEME_LINE[i].draw(g, r[0] + 10, r[1] + 58, Draw.fade(Draw.SUB, k));
            if (sel) {
                Draw.ring(g, r[0], r[1], r[2], r[3], 9, Draw.fade(Draw.alpha(t.accent(), 0xE0), k));
                Draw.glow(g, r[0], r[1], r[2], r[3], 9, t.accent(), k);
                Draw.round(g, r[0] + r[2] - 24, r[1] + 46, 14, 14, 7, Draw.fade(t.accent(), k));
                Icons.draw(g, Icons.CHECK, r[0] + r[2] - 22, r[1] + 48, 10, Draw.fade(0xFFFFFFFF, k));
            } else {
                Draw.ring(g, r[0], r[1], r[2], r[3], 9, Draw.fade(Draw.mix(Draw.EDGE, Draw.alpha(t.accent(), 0x80), hv), k));
            }
            Draw.gloss(g, r[0], r[1], r[2], 9, Draw.fade(Draw.GLOSS, k));
        }
    }

    // ---------------------------------------------------------------- input
    private static boolean in(double mx, double my, int[] b) { return mx >= b[0] && my >= b[1] && mx < b[0] + b[2] && my < b[1] + b[3]; }

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
        if (closing || open.value() < 0.6F) return true;
        double mx = e.x(), my = e.y();
        if (e.button() != 0) return super.mouseClicked(e, doubleClick);
        if (in(mx, my, closeBox())) { closing = true; open.to(0); return true; }
        for (int i = 0; i < TABS.length; i++) if (in(mx, my, tabBox(i))) { if (TABS[i] != tab || settingsFor != null) enterTab(TABS[i]); return true; }
        boolean inBody = my >= bodyTop() && my < bodyBottom();
        switch (tab) {
            case MODULES -> {
                if (settingsFor != null) return clickSettings(mx, my, inBody);
                if (!inBody) break;
                for (int i = 0; i < Settings.ALL.length; i++) {
                    Module m = Settings.ALL[i];
                    int[] r = rowBox(i);
                    if (!in(mx, my, r)) continue;
                    if (m.options.length > 0 && in(mx, my, gearBox(r))) { settingsFor = m; tabIn.snap(0).to(1); scroll.snap(0); scrollTarget = 0; logged = false; }
                    else { m.on = !m.on; Settings.changed(); }
                    return true;
                }
            }
            case HUD -> {
                if (in(mx, my, openEditorBox())) { openEditor(); return true; }
                if (in(mx, my, resetBox())) { Settings.resetLayout(); return true; }
                int[] gr = gridRow();
                if (in(mx, my, gr)) {
                    boolean left = mx < gr[0] + gr[2] - 40;
                    int[] steps = {0, 4, 8, 16};
                    int idx = 0;
                    for (int i = 0; i < steps.length; i++) if (steps[i] == Settings.grid) idx = i;
                    Settings.grid = steps[(idx + (left ? steps.length - 1 : 1)) % steps.length];
                    Settings.changed();
                    return true;
                }
            }
            case COSMETICS -> {
                if (CosmeticsBridge.available() && in(mx, my, othersRow())) { CosmeticsBridge.setShowOthers(!CosmeticsBridge.showOthers()); return true; }
            }
            case EMOTES -> {
                for (int i = 0; i < 8; i++) if (in(mx, my, slotBox(i)) && i < wheel.length && wheel[i] != null) { playEmote(i); return true; }
                if (in(mx, my, stopBox())) { CosmeticsBridge.stop(); return true; }
            }
            case THEMES -> {
                for (int i = 0; i < Draw.THEMES.length; i++) if (in(mx, my, themeBox(i))) {
                    Settings.setTheme(Draw.THEMES[i].id());
                    CosmeticsBridge.useTheme(Draw.THEMES[i].id());
                    return true;
                }
            }
        }
        return super.mouseClicked(e, doubleClick);
    }

    private boolean clickSettings(double mx, double my, boolean inBody) {
        Module m = settingsFor;
        if (in(mx, my, backBox())) { settingsFor = null; tabIn.snap(0).to(1); scroll.snap(0); scrollTarget = 0; logged = false; return true; }
        if (!inBody) return true;
        if (in(mx, my, optBox(0))) { m.on = !m.on; Settings.changed(); return true; }
        for (int i = 0; i < m.options.length; i++) {
            Module.Option op = m.options[i];
            int[] b = optBox(i + 1);
            if (!in(mx, my, b)) continue;
            int right = b[0] + b[2] - 12;
            switch (op.kind) {
                case BOOL -> op.set(op.value >= 0.5F ? 0 : 1);
                case CHOICE -> {
                    if (op.swatches != null) {
                        for (int c = op.swatches.length - 1, sx = right - 14; c >= 0; c--, sx -= 18)
                            if (mx >= sx - 3 && mx < sx + 15) { op.set(c); break; }
                    } else op.cycle(mx < right - 40 ? -1 : 1);
                }
                case SLIDER -> { draggingSlider = op; slide(op, mx, right); }
            }
            Settings.changed();
            return true;
        }
        if (m.hud) {
            int[] b = optBox(1 + m.options.length);
            if (in(mx, my, editBox(b))) { openEditor(); return true; }
        }
        return true;
    }

    private void slide(Module.Option op, double mx, int right) {
        int tw = 120, tx = right - tw;
        float f = (float) Math.max(0, Math.min(1, (mx - tx) / tw));
        op.set(op.min + f * (op.max - op.min));
        Settings.changed();
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
        if (draggingSlider != null) { slide(draggingSlider, e.x(), cx() + cw() - 12); return true; }
        return super.mouseDragged(e, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent e) {
        draggingSlider = null;
        return super.mouseReleased(e);
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double sx, double sy) {
        int view = bodyBottom() - bodyTop();
        if (contentH > view && sy != 0) {
            scrollTarget = Math.max(0, Math.min(contentH - view, scrollTarget - (float) sy * 24));
            return true;
        }
        return super.mouseScrolled(mx, my, sx, sy);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        int key = e.key();
        if (VoidscarClient.menuKey != null && net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper.getBoundKeyOf(VoidscarClient.menuKey).getValue() == key || key == GLFW.GLFW_KEY_ESCAPE) { onClose(); return true; }
        if (tab == Tab.EMOTES && key >= GLFW.GLFW_KEY_1 && key <= GLFW.GLFW_KEY_8) {
            int i = key - GLFW.GLFW_KEY_1;
            if (i < wheel.length && wheel[i] != null) playEmote(i);
            return true;
        }
        return super.keyPressed(e);
    }

    private void playEmote(int i) {
        CosmeticsBridge.play(wheel[i]);
        closing = true;
        open.to(0);
    }

    private void openEditor() {
        Settings.saveIfChanged();
        Minecraft.getInstance().setScreen(new HudEditorScreen(this));
    }

    // ---------------------------------------------------------------- for the in-game screenshot tests
    private void logLayout() {
        logged = true;
        for (int i = 0; i < TABS.length; i++) VoidscarClient.widget("tab:" + TABS[i].label.text(), tabBox(i));
        VoidscarClient.widget("close", closeBox());
        if (tab == Tab.MODULES && settingsFor == null) for (int i = 0; i < Settings.ALL.length; i++) {
            int[] r = rowBox(i);
            VoidscarClient.widget("mod:" + Settings.ALL[i].id, r);
            if (Settings.ALL[i].options.length > 0) VoidscarClient.widget("gear:" + Settings.ALL[i].id, gearBox(r));
        }
        if (tab == Tab.MODULES && settingsFor != null) {
            VoidscarClient.widget("back", backBox());
            for (int i = 0; i < settingsFor.options.length; i++) VoidscarClient.widget("opt:" + settingsFor.options[i].key, optBox(i + 1));
        }
        if (tab == Tab.HUD) { VoidscarClient.widget("hud:open", openEditorBox()); VoidscarClient.widget("hud:reset", resetBox()); VoidscarClient.widget("hud:grid", gridRow()); }
        if (tab == Tab.COSMETICS) VoidscarClient.widget("cos:others", othersRow());
        if (tab == Tab.EMOTES) { for (int i = 0; i < 8; i++) VoidscarClient.widget("emote#" + i, slotBox(i)); VoidscarClient.widget("emote:stop", stopBox()); }
        if (tab == Tab.THEMES) for (int i = 0; i < Draw.THEMES.length; i++) VoidscarClient.widget("theme:" + Draw.THEMES[i].id(), themeBox(i));
    }
}
