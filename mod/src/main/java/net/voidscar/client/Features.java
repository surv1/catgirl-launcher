package net.voidscar.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.OptionInstance;

import java.lang.reflect.Field;
import java.lang.reflect.Modifier;

/**
 * Toggle Sprint, Fullbright and Smooth Zoom. Each does nothing at all while it's off: the checks
 * below return straight away.
 */
final class Features {
    private Features() {}

    // ---------------------------------------------------------------- toggle sprint
    static boolean sprinting = false;

    /** Start of each tick: a tap of your sprint key locks sprinting on or off. */
    static void sprintTick(Minecraft mc) {
        boolean pressed = false;
        while (mc.options.keySprint.consumeClick()) pressed = true;
        if (!Settings.SPRINT.on) { if (sprinting) { sprinting = false; mc.options.keySprint.setDown(false); } return; }
        if (pressed && mc.screen == null) sprinting = !sprinting;
        if (sprinting && mc.player != null && mc.screen == null) mc.options.keySprint.setDown(true);
    }

    // ---------------------------------------------------------------- fullbright
    private static Double savedGamma = null;

    static void fullbrightTick(Minecraft mc) {
        if (Settings.FULLBRIGHT.on) {
            if (savedGamma == null) savedGamma = mc.options.gamma().get();
            setRaw(mc.options.gamma(), 15.0);
        } else if (savedGamma != null) {
            setRaw(mc.options.gamma(), savedGamma);
            savedGamma = null;
        }
    }

    // ---------------------------------------------------------------- smooth zoom
    /** 1 = no zoom; eased every frame from System.nanoTime() (see GameRendererFovMixin). */
    static final Spring ZOOM = new Spring(1, 140, 1F);
    private static float extra = 0;           // scrolled in or out while holding the key
    private static boolean zooming = false;
    private static Double savedSensitivity = null;
    private static Boolean savedSmooth = null;

    static void zoomTick(Minecraft mc, boolean held) {
        boolean want = held && Settings.ZOOM.on && mc.screen == null && mc.player != null;
        if (want && !zooming) {
            zooming = true;
            extra = 0;
            savedSensitivity = mc.options.sensitivity().get();
            if (Settings.ZOOM.bool("smooth")) { savedSmooth = mc.options.smoothCamera; mc.options.smoothCamera = true; }
        } else if (!want && zooming) {
            stopZoom(mc);
        }
        if (zooming) {
            float amount = Math.max(1.5F, Math.min(30F, Settings.ZOOM.num("amount") + extra));
            ZOOM.to(amount);
            // slower mouse while zoomed in, so aiming feels the same
            if (savedSensitivity != null) mc.options.sensitivity().set(Math.max(0.0, savedSensitivity / Math.sqrt(amount)));
        }
    }

    static void stopZoom(Minecraft mc) {
        if (!zooming) return;
        zooming = false;
        ZOOM.to(1);
        if (savedSensitivity != null) mc.options.sensitivity().set(savedSensitivity);
        if (savedSmooth != null) mc.options.smoothCamera = savedSmooth;
        savedSensitivity = null;
        savedSmooth = null;
    }

    /** The field of view to draw with: called once a frame, only does maths while zoomed. */
    static float fov(float fov) {
        float z = ZOOM.value();
        return z <= 1.0005F ? fov : fov / z;
    }

    /** Mouse wheel while zooming. True when it was used. */
    static boolean scroll(double amount) {
        if (!zooming || !Settings.ZOOM.bool("scroll") || amount == 0) return false;
        extra = Math.max(-8F, Math.min(20F, extra + (float) Math.signum(amount) * 0.75F));
        return true;
    }

    static void restoreAll(Minecraft mc) {
        stopZoom(mc);
        if (savedGamma != null) { setRaw(mc.options.gamma(), savedGamma); savedGamma = null; }
        if (sprinting) { sprinting = false; mc.options.keySprint.setDown(false); }
    }

    // ---------------------------------------------------------------- options past their slider
    private static Field optionValue;
    private static boolean searched = false;

    /** Sets an option outside its slider's range (brightness for fullbright), found once without changing anything. */
    static <T> void setRaw(OptionInstance<T> opt, T v) {
        try {
            if (!searched) {
                searched = true;
                for (Field f : OptionInstance.class.getDeclaredFields()) {
                    if (Modifier.isStatic(f.getModifiers()) || Modifier.isFinal(f.getModifiers()) || f.getType() != Object.class) continue;
                    f.setAccessible(true);
                    optionValue = f;
                    break;
                }
            }
            if (optionValue != null && !v.equals(optionValue.get(opt))) optionValue.set(opt, v);
        } catch (Exception e) {
            VoidscarClient.LOG.warn("[Voidscar] Couldn't change an option: {}", e.toString());
            optionValue = null;
        }
    }
}
