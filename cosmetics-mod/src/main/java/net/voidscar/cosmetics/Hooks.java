package net.voidscar.cosmetics;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.LoadingOverlay;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.model.HumanoidModel;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.resources.Identifier;

/** What the mixins call. Anything that goes wrong is logged once and the game's own look stays. */
public final class Hooks {
    private Hooks() {}

    public static void pose(HumanoidModel<?> model, AvatarRenderState s) {
        try { Anim.apply(model, s); } catch (RuntimeException e) { VoidscarCosmetics.warnOnce("pose", e); }
    }

    public static boolean sprite(GuiGraphics g, Identifier id, int x, int y, int w, int h, int color) {
        return Glass.sprite(g, id, x, y, w, h, color);
    }

    public static boolean texture(GuiGraphics g, Identifier id, int x, int y, int w, int h, int color) {
        if (!"minecraft".equals(id.getNamespace())) return false;
        String p = id.getPath();
        if (!p.startsWith("textures/gui/title/")) return false;
        try {
            Minecraft mc = Minecraft.getInstance();
            if (p.equals("textures/gui/title/mojangstudios.png")) {
                if (!Theme.loadingScreen() || !(mc.getOverlay() instanceof LoadingOverlay)) return false;
                Atmosphere.loadingLogo(g, x, y, w, h, color);
                return true;
            }
            if (!(mc.screen instanceof TitleScreen) || !Theme.titleScreen()) return false;
            if (p.equals("textures/gui/title/minecraft.png")) { Atmosphere.logo(g, x, y, w, h); return true; }
            if (p.equals("textures/gui/title/edition.png")) { Atmosphere.edition(g, x, y, w, h); return true; }
        } catch (Throwable t) {
            VoidscarCosmetics.warnOnce("logo", t);
        }
        return false;
    }

    public static int loadingBackground(int brand) {
        return Theme.loadingScreen() ? 0xFF000000 | Atmosphere.OBSIDIAN : brand;
    }

    public static boolean loadingBar(GuiGraphics g, int x0, int y0, int x1, int y1, float progress, float alpha) {
        if (!Theme.loadingScreen()) return false;
        try { Atmosphere.progressBar(g, x0, y0, x1, y1, progress, alpha); return true; }
        catch (Throwable t) { VoidscarCosmetics.warnOnce("loading bar", t); return false; }
    }

    /** ConnectScreen / WorldOpenFlows: banned from Voidscar? Then don't join or open anything. */
    public static boolean refusePlay() { return Moderation.refusePlay(); }
}
