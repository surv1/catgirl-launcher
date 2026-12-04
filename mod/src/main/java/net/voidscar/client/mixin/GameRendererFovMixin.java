package net.voidscar.client.mixin;

import net.minecraft.client.Camera;
import net.minecraft.client.renderer.GameRenderer;
import net.voidscar.client.Hooks;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Smooth Zoom: divides the world camera's field of view by the zoom spring's value, every frame.
 * Only the world's (useFovSetting = true): the game asks the same method for the first-person hand,
 * and zooming that would blow your held items up across the screen.
 */
@Mixin(GameRenderer.class)
public abstract class GameRendererFovMixin {
    @Inject(method = "getFov", at = @At("RETURN"), cancellable = true)
    private void voidscar$zoom(Camera camera, float partialTick, boolean useFovSetting, CallbackInfoReturnable<Float> cir) {
        if (!useFovSetting) return;
        float fov = cir.getReturnValueF();
        float zoomed = Hooks.fov(fov);
        if (zoomed != fov) cir.setReturnValue(zoomed);
    }
}
