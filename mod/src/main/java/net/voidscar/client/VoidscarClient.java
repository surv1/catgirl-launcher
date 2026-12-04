package net.voidscar.client;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.rendering.v1.LivingEntityFeatureRendererRegistrationCallback;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import org.lwjgl.glfw.GLFW;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.Checkbox;
import net.minecraft.client.gui.components.SplashRenderer;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.contents.TranslatableContents;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

import java.io.File;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.util.Collections;
import java.util.Map;
import java.util.WeakHashMap;
import java.util.concurrent.ThreadLocalRandom;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Voidscar Client: brands Minecraft for Voidscar Launcher.
 * - "Voidscar Launcher playing as <you>" in the top-right of the title screen
 * - the game window is called "Voidscar Client <version>"
 * - a styled quick menu (right / left / top / bottom / hidden, text or icons only)
 * - Voidscar splash texts (assets/voidscar/texts/splashes.txt in this mod)
 * - free Voidscar cosmetics: horns, cloak or scarf, crown or halo, wings and aura (see Cosmetics / CosmeticsLayer)
 *
 * Settings come from config/voidscar-client.json, written by the launcher before each launch.
 * Only Fabric API events are used (no mixins), so it ports to new versions easily.
 */
public class VoidscarClient implements ClientModInitializer {
    static final Logger LOG = LoggerFactory.getLogger("voidscar");
    static final boolean TESTING = Boolean.getBoolean("voidscar.debugClicks"); // set by the in-game screenshot tests
    private static final int GAP = 4;
    private static final int H = 20;
    private static final int TEXT_W = 120;

    private record Entry(String label, ItemStack icon, String action) {}
    private record Placed(Button button, ItemStack icon) {}

    private static Config config = new Config();
    private static String title = "Voidscar Client";
    private static int tick = 0;
    private static DiscordRpc discord = null;
    private static long startedMs = System.currentTimeMillis();
    private static String versionLine = "Minecraft";
    private static KeyMapping menuKey, zoomKey, snaplookKey, freelookKey, waypointKey;

    static boolean isMenuKey(int glfwKey) {
        return menuKey != null && KeyBindingHelper.getBoundKeyOf(menuKey).getValue() == glfwKey;
    }

    static String menuKeyName() { return menuKey == null ? "Right Shift" : menuKey.getTranslatedKeyMessage().getString(); }
    static String zoomKeyName() { return zoomKey == null ? "C" : zoomKey.getTranslatedKeyMessage().getString(); }
    static String freelookKeyName() { return freelookKey == null ? "Left Alt" : freelookKey.getTranslatedKeyMessage().getString(); }
    static String waypointKeyName() { return waypointKey == null ? "B" : waypointKey.getTranslatedKeyMessage().getString(); }
    static String snaplookKeyName() { return snaplookKey == null ? "V" : snaplookKey.getTranslatedKeyMessage().getString(); }

