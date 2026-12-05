package net.voidscar.cosmetics;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;

/** "Kicked by Voidscar Staff: <reason>" or "Banned from Voidscar: <reason>", on Voidscar glass. */
final class ModerationScreen extends Screen {
    private final Moderation.Notice notice;
    private List<FormattedCharSequence> lines = List.of();

    ModerationScreen(Moderation.Notice notice) {
        super(Component.literal(notice.ban() ? "Banned from Voidscar" : "Kicked by Voidscar Staff"));
        this.notice = notice;
    }

    private int panelW() { return Math.min(320, width - 40); }
    private int panelH() { return 92 + lines.size() * 10 + (notice.ban() ? 12 : 0); }

    @Override
    protected void init() {
        lines = font.split(Component.literal(notice.reason()), panelW() - 32);
        int w = panelW(), x = (width - w) / 2, y = (height - panelH()) / 2;
        int by = y + panelH() - 30, bw = (w - 36) / 2;
        addRenderableWidget(Button.builder(Component.literal("Server list"), b -> minecraft.setScreen(new JoinMultiplayerScreen(new TitleScreen())))
            .bounds(x + 14, by, bw, 20).build());
        addRenderableWidget(Button.builder(Component.literal("Title screen"), b -> minecraft.setScreen(new TitleScreen()))
            .bounds(x + 22 + bw, by, bw, 20).build());
    }

    @Override
    public boolean shouldCloseOnEsc() { return false; }

    /** The panel is part of the background, so the buttons draw on top of it. */
    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float delta) {
        super.renderBackground(g, mx, my, delta);
        int w = panelW(), h = panelH(), x = (width - w) / 2, y = (height - h) / 2;
        int accent = notice.ban() ? 0xFFF43F5E : Theme.primary();
        // glass panel, a 1px highlight along the top, and an accent edge
        Glass.fill(g, x, y, w, h, 10, Glass.GLASS);
        Glass.ring(g, x, y, w, h, 10, Glass.alpha(accent, 0x90));
        g.fill(x + 10, y + 1, x + w - 10, y + 2, 0x24FFFFFF);
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float delta) {
        super.render(g, mx, my, delta);
        int w = panelW(), h = panelH(), y = (height - h) / 2;
        int accent = notice.ban() ? 0xFFF43F5E : Theme.primary();
        g.drawCenteredString(font, Component.literal(notice.ban() ? "Banned from Voidscar" : "Kicked by Voidscar Staff").withStyle(st -> st.withBold(true)), width / 2, y + 16, accent);
        g.drawCenteredString(font, "Reason", width / 2, y + 36, 0xFF9A95AE);
        int ly = y + 50;
        for (FormattedCharSequence line : lines) { g.drawCenteredString(font, line, width / 2, ly, 0xFFF4F2FA); ly += 10; }
        if (notice.ban()) {
            String until = notice.until() <= 0 ? "This ban is permanent." : "Until " + new SimpleDateFormat("d MMM yyyy, HH:mm").format(new Date(notice.until()));
            g.drawCenteredString(font, until, width / 2, ly + 4, 0xFF9A95AE);
        }
    }
}
