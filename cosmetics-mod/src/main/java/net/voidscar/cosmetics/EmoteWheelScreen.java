package net.voidscar.cosmetics;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import org.lwjgl.glfw.GLFW;

/**
 * The emote wheel: hold B, point at an emote, let go (or click it, or press 1–8). Eight glass slots
 * round a ring, in the order you set them in the launcher (Cosmetics → Emotes). The wheel springs
 * open, and the slot you point at lifts and glows.
 */
final class EmoteWheelScreen extends Screen {
    static final int FACE = 0xB80C0A16;   // rgba(12, 10, 22, 0.72)
    static final int GLOSS = 0x24FFFFFF;  // the 1px top highlight, rgba(255, 255, 255, 0.14)
    private final int keyCode;
    private final int accent;
    private final Spring open = new Spring(0F, 320F, 0.72F);
    private final Spring[] hover = new Spring[Anim.SLOTS];
    private boolean closing = false;
    private int chosen = -2;

    EmoteWheelScreen(int keyCode, int accent) {
        super(Component.literal("Emotes"));
        this.keyCode = keyCode;
        this.accent = accent;
        open.to(1F);
        for (int i = 0; i < hover.length; i++) hover[i] = new Spring(0F, 420F, 0.8F);
    }

    @Override public boolean isPauseScreen() { return false; }

    private int cx() { return width / 2; }
    private int cy() { return height / 2 - 6; }
    private int radius() { return Math.max(64, Math.min(118, Math.min(width, height) / 2 - 34)); }
    private int slotW() { return Math.min(86, Math.round(radius() * 0.74F)); }

    /** The slot the mouse points at (0 at the top, then clockwise), or -1 in the middle. */
    private int pointed(double mx, double my) {
        double dx = mx - cx(), dy = my - cy();
        if (Math.hypot(dx, dy) < 20) return -1;
        double a = Math.atan2(dy, dx) + Math.PI / 2;
        if (a < 0) a += Math.PI * 2;
        return (int) Math.round(a / (Math.PI * 2 / Anim.SLOTS)) % Anim.SLOTS;
    }

