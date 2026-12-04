package net.voidscar.client;

import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;

/**
 * One of the twelve modules. Everything the menu needs to draw it (labels, springs, options) is
 * made when the game starts, so the menu and HUD never create objects while drawing.
 */
final class Module {
    final String id;
    final Draw.Label name, sub;
    private final Item item;
    private ItemStack icon;
    final boolean hud;
    final Option[] options;
    boolean on;

    // where it sits on the HUD: fractions of the free space (0 = left/top, 1 = right/bottom) and its size
    float fx, fy, scale = 1F;
    final float defFx, defFy;
    // the size it last drew at, in unscaled pixels (for the editor and for placing it)
    int w = 40, h = 14;

    // menu motion
    final Spring hover = new Spring(0, 420, 1F), toggle = new Spring(0, 380, 0.72F), gear = new Spring(0, 420, 1F);

    Module(String id, String name, String sub, Item item, boolean hud, float fx, float fy, Option... options) {
        this.id = id;
        this.name = new Draw.Label(name, true);
        this.sub = new Draw.Label(sub, false);
        this.item = item;
        this.hud = hud;
        this.fx = this.defFx = fx;
        this.fy = this.defFy = fy;
        this.options = options;
    }

    /** Made the first time it's drawn (items aren't ready when the mod starts). */
    ItemStack icon() { if (icon == null) icon = new ItemStack(item); return icon; }

    Option opt(String key) {
        for (Option o : options) if (o.key.equals(key)) return o;
        return null;
    }
    boolean bool(String key) { Option o = opt(key); return o != null && o.value >= 0.5F; }
    float num(String key) { Option o = opt(key); return o == null ? 0 : o.value; }
    int choice(String key) { Option o = opt(key); return o == null ? 0 : Math.round(o.value); }

    /** A setting: a switch, a choice from a list, or a slider. */
    static final class Option {
        enum Kind { BOOL, CHOICE, SLIDER }
        final String key;
        final Draw.Label label;
        final Kind kind;
        final float min, max, step, def;
        final Draw.Label[] choices;      // CHOICE: one label per value
        final int[] swatches;            // CHOICE: optional colour per value
        final String unit;
        final Draw.Label valueLabel = new Draw.Label(false, true);
        float value;
        final Spring anim = new Spring(0, 380, 0.72F), hover = new Spring(0, 420, 1F);

        private Option(String key, String label, Kind kind, float min, float max, float step, float def, String[] choices, int[] swatches, String unit) {
            this.key = key;
            this.label = new Draw.Label(label, false);
            this.kind = kind;
            this.min = min; this.max = max; this.step = step; this.def = def;
            this.value = def;
            this.unit = unit;
            this.swatches = swatches;
            if (choices != null) {
                this.choices = new Draw.Label[choices.length];
                for (int i = 0; i < choices.length; i++) this.choices[i] = new Draw.Label(choices[i], false);
            } else this.choices = null;
            set(def);
        }

        static Option bool(String key, String label, boolean def) { return new Option(key, label, Kind.BOOL, 0, 1, 1, def ? 1 : 0, null, null, ""); }
        static Option choice(String key, String label, int def, String... values) { return new Option(key, label, Kind.CHOICE, 0, values.length - 1, 1, def, values, null, ""); }
        static Option colors(String key, String label, int def, String[] names, int[] colors) { return new Option(key, label, Kind.CHOICE, 0, names.length - 1, 1, def, names, colors, ""); }
        static Option slider(String key, String label, float min, float max, float step, float def, String unit) { return new Option(key, label, Kind.SLIDER, min, max, step, def, null, null, unit); }

        void set(float v) {
            v = Math.max(min, Math.min(max, Math.round(v / step) * step));
            value = v;
            if (kind == Kind.SLIDER) valueLabel.set((step >= 1 ? String.valueOf(Math.round(v)) : String.format(java.util.Locale.ROOT, "%.1f", v)) + unit);
        }
        void cycle(int dir) {
            int n = choices.length;
            set(((Math.round(value) + dir) % n + n) % n);
        }
    }
}
