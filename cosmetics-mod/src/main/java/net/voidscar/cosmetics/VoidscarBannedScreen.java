package net.voidscar.cosmetics;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;

/**
 * Banned from Voidscar: the Voidscar emblem, the reason, when it ends with a live countdown, and one
 * button, Quit Game. It can't be closed (no Esc, no back), and Moderation puts it back if anything
 * else opens while the ban lasts. When the ban ends (or staff lift it) it goes to the title screen.
 */
public final class VoidscarBannedScreen extends Screen {
    private static final int RED = 0xFFF43F5E;
    private List<FormattedCharSequence> lines = List.of();
    private String lastReason = null;
    private long lastShown = -1;
    private String countdown = "";

    VoidscarBannedScreen() { super(Component.literal("Banned from Voidscar")); }

    private int panelW() { return Math.min(340, width - 40); }
    private int panelH() { return 156 + lines.size() * 10; }

    @Override
    protected void init() {
        lastReason = Moderation.reason();
        lines = font.split(Component.literal(lastReason == null || lastReason.isBlank() ? "No reason given" : lastReason), panelW() - 40);
        int w = panelW(), x = (width - w) / 2, y = (height - panelH()) / 2;
        addRenderableWidget(Button.builder(Component.literal("Quit Game"), b -> minecraft.stop())
            .bounds(x + (w - 150) / 2, y + panelH() - 32, 150, 20).build());
        if (VoidscarCosmetics.TESTING) VoidscarCosmetics.LOG.info("[Voidscar] widget \"Quit Game\" {} {} 150 20", x + (w - 150) / 2, y + panelH() - 32);
    }

    @Override public boolean shouldCloseOnEsc() { return false; }
    @Override public void onClose() { /* there's no way out but Quit Game */ }
    @Override public boolean isPauseScreen() { return false; }

    @Override
    public boolean keyPressed(KeyEvent e) {
        // only the button works; Esc and every shortcut are ignored
        return super.keyPressed(e) || true;
    }

    @Override
    public void tick() {
        if (!Moderation.banned()) { minecraft.setScreen(new TitleScreen()); return; }
        if (!java.util.Objects.equals(lastReason, Moderation.reason())) rebuildWidgets(); // the reason changed (a fresher answer)
    }

    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float delta) {
        g.fill(0, 0, width, height, 0xFF08060E); // obsidian: nothing of the game behind it
        int w = panelW(), h = panelH(), x = (width - w) / 2, y = (height - h) / 2;
        Glass.fill(g, x, y, w, h, 10, Glass.GLASS);
        Glass.ring(g, x, y, w, h, 10, Glass.alpha(RED, 0x90));
        g.fill(x + 10, y + 1, x + w - 10, y + 2, 0x24FFFFFF);
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float delta) {
        super.render(g, mx, my, delta);
        int h = panelH(), y = (height - h) / 2, cx = width / 2;
        // the emblem, with a soft red glow
        int e = 32, ex = cx - e / 2, ey = y + 14;
        for (int k = 3; k >= 1; k--) Glass.fill(g, ex - k * 3, ey - k * 3, e + k * 6, e + k * 6, e / 2 + k * 3, Glass.alpha(RED, 10 + 6 * (3 - k)));
        g.blit(RenderPipelines.GUI_TEXTURED, Atmosphere.EMBLEM, ex, ey, 0F, 0F, e, e, 128, 128, 128, 128, 0xFFFFFFFF);
        g.drawCenteredString(font, Component.literal("Banned from Voidscar").withStyle(st -> st.withBold(true)), cx, y + 54, RED);
        g.drawCenteredString(font, "Reason", cx, y + 72, 0xFF9A95AE);
        int ly = y + 84;
        for (FormattedCharSequence line : lines) { g.drawCenteredString(font, line, cx, ly, 0xFFF4F2FA); ly += 10; }
        long until = Moderation.until();
        long now = System.currentTimeMillis();
        if (until > 0) {
            long left = Math.max(0, (until - now) / 1000);
            if (left != lastShown) {
                lastShown = left;
                long d = left / 86400, hh = left % 86400 / 3600, mm = left % 3600 / 60, ss = left % 60;
                countdown = "Ends in " + (d > 0 ? d + "d " : "") + String.format("%02d:%02d:%02d", hh, mm, ss)
                    + "  (" + new SimpleDateFormat("d MMM yyyy, HH:mm").format(new Date(until)) + ")";
            }
            g.drawCenteredString(font, countdown, cx, ly + 6, 0xFFF4F2FA);
        } else {
            g.drawCenteredString(font, "This ban is permanent.", cx, ly + 6, 0xFFF4F2FA);
        }
        g.drawCenteredString(font, "You can't join servers or open worlds while it lasts.", cx, ly + 20, 0xFF6C6880);
    }
}
