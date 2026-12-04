package net.voidscar.cosmetics.mixin;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.PanoramaRenderer;
import net.voidscar.cosmetics.Atmosphere;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The title screen's sky: the panorama, darkened and tinted by the theme, with drifting particles. */
@Mixin(PanoramaRenderer.class)
public abstract class PanoramaRendererMixin {
    @Inject(method = "render", at = @At("TAIL"))
    private void voidscarCosmetics$night(GuiGraphics g, int width, int height, boolean spin, CallbackInfo ci) {
        Atmosphere.afterPanorama(g, width, height);
    }
}
