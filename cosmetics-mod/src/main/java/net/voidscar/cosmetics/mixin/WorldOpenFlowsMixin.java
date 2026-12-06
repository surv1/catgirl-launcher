package net.voidscar.cosmetics.mixin;

import net.minecraft.client.gui.screens.worldselection.WorldOpenFlows;
import net.voidscar.cosmetics.Hooks;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Opening or creating a singleplayer world: not while banned from Voidscar. */
@Mixin(WorldOpenFlows.class)
public abstract class WorldOpenFlowsMixin {
    @Inject(method = {"openWorld", "createFreshLevel", "createLevelFromExistingSettings"}, at = @At("HEAD"), cancellable = true)
    private void voidscarCosmetics$banned(CallbackInfo ci) {
        if (Hooks.refusePlay()) ci.cancel();
    }
}
