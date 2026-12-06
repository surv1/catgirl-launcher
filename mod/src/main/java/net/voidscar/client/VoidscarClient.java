package net.voidscar.client;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Voidscar Client: FPS, CPS and Ping on your HUD, the Right Shift menu and the HUD editor. Nothing else.
 *
 * What runs while you play: one HUD layer (draws only the pieces you switched on, from cached
 * text; no objects, no network) and, once a tick, the Right Shift key and a ping request every two
 * seconds. No rendering mixins: the game draws the world exactly as it would without this mod.
 * The menu, its blur and its layout exist only while it's open.
 */
public class VoidscarClient implements ClientModInitializer {
    static final Logger LOG = LoggerFactory.getLogger("voidscar");
    static final boolean TESTING = Boolean.getBoolean("voidscar.debugClicks"); // the in-game screenshot tests
    static KeyMapping menuKey;
    private static final com.sun.management.ThreadMXBean ALLOC = TESTING ? (com.sun.management.ThreadMXBean) java.lang.management.ManagementFactory.getThreadMXBean() : null;
    private static long benchNs, benchBytes, benchFrames, benchSince = System.nanoTime();

    @Override
    public void onInitializeClient() {
        Settings.init();
        KeyMapping.Category category = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("voidscar", "main"));
        menuKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.voidscar.menu", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_RIGHT_SHIFT, category));

        HudElementRegistry.addLast(Identifier.fromNamespaceAndPath("voidscar", "hud"), (g, delta) -> {
            if (Minecraft.getInstance().screen instanceof HudEditorScreen) return;
            if (!TESTING) { Hud.render(g, false); return; }
            // tests only: what the HUD costs per frame (time, and memory allocated on this thread)
            long a = ALLOC.getCurrentThreadAllocatedBytes(), t = System.nanoTime();
            Hud.render(g, false);
            benchNs += System.nanoTime() - t;
            benchBytes += ALLOC.getCurrentThreadAllocatedBytes() - a;
            benchFrames++;
            if (System.nanoTime() - benchSince > 5_000_000_000L) {
                LOG.info("[Voidscar] hudbench frames={} us_per_frame={} bytes_per_frame={} fps={}", benchFrames,
                    String.format(java.util.Locale.ROOT, "%.1f", benchNs / 1000.0 / Math.max(1, benchFrames)), benchBytes / Math.max(1, benchFrames), Minecraft.getInstance().getFps());
                benchNs = benchBytes = benchFrames = 0;
                benchSince = System.nanoTime();
            }
        });
        ClientTickEvents.END_CLIENT_TICK.register(mc -> {
            Clicks.install(mc);
            while (menuKey.consumeClick()) {
                if (mc.screen == null && mc.player != null) mc.setScreen(new MenuScreen());
            }
            Ping.tick(mc);
        });
        ClientLifecycleEvents.CLIENT_STOPPING.register(mc -> Settings.saveIfChanged());
        LOG.info("[Voidscar] Voidscar Client ready: Right Shift opens the menu");
    }

    /** Tests only: where something on screen is, so the screenshot script can click it by name. */
    static void widget(String name, int x, int y, int w, int h) { LOG.info("[Voidscar] widget \"{}\" {} {} {} {}", name, x, y, w, h); }
    static void widget(String name, int[] b) { widget(name, b[0], b[1], b[2], b[3]); }
}
