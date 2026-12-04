package net.voidscar.client.mixin;

import net.voidscar.client.Restyle;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Voidscar-style menus: a touch of void violet in the dim behind your inventory, chests and the like. */
@Mixin(Screen.class)
public abstract class ScreenMixin {
    @Inject(method = "renderTransparentBackground", at = @At("HEAD"), cancellable = true)
    private void voidscar$dim(GuiGraphics g, CallbackInfo ci) {
        Screen self = (Screen) (Object) this;
        if (Restyle.dim(g, self.width, self.height)) ci.cancel();
    }
}
