package net.voidscar.cosmetics;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/**
 * "Voidscar Cosmetics & Emotes": a small screen with the theme picker, your walk style and your
 * emote wheel. Your look itself is changed in Voidscar Launcher (Cosmetics), which has the 3D studio.
 */
final class VoidscarScreen extends Screen {
    private final Screen back;

    VoidscarScreen(Screen back) {
        super(Component.literal("Voidscar Cosmetics & Emotes"));
        this.back = back;
    }

    private int panelW() { return Math.min(320, width - 40); }
    private int left() { return width / 2 - panelW() / 2; }
    private int top() { return Math.max(24, height / 2 - 112); }

    @Override
    protected void init() {
        int x = left(), y = top() + 34, w = panelW();
        int n = 0;
        for (Theme.Preset p : Theme.PRESETS) {
            if ("custom".equals(p.id()) && !"custom".equals(Theme.id())) continue; // custom colours are set in the launcher
            int col = n % 2, row = n / 2, bw = (w - 6) / 2;
            addRenderableWidget(Button.builder(Component.literal("    " + p.name()), b -> { Theme.use(p); rebuildWidgets(); })
                .bounds(x + col * (bw + 6), y + row * 24, bw, 20).build());
            n++;
        }
        int by = top() + 196;
        if (minecraft.level != null) {
            addRenderableWidget(Button.builder(Component.literal("Emote wheel (B)"), b -> openWheel())
                .bounds(x, by, (w - 6) / 2, 20).build());
            addRenderableWidget(Button.builder(Component.literal("Done"), b -> onClose()).bounds(x + (w - 6) / 2 + 6, by, (w - 6) / 2, 20).build());
        } else {
            addRenderableWidget(Button.builder(Component.literal("Done"), b -> onClose()).bounds(x, by, w, 20).build());
        }
    }

    private void openWheel() {
        minecraft.setScreen(null);
        minecraft.setScreen(new EmoteWheelScreen(-1, Theme.primary()));
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float delta) {
        super.render(g, mx, my, delta);
        int x = left(), y = top(), w = panelW();
        g.drawString(font, title, x, y + 4, 0xFFF4F0FF, true);
        g.drawString(font, "Theme · " + Theme.name(), x, y + 20, Glass.alpha(Glass.mix(Theme.accent(), 0xFFFFFF, 0.4F), 0xE0), false);
        // a colour dot on each theme button
        int n = 0;
        for (Theme.Preset p : Theme.PRESETS) {
            if ("custom".equals(p.id()) && !"custom".equals(Theme.id())) continue;
            int col = n % 2, row = n / 2, bw = (w - 6) / 2;
            int bx = x + col * (bw + 6) + 7, byy = y + 34 + row * 24 + 6;
            int c1 = "custom".equals(p.id()) ? Theme.primary() : p.primary(), c2 = "custom".equals(p.id()) ? Theme.accent() : p.accent();
            Glass.fill(g, bx, byy, 8, 8, 4, 0xFF000000 | c1);
            Glass.fill(g, bx + 4, byy + 4, 5, 5, 2, 0xFF000000 | c2);
            if (p.id().equals(Theme.id())) Glass.ring(g, bx - 2, byy - 2, 12, 12, 6, 0xFFFFFFFF);
            n++;
        }
        // your walk and wheel, as set in the launcher
        int ly = y + 34 + ((n + 1) / 2) * 24 + 8;
        Cosmetics.Look me = Cosmetics.mine() == null ? null : Cosmetics.forUuid(Cosmetics.mine());
        Anim.Walk walk = me == null ? null : Anim.walk(me.walk().style());
        g.drawString(font, "Walk style: " + (walk == null ? "Default" : walk.name()), x, ly, 0xFFE9E4F5, false);
        StringBuilder wheel = new StringBuilder("Wheel: ");
        String[] ids = Cosmetics.wheel();
        boolean any = false;
        for (String id : ids) { Anim.Emote e = Anim.emote(id); if (e != null) { wheel.append(any ? ", " : "").append(e.name()); any = true; } }
        if (!any) wheel.append("empty");
        for (var line : font.split(Component.literal(wheel.toString()), w)) { ly += 11; g.drawString(font, line, x, ly, 0xFFB9B1CC, false); }
        g.drawString(font, "Change your look, walk and wheel in Voidscar Launcher → Cosmetics.", x, top() + 222, 0x90E9E4F5, false);
    }

    @Override
    public void onClose() { minecraft.setScreen(back); }

    @Override
    public boolean isPauseScreen() { return back != null && minecraft.level != null && minecraft.getSingleplayerServer() != null; }
}