    private static ItemStack icon(String id) {
        return new ItemStack(switch (id == null ? "" : id) {
            case "void-rift-summon" -> Items.ENDER_EYE;
            case "shadow-meditation" -> Items.ECHO_SHARD;
            case "crimson-salute" -> Items.REDSTONE;
            case "backflip" -> Items.FEATHER;
            case "wave" -> Items.POPPY;
            case "breakdance" -> Items.NOTE_BLOCK;
            case "sit" -> Items.OAK_STAIRS;
            case "facepalm" -> Items.BOOK;
            default -> Items.AMETHYST_SHARD;
        });
    }

    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float delta) {
        float o = Math.max(0F, Math.min(1F, open.value()));
        g.fill(0, 0, width, height, Glass.alpha(0x07050E, Math.round(0x60 * o)));
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float delta) {
        super.render(g, mx, my, delta);
        float o = open.value();
        float a = Math.max(0F, Math.min(1F, o));
        String[] wheel = Cosmetics.wheel();
        int sel = closing ? chosen : pointed(mx, my);
        int r = Math.round(radius() * (0.72F + 0.28F * o)), w = slotW(), h = 40;
        int primary = 0xFF000000 | accent;

        // the ring itself: a faint dotted circle
        for (int k = 0; k < 64; k++) {
            double ang = k * Math.PI * 2 / 64;
            int x = cx() + (int) Math.round(Math.cos(ang) * r), y = cy() + (int) Math.round(Math.sin(ang) * r);
            g.fill(x, y, x + 1, y + 1, Glass.alpha(primary, Math.round(0x40 * a)));
        }
        // the middle: what you're pointing at
        Anim.Emote cur = sel >= 0 ? Anim.emote(wheel[sel]) : null;
        int core = 30;
        Glass.fill(g, cx() - core, cy() - core, core * 2, core * 2, core, Glass.alpha(FACE, Math.round((FACE >>> 24) * a)));
        Glass.ring(g, cx() - core, cy() - core, core * 2, core * 2, core, Glass.alpha(primary, Math.round(0x90 * a)));
        g.fill(cx() - core / 2, cy() - core + 1, cx() + core / 2, cy() - core + 2, Glass.alpha(0xFFFFFF, Math.round(0x24 * a)));
        String mid = cur != null ? cur.name() : "Emotes";
        g.pose().pushMatrix();
        float ms = Math.min(1F, (core * 2 - 8) / (float) font.width(mid));
        g.pose().translate(cx(), cy() - 3);
        g.pose().scale(ms, ms);
        g.drawCenteredString(font, mid, 0, 0, Glass.alpha(0xF4F0FF, Math.round(255 * a)));
        g.pose().popMatrix();

        for (int i = 0; i < Anim.SLOTS; i++) {
            float hv = hover[i].to(i == sel && wheel[i] != null ? 1F : 0F).value();
            double ang = i * Math.PI * 2 / Anim.SLOTS - Math.PI / 2;
            // each slot arrives a moment after the one before it
            float oi = Math.max(0F, Math.min(1F, o * 1.25F - i * 0.03F));
            int x = cx() + (int) Math.round(Math.cos(ang) * r * (0.85F + 0.15F * oi)), y = cy() + (int) Math.round(Math.sin(ang) * r * (0.85F + 0.15F * oi));
            int grow = Math.round(hv * 3F), sw = w + grow * 2, sh = h + grow * 2, x0 = x - sw / 2, y0 = y - sh / 2 - Math.round(hv * 2);
            Anim.Emote e = Anim.emote(wheel[i]);
            int al = Math.round(255 * Math.max(0F, Math.min(1F, oi)));
            if (hv > 0.02F) for (int k = 3; k >= 1; k--) Glass.ring(g, x0 - k, y0 - k, sw + 2 * k, sh + 2 * k, 6 + k, Glass.alpha(primary, Math.round(hv * (40 - k * 10) * al / 255F)));
            int face = Glass.mix(FACE & 0xFFFFFF, primary, 0.22F * hv);
            Glass.fill(g, x0, y0, sw, sh, 6, Glass.alpha(face, Math.round(((FACE >>> 24) + 0x20 * hv) * al / 255F)));
            g.fill(x0 + 6, y0 + 1, x0 + sw - 6, y0 + 2, Glass.alpha(0xFFFFFF, Math.round((0x24 + 0x20 * hv) * al / 255F)));
            Glass.ring(g, x0, y0, sw, sh, 6, Glass.alpha(e == null ? 0xFFFFFF : Glass.mix(primary, 0xFFFFFF, 0.3F * hv), Math.round((e == null ? 0x22 : 0x50 + 0xA0 * hv) * al / 255F)));
            if (al < 40) continue;
            if (e == null) { g.drawCenteredString(font, String.valueOf(i + 1), x, y - 4, Glass.alpha(0x8B82A0, al)); continue; }
            g.renderItem(icon(e.id()), x - 8, y0 + 5);
            String name = e.name();
            float sc = Math.min(1F, (sw - 8) / (float) font.width(name));
            g.pose().pushMatrix();
            g.pose().translate(x, y0 + sh - 13);
            g.pose().scale(sc, sc);
            g.drawCenteredString(font, name, 0, 0, Glass.alpha(hv > 0.5F ? 0xFFFFFF : 0xE9E4F5, al));
            g.pose().popMatrix();
        }
        String hint = "Point and let go of B  ·  1–8  ·  Esc to cancel";
        g.drawCenteredString(font, hint, cx(), Math.min(height - 40, cy() + r + h / 2 + 14), Glass.alpha(0xE9E4F5, Math.round(0xA0 * a)));
    }

    private void choose(int slot) {
        if (closing) return;
        chosen = slot;
        closing = true;
        open.to(0F);
        String[] wheel = Cosmetics.wheel();
        if (slot >= 0 && slot < wheel.length && wheel[slot] != null) {
            Anim.play(Cosmetics.mine(), wheel[slot]);
            Live.sendEmote(wheel[slot]);
        }
    }

    @Override
    public void tick() {
        // closed once it has shrunk away (not from inside render)
        if (closing && open.target() == 0F && open.value() < 0.05F && minecraft.screen == this) minecraft.setScreen(null);
    }

    @Override
    public void onClose() { if (!closing) { closing = true; open.to(0F); } }

    @Override
    public boolean keyReleased(KeyEvent e) {
        if (e.key() == keyCode) { choose(pointed(mouseX(), mouseY())); return true; }
        return super.keyReleased(e);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        if (e.key() == GLFW.GLFW_KEY_ESCAPE) { onClose(); return true; }
        if (e.key() >= GLFW.GLFW_KEY_1 && e.key() < GLFW.GLFW_KEY_1 + Anim.SLOTS) { choose(e.key() - GLFW.GLFW_KEY_1); return true; }
        return super.keyPressed(e);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
        if (e.button() == 0) { choose(pointed(e.x(), e.y())); return true; }
        return super.mouseClicked(e, doubleClick);
    }

    private double mouseX() { return minecraft.mouseHandler.xpos() * width / minecraft.getWindow().getScreenWidth(); }
    private double mouseY() { return minecraft.mouseHandler.ypos() * height / minecraft.getWindow().getScreenHeight(); }
}
