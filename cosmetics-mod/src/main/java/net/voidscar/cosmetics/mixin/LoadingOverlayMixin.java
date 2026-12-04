package net.voidscar.cosmetics.mixin;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.LoadingOverlay;
import net.voidscar.cosmetics.Hooks;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.function.IntSupplier;

/** The loading screen: obsidian instead of Mojang red, and a glowing bar in the theme colours. */
@Mixin(LoadingOverlay.class)
public abstract class LoadingOverlayMixin {
    @Shadow private float currentProgress;

    @Redirect(method = "render", at = @At(value = "INVOKE", target = "Ljava/util/function/IntSupplier;getAsInt()I"), require = 0)
    private int voidscarCosmetics$background(IntSupplier brand) {
        return Hooks.loadingBackground(brand.getAsInt());
    }

    @Inject(method = "drawProgressBar", at = @At("HEAD"), cancellable = true, require = 0)
    private void voidscarCosmetics$bar(GuiGraphics g, int x0, int y0, int x1, int y1, float alpha, CallbackInfo ci) {
        if (Hooks.loadingBar(g, x0, y0, x1, y1, this.currentProgress, alpha)) ci.cancel();
    }
}
