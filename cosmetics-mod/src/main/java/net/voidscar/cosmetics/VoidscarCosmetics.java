package net.voidscar.cosmetics;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.LivingEntityFeatureRendererRegistrationCallback;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.HashSet;
import java.util.Set;

/**
 * Voidscar Cosmetics: the small in-game side of Voidscar Launcher. It only draws Voidscar cosmetics,
 * walk styles and emotes (yours and other Voidscar players'), with an emote wheel on B. No title
 * screen, no menu, no HUD and nothing that changes how the game plays.
 */
public final class VoidscarCosmetics implements ClientModInitializer {
    public static final Logger LOG = LoggerFactory.getLogger("voidscar-cosmetics");
    private static KeyMapping wheelKey;
    private static int tick = 0;
    private static final Set<String> WARNED = new HashSet<>();

    @Override
    public void onInitializeClient() {
        Anim.load();
        Cosmetics.init(FabricLoader.getInstance().getConfigDir().resolve("voidscar-cosmetics.json").toFile());
        LivingEntityFeatureRendererRegistrationCallback.EVENT.register((type, renderer, helper, context) -> {
            if (renderer instanceof AvatarRenderer<?> avatar) helper.register(new CosmeticsLayer(avatar));
        });
        KeyMapping.Category category = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("voidscar_cosmetics", "main"));
        wheelKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.voidscar_cosmetics.wheel", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_B, category));

        ClientTickEvents.END_CLIENT_TICK.register(mc -> {
            tick++;
            Cosmetics.tick(tick);
            Live.tick(mc);
            Anim.tick(mc);
            while (wheelKey.consumeClick()) {
                if (mc.screen == null && mc.player != null) {
                    int key = KeyBindingHelper.getBoundKeyOf(wheelKey).getValue();
                    Cosmetics.Look me = Cosmetics.forUuid(mc.player.getUUID());
                    mc.setScreen(new EmoteWheelScreen(key, me != null ? me.emotes().color() : 0xFF9333EA));
                }
            }
        });
        LOG.info("[Voidscar] Voidscar Cosmetics ready: {} walk styles, {} emotes", Anim.WALKS.size(), Anim.EMOTES.size());
    }

    static void warnOnce(String what, Throwable e) {
        if (WARNED.add(what)) LOG.warn("[Voidscar] {} failed (shown once): {}", what, e.toString());
    }
}
