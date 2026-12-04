package net.voidscar.cosmetics;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.util.Mth;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import org.lwjgl.glfw.GLFW;

/**
 * The emote wheel: hold B, point at an emote, let go (or click it). Six slots round a ring, in the
 * order you set them in the launcher (Cosmetics → Emotes). Nothing else: no menu, no settings.
 */
final class EmoteWheelScreen extends Screen {
    private static final long OPEN_MS = 140;
    private final int keyCode;
    private final long opened = System.currentTimeMillis();
    private final int accent;

    EmoteWheelScreen(int keyCode, int accent) {
        super(Component.literal("Emotes"));
        this.keyCode = keyCode;
        this.accent = accent;
    }

    @Override public boolean isPauseScreen() { return false; }

    private int cx() { return width / 2; }
    private int cy() { return height / 2; }
    private int radius() { return Math.max(56, Math.min(92, Math.min(width, height) / 4)); }

    /** The slot the mouse points at (0 at the top, then clockwise), or -1 in the middle. */
    private int pointed(double mx, double my) {
        double dx = mx - cx(), dy = my - cy();
        if (Math.hypot(dx, dy) < 18) return -1;
        double a = Math.atan2(dy, dx) + Math.PI / 2; // 0 = up
        if (a < 0) a += Math.PI * 2;
        return (int) Math.round(a / (Math.PI * 2 / 6)) % 6;
    }

    private static ItemStack icon(String id) {
        return new ItemStack(switch (id == null ? "" : id) {
            case "void-rift-summon" -> Items.ENDER_EYE;
            case "shadow-meditation" -> Items.ECHO_SHARD;
            case "crimson-salute" -> Items.REDSTONE;
            case "backflip" -> Items.FEATHER;
            case "wave" -> Items.POPPY;
            default -> Items.AMETHYST_SHARD;
        });
    }

    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float delta) {
        g.fill(0, 0, width, height, 0x55070510); // a light veil, so the world stays visible
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float delta) {
        super.render(g, mx, my, delta);
        float open = Math.min(1F, (System.currentTimeMillis() - opened) / (float) OPEN_MS);
        open = 1 - (1 - open) * (1 - open);
        String[] wheel = Cosmetics.wheel();
        int sel = pointed(mx, my), r = Math.round(radius() * (0.6F + 0.4F * open));
        // the ring
        for (int k = 0; k < 48; k++) {
            double a = k * Math.PI * 2 / 48;
            int x = cx() + (int) Math.round(Math.cos(a) * r), y = cy() + (int) Math.round(Math.sin(a) * r);
            g.fill(x - 1, y - 1, x + 1, y + 1, alpha(accent, 0x50));
        }
        // the middle: the name of what you point at
        box(g, cx() - 22, cy() - 22, 44, 44, 0xD0120E1F, alpha(accent, 0xA0));
        String mid = sel >= 0 && wheel[sel] != null ? "" : "B";
        if (!mid.isEmpty()) g.drawCenteredString(font, mid, cx(), cy() - 4, 0xFFE9E4F5);
        for (int i = 0; i < 6; i++) {
            double a = i * Math.PI * 2 / 6 - Math.PI / 2;
            int x = cx() + (int) Math.round(Math.cos(a) * r), y = cy() + (int) Math.round(Math.sin(a) * r);
            Anim.Emote e = Anim.emote(wheel[i]);
            boolean on = i == sel && e != null;
            int w = 78, h = 44;
            box(g, x - w / 2, y - h / 2, w, h, on ? alpha(mix(0x120E1F, accent, 0.55F), 0xF0) : 0xD0120E1F, on ? 0xFFE9D5FF : alpha(accent, e == null ? 0x40 : 0x90));
            if (e == null) { g.drawCenteredString(font, "Empty", x, y - 4, 0xFF8B82A0); continue; }
            g.renderItem(icon(e.id()), x - 8, y - 18);
            String name = e.name().length() > 14 && !on ? e.name().substring(0, e.name().indexOf(' ') > 0 ? e.name().indexOf(' ') : 13) : e.name();
            g.pose().pushMatrix();
            float scale = font.width(name) > w - 6 ? (w - 6) / (float) font.width(name) : 1F;
            g.pose().translate(x, y + 4);
            g.pose().scale(scale, scale);
            g.drawCenteredString(font, name, 0, 0, on ? 0xFFFFFFFF : 0xFFE9E4F5);
            g.pose().popMatrix();
        }
        String hint = "Point and let go of B · Esc to cancel · change the wheel in Voidscar Launcher";
        g.drawCenteredString(font, hint, cx(), height - 24, 0xA0E9E4F5);
    }

    private void choose(int slot) {
        String[] wheel = Cosmetics.wheel();
        onClose();
        if (slot < 0 || wheel[slot] == null) return;
        Anim.play(Cosmetics.mine(), wheel[slot]);
        Live.sendEmote(wheel[slot]);
    }

    @Override
    public boolean keyReleased(KeyEvent e) {
        if (e.key() == keyCode) {
            choose(pointed(mouseX(), mouseY()));
            return true;
        }
        return super.keyReleased(e);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        if (e.key() == GLFW.GLFW_KEY_ESCAPE) { onClose(); return true; }
        if (e.key() >= GLFW.GLFW_KEY_1 && e.key() <= GLFW.GLFW_KEY_6) { choose(e.key() - GLFW.GLFW_KEY_1); return true; }
        return super.keyPressed(e);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
        if (e.button() == 0) { choose(pointed(e.x(), e.y())); return true; }
        return super.mouseClicked(e, doubleClick);
    }

    private double mouseX() { return minecraft.mouseHandler.xpos() * width / minecraft.getWindow().getScreenWidth(); }
    private double mouseY() { return minecraft.mouseHandler.ypos() * height / minecraft.getWindow().getScreenHeight(); }

    // ------------------------------------------------------------------ drawing helpers
    private static void box(GuiGraphics g, int x, int y, int w, int h, int fill, int edge) {
        g.fill(x + 1, y, x + w - 1, y + h, fill);
        g.fill(x, y + 1, x + 1, y + h - 1, fill);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, fill);
        g.fill(x + 1, y, x + w - 1, y + 1, edge);
        g.fill(x + 1, y + h - 1, x + w - 1, y + h, edge);
        g.fill(x, y + 1, x + 1, y + h - 1, edge);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, edge);
    }
    private static int alpha(int c, int a) { return (a << 24) | (c & 0xFFFFFF); }
    private static int mix(int a, int b, float t) {
        int r = Mth.lerpInt(t, (a >> 16) & 255, (b >> 16) & 255), gg = Mth.lerpInt(t, (a >> 8) & 255, (b >> 8) & 255), bb = Mth.lerpInt(t, a & 255, b & 255);
        return (r << 16) | (gg << 8) | bb;
    }
}
