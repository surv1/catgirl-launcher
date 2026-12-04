package net.voidscar.client;

import net.minecraft.client.Minecraft;
import org.lwjgl.glfw.GLFW;
import org.lwjgl.glfw.GLFWMouseButtonCallback;

/**
 * Clicks per second. Each click's time goes into a fixed ring of 64 slots per button (no lists,
 * no boxing); counting is a loop over those slots. Minecraft's own mouse handler still gets every
 * click, unchanged.
 */
final class Clicks {
    private Clicks() {}

    private static final int N = 64;
    private static final long[] LEFT = new long[N], RIGHT = new long[N];
    private static int li = 0, ri = 0;
    private static GLFWMouseButtonCallback previous, mine;

    static void install(Minecraft mc) {
        if (mine != null || mc.getWindow() == null) return;
        mine = GLFWMouseButtonCallback.create((window, button, action, mods) -> {
            if (action == GLFW.GLFW_PRESS && Minecraft.getInstance().screen == null) {
                long now = System.nanoTime();
                if (button == GLFW.GLFW_MOUSE_BUTTON_LEFT) { LEFT[li] = now; li = (li + 1) % N; }
                else if (button == GLFW.GLFW_MOUSE_BUTTON_RIGHT) { RIGHT[ri] = now; ri = (ri + 1) % N; }
            }
            if (previous != null) previous.invoke(window, button, action, mods);
        });
        previous = GLFW.glfwSetMouseButtonCallback(mc.getWindow().handle(), mine);
    }

    static int left() { return count(LEFT); }
    static int right() { return count(RIGHT); }

    private static int count(long[] ring) {
        long since = System.nanoTime() - 1_000_000_000L;
        int n = 0;
        for (long t : ring) if (t != 0 && t > since) n++;
        return n;
    }
}
