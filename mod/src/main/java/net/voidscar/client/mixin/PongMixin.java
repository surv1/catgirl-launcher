package net.voidscar.client.mixin;

import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.ping.ClientboundPongResponsePacket;
import net.voidscar.client.Hooks;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Ping: the server's answer to a ping request (the same packets the game's F3 network chart uses).
 * Runs once per answer, about every two seconds; nothing per frame.
 */
@Mixin(ClientPacketListener.class)
public abstract class PongMixin {
    @Inject(method = "handlePongResponse", at = @At("TAIL"), require = 0)
    private void voidscar$pong(ClientboundPongResponsePacket packet, CallbackInfo ci) {
        Hooks.pong(packet.time());
    }
}