    @Override
    public void onInitializeClient() {
        Migrate.run(); // settings saved before the rename to Voidscar move to their new names first
        String mcVersion = FabricLoader.getInstance().getModContainer("minecraft")
            .map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("");
        config = Config.load(FabricLoader.getInstance().getConfigDir().resolve("voidscar-client.json").toFile());
        title = (config.windowTitle + " " + mcVersion).trim();
        mcVersionName = mcVersion;
        String loader = FabricLoader.getInstance().getModContainer("fabricloader")
            .map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("");
        versionLine = ("Minecraft " + mcVersion + (loader.isEmpty() ? "" : " / Fabric " + loader)).trim();

        // Discord status lives in the game, so it stays even if the launcher is closed.
        if (config.discordEnabled && config.discordClientId.matches("\\d{15,25}")) {
            discord = new DiscordRpc(config.discordClientId);
            discord.start();
        }

        // HUD extras (FPS, CPS, keystrokes, ... and the "Now playing" card), switched on in the Voidscar menu.
        NowPlaying.setCorner(config.nowPlayingPosition);
        Hud.load(FabricLoader.getInstance().getConfigDir().resolve("voidscar-hud.json").toFile(), config.nowPlaying, config.nowPlayingPosition);
        Compat.stepAside(); // mods you already have for the same job win
        Configs.load(FabricLoader.getInstance().getConfigDir().resolve("voidscar-configs.json").toFile());
        if (Hud.MODULES.get("nowplaying").on) NowPlaying.start();
        net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry.addLast(
            net.minecraft.resources.Identifier.fromNamespaceAndPath("voidscar", "hud"),
            (graphics, delta) -> Hud.renderAll(graphics, accent()));

        // Right Shift opens the Voidscar menu; C zooms (both can be changed in Controls).
        KeyMapping.Category category = KeyMapping.Category.register(net.minecraft.resources.Identifier.fromNamespaceAndPath("voidscar", "main"));
        menuKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.voidscar.menu", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_RIGHT_SHIFT, category));
        zoomKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.voidscar.zoom", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_C, category));
        snaplookKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.voidscar.snaplook", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_V, category));
        freelookKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.voidscar.freelook", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_LEFT_ALT, category));
        waypointKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.voidscar.waypoint", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_B, category));
        Waypoints.load(FabricLoader.getInstance().getConfigDir().resolve("voidscar-waypoints.json").toFile());
        ClientLifecycleEvents.CLIENT_STOPPING.register(client -> { Zoom.stop(client); Features.restoreAll(client); DynamicFps.restore(client); });
        Features.register();
        net.fabricmc.fabric.api.client.rendering.v1.world.WorldRenderEvents.END_MAIN.register(WorldFx::render);
        Food.register();
        Addons.load();
        // once every mod has added its keys: don't take a key another mod uses
        ClientLifecycleEvents.CLIENT_STARTED.register(client -> Compat.freeKeys(client, zoomKey, snaplookKey, freelookKey, waypointKey));

        // Free Voidscar cosmetics on every player who picked some in Voidscar Launcher.
        Cosmetics.init(FabricLoader.getInstance().getConfigDir().resolve("voidscar-cosmetics.json").toFile());
        // (with the Voidscar Cosmetics companion installed, it draws them, with walk styles and emotes)
        if (!FabricLoader.getInstance().isModLoaded("voidscar-cosmetics")) {
            LivingEntityFeatureRendererRegistrationCallback.EVENT.register((type, renderer, helper, context) -> {
                if (renderer instanceof AvatarRenderer<?> avatar) helper.register(new CosmeticsLayer(avatar));
            });
        }

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            CapeTextures.tick();
            tick++;
            Hud.installClickCounter(client);
            while (menuKey.consumeClick()) {
                if (client.screen == null && client.player != null) client.setScreen(Hud.optBool("client", "flower") ? new DialScreen(accent()) : new VoidscarPanel(accent(), VoidscarPanel.Page.MODS));
            }
            Zoom.tick(client, Hud.on("zoom") && client.screen == null && zoomKey.isDown());
            Features.tick(client, snaplookKey.isDown());
            DynamicFps.tick(client);
            Freelook.tick(client, freelookKey.isDown());
            boolean addWaypoint = false;
            while (waypointKey.consumeClick()) addWaypoint = true;
            Waypoints.tick(client, addWaypoint && client.screen == null);
            HitColor.tick(client);
            WorldFx.tick(client);
            SoftFocus.tick(client);
            Cosmetics.tick(tick);
            // Minecraft re-sets its own title now and then; put ours back a few times a second.
            if (tick % 5 == 0 && client.getWindow() != null) client.getWindow().setTitle(title);
            if (discord != null && tick % 40 == 0) discord.setActivity(DiscordRpc.activity(whatAmIDoing(client), versionLine, startedMs, config.downloadUrl));
        });

        ScreenEvents.AFTER_INIT.register((client, screen, width, height) -> {
            if (TESTING) { // the in-game tests find buttons by their label
                for (var w : Screens.getButtons(screen))
                    LOG.info("[Voidscar] widget \"{}\" {} {} {} {}", w.getMessage().getString(), w.getX(), w.getY(), w.getWidth(), w.getHeight());
            }
            if (TESTING && screen instanceof OptionsScreen && client.level == null) { // the game has no tick boxes we can reach in the test
                Screens.getButtons(screen).add(Checkbox.builder(Component.literal("Tick box"), client.font).pos(8, height - 50).selected(true).build());
                Screens.getButtons(screen).add(Checkbox.builder(Component.literal("Empty tick box"), client.font).pos(8, height - 28).build());
            }
                        if (screen instanceof PauseScreen pause && pause.showsPauseMenu()) { addPauseSigil(screen); return; }
            if (!(screen instanceof TitleScreen)) return;
            client.getWindow().setTitle(title);
            if (config.splashes) applyVoidscarSplash(screen);
            List<Placed> scene = TitleScene.on() ? addSceneButtons(screen, width, height) : List.of();
            // Place the menu on the first frame, after every mod has added its own buttons.
            Layout[] layout = {null};
            boolean[] placed = {false};

            ScreenEvents.afterRender(screen).register((s, g, mouseX, mouseY, delta) -> {
                if (!placed[0]) {
                    placed[0] = true;
                    layout[0] = addMenu(client, screen, width, height);
                    TitleScene.side = layout[0] != null && layout[0].x + layout[0].w / 2 < width / 2 ? 1 : -1; // the island goes on the other side
                }
                int accent = accent();
                int soft = 0xFF000000 | blend(accent & 0xFFFFFF, 0xFFFFFF, 0.55f);

                Component brand = Component.literal("Voidscar Launcher").withStyle(ChatFormatting.BOLD);
                int bw = client.font.width(brand);
                gradientText(g, client.font, "Voidscar Launcher", width - bw - 8, 8, accent, Ui.VIOLET2, true);
                Component sub = Component.literal("playing as " + client.getUser().getName());
                g.drawString(client.font, sub, width - client.font.width(sub) - 8, 20, soft, true);

                if (layout[0] != null) drawMenuDecor(client, g, layout[0], mouseX, mouseY, accent, soft);
                for (Placed p : scene) g.renderItem(ScenePanel.sapling(), p.button().getX() + 2, p.button().getY() + 2);
                ScenePanel.render(g, width, height, mouseX, mouseY);
            });
        });
    }

    // ---------------------------------------------------------------- splash text
    // The yellow text next to the logo. We set it directly so resource packs can't replace it.
    private static List<String> facts = null;
    private static final Map<Screen, Boolean> SPLASHED = Collections.synchronizedMap(new WeakHashMap<>());

    private static List<String> facts() {
        if (facts != null) return facts;
        List<String> list = new ArrayList<>();
        try (InputStream in = VoidscarClient.class.getResourceAsStream("/assets/voidscar/texts/splashes.txt")) {
            if (in != null) {
                BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
                String line;
                while ((line = r.readLine()) != null) if (!line.isBlank()) list.add(line.trim());
            }
        } catch (IOException ignored) {}
        if (list.isEmpty()) list.add("Into the void!");
        return facts = list;
    }

    private static void applyVoidscarSplash(Screen screen) {
        if (SPLASHED.containsKey(screen)) return; // keep the same fact when the window is resized
        try {
            String text = facts().get(ThreadLocalRandom.current().nextInt(facts().size()));
            Object renderer = null;
            for (Constructor<?> c : SplashRenderer.class.getDeclaredConstructors()) {
                Class<?>[] p = c.getParameterTypes();
                if (p.length != 1) continue;
                c.setAccessible(true);
                if (p[0] == String.class) { renderer = c.newInstance(text); break; }
                if (p[0].isAssignableFrom(Component.class) || Component.class.isAssignableFrom(p[0])) { renderer = c.newInstance(Component.literal(text)); break; }
            }
            if (renderer == null) return;
            for (Field f : TitleScreen.class.getDeclaredFields()) {
                if (f.getType() == SplashRenderer.class) {
                    f.setAccessible(true);
                    f.set(screen, renderer);
                    SPLASHED.put(screen, Boolean.TRUE);
                    return;
                }
            }
        } catch (Throwable t) {
            // If Minecraft changes how splashes work, quietly keep the normal one.
        }
    }

    private static String whatAmIDoing(Minecraft client) {
        if (client.level == null) return "In the menus";
        if (client.getSingleplayerServer() != null) return "Playing singleplayer";
        ServerData server = client.getCurrentServer();
        if (server == null) return "Playing Minecraft";
        if (!config.discordShowServer) return "Playing multiplayer";
        String ip = server.ip == null ? "" : server.ip.replaceAll(":25565$", "");
        return ip.isEmpty() ? "Playing multiplayer" : "Playing on " + ip;
    }

    // ---------------------------------------------------------------- menu

    private static final class Layout {
        final List<Placed> placed = new ArrayList<>();
        boolean vertical;
        boolean iconsOnly;
        int x, y, w, h; // bounds of all buttons
    }

    private static List<Entry> entries() {
        return List.of(
            new Entry("Screenshots", new ItemStack(Items.PAINTING), "folder:screenshots"),
            new Entry("Mods Folder", new ItemStack(Items.BOOKSHELF), "folder:mods"),
            new Entry("Resource Packs", new ItemStack(Items.PAINTING), "folder:resourcepacks"),
            new Entry("Wardrobe", new ItemStack(Items.LEATHER_CHESTPLATE), "wardrobe"),
            new Entry("Settings", new ItemStack(Items.COMPARATOR), "options")
        );
    }

    /**
     * Finds a free spot for the menu: tries the chosen side first, then the others, with text
     * buttons and then icon-only buttons. A spot is free when it doesn't touch any button already
     * on the screen (vanilla or other mods like Essential), the Minecraft logo, or our title.
     */
    private static Layout addMenu(Minecraft client, Screen screen, int width, int height) {
        String preferred = config.menuPosition;
        if (preferred.equals("hidden")) return null;
        List<Entry> list = entries();
        int n = list.size();

        List<int[]> blocked = new ArrayList<>();
        for (Object o : Screens.getButtons(screen)) {
            if (o instanceof net.minecraft.client.gui.components.AbstractWidget w && w.visible && !(w instanceof ScenePanel.Clicks)) {
                blocked.add(new int[] {w.getX(), w.getY(), w.getWidth(), w.getHeight()});
            }
        }
        blocked.add(new int[] {width / 2 - 140, 24, 280, 56});   // MINECRAFT logo + "Java Edition"
        blocked.add(new int[] {width - 150, 0, 150, 34});         // our "Voidscar Launcher" title

        List<String> order = new ArrayList<>(List.of(preferred));
        for (String p : List.of("left", "right", "bottom", "top")) if (!order.contains(p)) order.add(p);

        for (String pos : order) {
            for (boolean icons : config.iconsOnly ? new boolean[] {true} : new boolean[] {false, true}) {
                int bw = icons ? H : TEXT_W;
                boolean vertical = pos.equals("right") || pos.equals("left");
                int total = vertical ? n * H + (n - 1) * GAP : n * bw + (n - 1) * GAP;
                int x, y;
                switch (pos) {
                    case "left" -> { x = 14; y = height / 4 + 48; }
                    case "top" -> { x = 10; y = 6; }
                    case "bottom" -> { x = (width - total) / 2; y = height - H - 16; }
                    default -> { x = width - bw - 14; y = height / 4 + 48; }
                }
                // area the menu covers, including its decorations
                int[] area = vertical
                    ? new int[] {x - 8, y - 24, bw + 16, total + 30}
                    : new int[] {x - 6, y - 2, total + 12, H + 8};
                if (area[0] < 0 || area[1] < 0 || area[0] + area[2] > width || area[1] + area[3] > height) continue;
                boolean clash = false;
                for (int[] r : blocked) if (overlaps(area, r)) { clash = true; break; }
                if (!clash) return place(client, screen, list, x, y, bw, vertical, icons);
            }
        }
        return null; // no free space at this window size: skip the menu
    }

    /** Voidscar-style menus: the Voidscar sigil sits on the pause menu's "Back to Game" button. */
    private static void addPauseSigil(Screen screen) {
        Button back = null;
        for (Object o : Screens.getButtons(screen)) {
            if (o instanceof Button b && b.getMessage().getContents() instanceof TranslatableContents t && t.getKey().equals("menu.returnToGame")) { back = b; break; }
        }
        if (back == null) return;
        Button sitOn = back;
        ScreenEvents.afterRender(screen).register((s, g, mouseX, mouseY, delta) -> {
            if (Restyle.on() && sitOn.visible) Ui.sigil(g, sitOn.getX() + sitOn.getWidth() - 24, sitOn.getY() - 13, accent(), System.currentTimeMillis());
        });
    }

    /** The live main menu's buttons, bottom right: "Scene" (time of day, trees, camera) and grow the trees again. */
    private static List<Placed> addSceneButtons(Screen screen, int width, int height) {
        List<Placed> out = new ArrayList<>();
        int y = height - 36;
        ScenePanel.open = false;
        ScenePanel.Clicks clicks = new ScenePanel.Clicks(width, height);
        Button scene = Button.builder(Component.literal("Scene"), b -> { ScenePanel.open = !ScenePanel.open; })
            .bounds(width - 26 - 4 - 56, y, 56, 20)
            .tooltip(Tooltip.create(Component.literal("Time of day, trees and camera")))
            .build();
        Button grow = Button.builder(Component.empty(), b -> { TitleScene.grow(); Ui.sound("bloom"); })
            .bounds(width - 26, y, 20, 20)
            .tooltip(Tooltip.create(Component.literal("Grow the trees again")))
            .build();
        Screens.getButtons(screen).add(clicks);   // first, so the open panel gets clicks before buttons under it
        Screens.getButtons(screen).add(scene);
        Screens.getButtons(screen).add(grow);
        out.add(new Placed(grow, ItemStack.EMPTY));
        if (TESTING) {
            ScenePanel.logSpots(width, height);
            for (Button b : List.of(scene, grow)) LOG.info("[Voidscar] widget \"{}\" {} {} {} {}", b == grow ? "grow" : "Scene", b.getX(), b.getY(), b.getWidth(), b.getHeight());
        }
        return out;
    }

    private static boolean overlaps(int[] a, int[] b) {
        return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
    }

    private static Layout place(Minecraft client, Screen screen, List<Entry> list, int x, int y, int bw, boolean vertical, boolean icons) {
        Layout l = new Layout();
        l.vertical = vertical;
        l.iconsOnly = icons;
        l.x = x;
        l.y = y;
        File gameDir = client.gameDirectory;
        int cx = x, cy = y;
        for (Entry e : list) {
            Button b = Button.builder(icons ? Component.empty() : Component.literal("   " + e.label()), btn -> run(client, screen, gameDir, e.action()))
                .bounds(cx, cy, bw, H)
                .tooltip(icons ? Tooltip.create(Component.literal(e.label())) : null)
                .build();
            Screens.getButtons(screen).add(b);
            l.placed.add(new Placed(b, e.icon()));
            if (vertical) cy += H + GAP; else cx += bw + GAP;
        }
        l.w = vertical ? bw : cx - x - GAP;
        l.h = vertical ? cy - y - GAP : H;
        return l;
    }

    private static void drawMenuDecor(Minecraft client, net.minecraft.client.gui.GuiGraphics g, Layout l, int mouseX, int mouseY, int accent, int soft) {
        int panel = 0xC0110F18;
        int dimAccent = (0x90 << 24) | (accent & 0xFFFFFF);
        if (Restyle.on() && Restyle.glass()) {
            // glass menus: just a soft label pill above the buttons, the buttons are glass themselves
            if (l.vertical) {
                String head = l.iconsOnly ? "◆" : "◆ VOIDSCAR ◆";
                int hw = client.font.width(head) + 16, hx = l.x + (l.w - hw) / 2, hy = l.y - 19;
                Glass.fill(g, hx, hy, hw, 14, 3, Ui.alpha(Glass.base(accent), 0xC8));
                Glass.ring(g, hx, hy, hw, 14, 3, Glass.rim(accent));
                g.drawString(client.font, head, hx + 8, hy + 3, soft, true);
            }
            for (Placed p : l.placed) {
                Button b = p.button();
                int ix = l.iconsOnly ? b.getX() + (b.getWidth() - 16) / 2 : b.getX() + 5;
                g.renderItem(p.icon(), ix, b.getY() + 2);
            }
            return;
        }
        if (l.vertical) {
            // header tab above the buttons
            int hx1 = l.x - 6, hx2 = l.x + l.w + 6, hy1 = l.y - 22, hy2 = l.y - 5;
            g.fill(hx1 + 1, hy1, hx2 - 1, hy2, panel);
            g.fill(hx1, hy1 + 1, hx2, hy2, panel);
            g.fill(hx1 + 2, hy1, hx2 - 2, hy1 + 2, accent);
            String head = l.iconsOnly ? "◆" : "◆ VOIDSCAR ◆";
            g.drawString(client.font, head, (hx1 + hx2 - client.font.width(head)) / 2, hy1 + 6, soft, true);
            // side ribbon and bottom rim
            int sx = l.x - 6;
            g.fill(sx, l.y - 5, sx + 3, l.y + l.h + 5, dimAccent);
            g.fill(sx, l.y + l.h + 3, l.x + l.w + 6, l.y + l.h + 5, dimAccent);
        } else {
            g.fill(l.x - 4, l.y + l.h + 2, l.x + l.w + 4, l.y + l.h + 4, dimAccent);
        }
        for (Placed p : l.placed) {
            Button b = p.button();
            boolean hover = mouseX >= b.getX() && mouseX < b.getX() + b.getWidth() && mouseY >= b.getY() && mouseY < b.getY() + b.getHeight();
            if (hover) {
                if (l.vertical) g.fill(l.x - 6, b.getY(), l.x - 3, b.getY() + b.getHeight(), accent);
                else g.fill(b.getX(), b.getY() + b.getHeight() + 2, b.getX() + b.getWidth(), b.getY() + b.getHeight() + 4, accent);
            }
            int ix = l.iconsOnly ? b.getX() + (b.getWidth() - 16) / 2 : b.getX() + 3;
            g.renderItem(p.icon(), ix, b.getY() + 2);
        }
    }

    private static void run(Minecraft client, Screen screen, File gameDir, String action) {
        if (action.equals("options")) {
            client.setScreen(new OptionsScreen(screen, client.options));
        } else if (action.equals("wardrobe")) {
            openWardrobe();
        } else if (action.startsWith("folder:")) {
            File dir = new File(gameDir, action.substring("folder:".length()));
            dir.mkdirs();
            open(dir.getAbsolutePath());
        } else if (action.startsWith("url:")) {
            open(action.substring("url:".length()));
        }
    }

    /**
     * Opens the Voidscar Wardrobe window. Starting the launcher again just tells the running
     * launcher to show the Wardrobe (or starts it if it was closed). Without the launcher,
     * falls back to Minecraft's own skin page in the browser.
     */
    /** Your theme colour (Voidscar settings, else the launcher's theme). */
    static int accent() { return Hud.accent(config.accent); }

    static String versionShort() { return "Fabric " + mcVersionName; }
    private static String mcVersionName = "";

    /** Opens a folder in the game directory (e.g. screenshots). */
    static void openFolder(String name) {
        File dir = new File(Minecraft.getInstance().gameDirectory, name);
        dir.mkdirs();
        open(dir.getAbsolutePath());
    }

    static void openWardrobe() {
        if (!config.launcherCommand.isEmpty()) {
            try {
                List<String> cmd = new ArrayList<>(config.launcherCommand);
                cmd.add("--wardrobe");
                new ProcessBuilder(cmd).start();
                return;
            } catch (IOException e) {
                System.err.println("[Voidscar] Couldn't open the Wardrobe: " + e.getMessage());
            }
        }
        open("https://www.minecraft.net/msaprofile/mygames/editskin");
    }

    /** True when the launcher started this game, so it can open it again after a restart. */
    static boolean canRestart() { return !config.launcherCommand.isEmpty(); }

    /** Closes the game and asks the launcher to open this same instance again once it's gone. */
    static void restartGame() {
        try {
            List<String> cmd = new ArrayList<>(config.launcherCommand);
            cmd.add("--relaunch=" + Minecraft.getInstance().gameDirectory.getAbsoluteFile().toPath().normalize());
            new ProcessBuilder(cmd).start();
        } catch (IOException e) {
            LOG.warn("[Voidscar] Couldn't ask the launcher to restart the game: {}", e.toString());
            return;
        }
        Minecraft.getInstance().stop();
    }

    /** Opens a folder or https link with the operating system. */
    private static void open(String target) {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        String[] cmd;
        if (os.contains("win")) {
            cmd = target.startsWith("http")
                ? new String[] {"rundll32", "url.dll,FileProtocolHandler", target}
                : new String[] {"explorer", target};
        } else if (os.contains("mac")) {
            cmd = new String[] {"open", target};
        } else {
            cmd = new String[] {"xdg-open", target};
        }
        try {
            new ProcessBuilder(cmd).start();
        } catch (IOException e) {
            System.err.println("[Voidscar] Couldn't open " + target + ": " + e.getMessage());
        }
    }

    private static int blend(int rgb, int other, float t) {
        int r = (int) (((rgb >> 16) & 255) * (1 - t) + ((other >> 16) & 255) * t);
        int gr = (int) (((rgb >> 8) & 255) * (1 - t) + ((other >> 8) & 255) * t);
        int b = (int) ((rgb & 255) * (1 - t) + (other & 255) * t);
        return (r << 16) | (gr << 8) | b;
    }

    /** Bold text that fades from one colour to another, letter by letter. */
    static void gradientText(net.minecraft.client.gui.GuiGraphics g, net.minecraft.client.gui.Font f, String text, int x, int y, int from, int to, boolean shadow) {
        int n = Math.max(1, text.length() - 1);
        for (int i = 0; i < text.length(); i++) {
            Component c = Component.literal(String.valueOf(text.charAt(i))).withStyle(ChatFormatting.BOLD);
            g.drawString(f, c, x, y, Ui.mix(from, to, i / (float) n), shadow);
            x += f.width(c);
        }
    }

    // ---------------------------------------------------------------- config

    static final class Config {
        String menuPosition = "right";
        boolean iconsOnly = false;
        int accent = 0xFF9333EA; // ARGB: the alpha byte is required on 1.21.6+
        String windowTitle = "Voidscar Client";
        boolean splashes = true;
        boolean discordEnabled = false;
        boolean discordShowServer = true;
        String discordClientId = "";
        String downloadUrl = null;
        List<String> launcherCommand = new ArrayList<>();
        boolean nowPlaying = true;
        String nowPlayingPosition = "bottom-right";

        static Config load(File file) {
            Config c = new Config();
            try {
                if (!file.exists()) return c;
                JsonObject o = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
                if (o.has("menuPosition")) c.menuPosition = o.get("menuPosition").getAsString().toLowerCase(Locale.ROOT);
                if (o.has("iconsOnly")) c.iconsOnly = o.get("iconsOnly").getAsBoolean();
                if (o.has("windowTitle")) c.windowTitle = o.get("windowTitle").getAsString();
                if (o.has("splashes")) c.splashes = o.get("splashes").getAsBoolean();
                if (o.has("nowPlaying") && o.get("nowPlaying").isJsonObject()) {
                    JsonObject np = o.get("nowPlaying").getAsJsonObject();
                    if (np.has("enabled")) c.nowPlaying = np.get("enabled").getAsBoolean();
                    if (np.has("position")) c.nowPlayingPosition = np.get("position").getAsString();
                }
                if (o.has("launcherCommand") && o.get("launcherCommand").isJsonArray()) {
                    for (com.google.gson.JsonElement e : o.get("launcherCommand").getAsJsonArray()) c.launcherCommand.add(e.getAsString());
                }
                if (o.has("discord") && o.get("discord").isJsonObject()) {
                    JsonObject d = o.get("discord").getAsJsonObject();
                    if (d.has("enabled")) c.discordEnabled = d.get("enabled").getAsBoolean();
                    if (d.has("showServer")) c.discordShowServer = d.get("showServer").getAsBoolean();
                    if (d.has("clientId")) c.discordClientId = d.get("clientId").getAsString();
                    if (d.has("downloadUrl") && !d.get("downloadUrl").isJsonNull()) c.downloadUrl = d.get("downloadUrl").getAsString();
                }
                if (o.has("accent")) {
                    String hex = o.get("accent").getAsString().replace("#", "");
                    if (hex.matches("[0-9a-fA-F]{6}")) c.accent = 0xFF000000 | Integer.parseInt(hex, 16);
                }
            } catch (Exception e) {
                System.err.println("[Voidscar] Couldn't read voidscar-client.json: " + e.getMessage());
            }
            if (!List.of("right", "left", "top", "bottom", "hidden").contains(c.menuPosition)) c.menuPosition = "right";
            return c;
        }
    }
}
