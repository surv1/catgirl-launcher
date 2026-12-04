package net.voidscar.client.mixin;

import net.minecraft.client.renderer.GameRenderer;
import net.voidscar.client.Hooks;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Smooth Zoom: divides the field of view by the zoom spring's value, every frame. */
@Mixin(GameRenderer.class)
public abstract class GameRendererFovMixin {
    @Inject(method = "getFov", at = @At("RETURN"), cancellable = true)
    private void voidscar$zoom(CallbackInfoReturnable<Float> cir) {
        float fov = cir.getReturnValueF();
        float zoomed = Hooks.fov(fov);
        if (zoomed != fov) cir.setReturnValue(zoomed);
    }
}
