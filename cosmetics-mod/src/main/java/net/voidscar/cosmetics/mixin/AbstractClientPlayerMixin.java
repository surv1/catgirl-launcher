package net.voidscar.cosmetics.mixin;

import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.world.entity.player.PlayerSkin;
import net.voidscar.cosmetics.Skins;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** A skin just put on in Voidscar Launcher, shown before Minecraft would reload it (see Skins). */
@Mixin(AbstractClientPlayer.class)
public abstract class AbstractClientPlayerMixin {
    @Inject(method = "getSkin", at = @At("RETURN"), cancellable = true, require = 0)
    private void voidscarCosmetics$skin(CallbackInfoReturnable<PlayerSkin> cir) {
        PlayerSkin s = Skins.forPlayer(net.voidscar.cosmetics.Cosmetics.who((AbstractClientPlayer) (Object) this), cir.getReturnValue());
        if (s != null) cir.setReturnValue(s);
    }
}
