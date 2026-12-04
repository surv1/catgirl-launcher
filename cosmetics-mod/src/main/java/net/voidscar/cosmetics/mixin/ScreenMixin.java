package net.voidscar.cosmetics.mixin;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.voidscar.cosmetics.Atmosphere;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** A dark obsidian veil behind the pause menu (and Voidscar's screen), so the glass reads as glass. */
@Mixin(Screen.class)
public abstract class ScreenMixin {
    @Inject(method = "renderBackground", at = @At("TAIL"), require = 0)
    private void voidscarCosmetics$veil(GuiGraphics g, int mouseX, int mouseY, float delta, CallbackInfo ci) {
        Screen self = (Screen) (Object) this;
        Atmosphere.veil(self, g, self.width, self.height);
    }
}
