package net.voidscar.cosmetics;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.LivingEntityFeatureRendererRegistrationCallback;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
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
        Accessories.load();
        Fur.load();
        Theme.init();
        Moderation.init();
        Bench.init();
        Cosmetics.init(FabricLoader.getInstance().getConfigDir().resolve("voidscar-cosmetics.json").toFile());
        LivingEntityFeatureRendererRegistrationCallback.EVENT.register((type, renderer, helper, context) -> {
            if (renderer instanceof AvatarRenderer<?> avatar) helper.register(new CosmeticsLayer(avatar));
        });
        // the frame-time meter (only with -Dvoidscar.perf=true; otherwise nothing is registered)
        if (Perf.ON) net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry.addLast(
            Identifier.fromNamespaceAndPath("voidscar_cosmetics", "perf"), (g, d) -> Perf.draw(g));
        KeyMapping.Category category = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("voidscar_cosmetics", "main"));
        wheelKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.voidscar_cosmetics.wheel", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_B, category));

        ClientTickEvents.END_CLIENT_TICK.register(mc -> {
            tick++;
            Cosmetics.tick(tick);
            CapeTextures.tick();
            Theme.tick(tick);
            Bench.tick(mc, tick);
            Live.tick(mc);
            Moderation.tick(mc);
            Anim.tick(mc);
            while (wheelKey.consumeClick()) {
                if (mc.screen == null && mc.player != null) {
                    int key = KeyBindingHelper.getBoundKeyOf(wheelKey).getValue();
                    Cosmetics.Look me = Cosmetics.forUuid(Cosmetics.who(mc.player));
                    mc.setScreen(new EmoteWheelScreen(key, me != null ? me.emotes().color() : 0xFF9333EA));
                }
            }
        });
        // banned from Voidscar? asked as soon as the game has started
        ClientLifecycleEvents.CLIENT_STARTED.register(mc -> Moderation.check(true));
        ScreenEvents.AFTER_INIT.register((mc, screen, width, height) -> {
            // banned from Voidscar? asked again whenever the title screen opens (the answer locks the game)
            if (screen instanceof TitleScreen) Moderation.check(false);
            try { addButtons(mc, screen, width, height); } catch (RuntimeException e) { warnOnce("menu buttons", e); }
            if (TESTING) for (AbstractWidget w : Screens.getButtons(screen))
                LOG.info("[Voidscar] widget \"{}\" {} {} {} {}", w.getMessage().getString(), w.getX(), w.getY(), w.getWidth(), w.getHeight());
        });
        LOG.info("[Voidscar] Voidscar Cosmetics ready: {} walk styles, {} emotes", Anim.WALKS.size(), Anim.EMOTES.size());
    }

    static final boolean TESTING = Boolean.getBoolean("voidscar.debugClicks"); // the in-game screenshot tests
    /** Essential puts its own panels at the sides of the title and pause screens: stay in the middle then. */
    static final boolean ESSENTIAL = FabricLoader.getInstance().isModLoaded("essential");

    private static void addButtons(net.minecraft.client.Minecraft mc, Screen screen, int width, int height) {
        if (screen instanceof TitleScreen && Theme.titleScreen()) {
            // under the menu's middle column (never out at the sides, where Essential has its panels)
            int bottom = 0;
            for (AbstractWidget w : Screens.getButtons(screen))
                if (w.getX() < width / 2 && w.getX() + w.getWidth() > width / 2 - 60 && w.getY() < height - 30) bottom = Math.max(bottom, w.getY() + w.getHeight());
            if (bottom == 0) bottom = height / 4 + 48 + 72 + 12 + 20;
            int y = Math.min(bottom + 8, height - 36);
            Screens.getButtons(screen).add(Button.builder(Component.literal("Voidscar Cosmetics & Emotes"), b -> mc.setScreen(new VoidscarScreen(screen)))
                .bounds(width / 2 - 100, y, 200, 20).build());
        }
        if (screen instanceof PauseScreen pause && pause.showsPauseMenu() && Theme.pauseMenu()) {
            Button theme = Button.builder(Component.literal("◆ " + Theme.name()), b -> {
                Theme.use(Theme.next());
                b.setMessage(Component.literal("◆ " + Theme.name()));
            }).bounds(0, 0, 120, 20).build();
            Button emotes = Button.builder(Component.literal("Emotes (B)"), b -> {
                mc.setScreen(null);
                mc.setScreen(new EmoteWheelScreen(-1, Theme.primary()));
            }).bounds(0, 0, 80, 20).build();
            if (ESSENTIAL) { // a compact row under the menu's column
                int bottom = 0;
                for (AbstractWidget w : Screens.getButtons(screen))
                    if (w.getX() < width / 2 && w.getX() + w.getWidth() > width / 2 && w.getY() < height - 30) bottom = Math.max(bottom, w.getY() + w.getHeight());
                int y = Math.min((bottom == 0 ? height / 2 + 60 : bottom) + 8, height - 26);
                theme.setPosition(width / 2 - 102, y);
                emotes.setPosition(width / 2 + 22, y);
            } else { // tucked into the bottom-left corner
                theme.setPosition(8, height - 28);
                emotes.setPosition(132, height - 28);
            }
            Screens.getButtons(screen).add(theme);
            Screens.getButtons(screen).add(emotes);
        }
    }

    static void warnOnce(String what, Throwable e) {
        if (WARNED.add(what)) LOG.warn("[Voidscar] {} failed (shown once): {}", what, e.toString());
    }
}
