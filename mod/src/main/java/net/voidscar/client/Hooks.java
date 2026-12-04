package net.voidscar.client;

/** The few calls the mixins make into this mod. */
public final class Hooks {
    private Hooks() {}
    public static boolean scroll(double amount) { return Features.scroll(amount); }
    public static float fov(float fov) { return Features.fov(fov); }
}
