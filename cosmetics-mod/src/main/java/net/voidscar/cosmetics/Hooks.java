package net.voidscar.cosmetics;

import net.minecraft.client.model.HumanoidModel;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;

/** What the mixins call (they can't reach package-private code directly). */
public final class Hooks {
    private Hooks() {}
    public static void pose(HumanoidModel<?> model, AvatarRenderState s) {
        try { Anim.apply(model, s); } catch (RuntimeException e) { VoidscarCosmetics.warnOnce("pose", e); }
    }
}
