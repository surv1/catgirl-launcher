package net.voidscar.cosmetics.mixin;

import com.mojang.blaze3d.pipeline.RenderPipeline;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;
import net.voidscar.cosmetics.Hooks;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Glass buttons (on the title screen and pause menu only), and the Voidscar logo instead of the
 * Minecraft and Mojang Studios logos. Everything else passes straight through.
 */
@Mixin(GuiGraphics.class)
public abstract class GuiGraphicsMixin {
    @Inject(method = "blitSprite(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIIII)V", at = @At("HEAD"), cancellable = true)
    private void voidscarCosmetics$sprite(RenderPipeline pipeline, Identifier sprite, int x, int y, int w, int h, int color, CallbackInfo ci) {
        if (Hooks.sprite((GuiGraphics) (Object) this, sprite, x, y, w, h, color)) ci.cancel();
    }

    @Inject(method = "blit(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIFFIIIIIII)V", at = @At("HEAD"), cancellable = true)
    private void voidscarCosmetics$texture(RenderPipeline pipeline, Identifier texture, int x, int y, float u, float v, int w, int h,
                                          int uWidth, int vHeight, int texWidth, int texHeight, int color, CallbackInfo ci) {
        if (Hooks.texture((GuiGraphics) (Object) this, texture, x, y, w, h, color)) ci.cancel();
    }
}
