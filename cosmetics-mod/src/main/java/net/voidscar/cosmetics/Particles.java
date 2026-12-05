package net.voidscar.cosmetics;

import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.particles.DustParticleOptions;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.util.RandomSource;
import net.minecraft.world.entity.player.Player;

/**
 * The particles walk styles and emotes give off, in the wearer's colours. Positions are worked out
 * like the launcher's studio: model pixels from the feet, turned with the player's body.
 */
final class Particles {
    private static final RandomSource R = RandomSource.create();
    /** Particles only for players this close to the camera (blocks), and in front of it. */
    static final double RANGE = 24;
    /** At most this many a tick in all, and this many a second from any one player. */
    private static final int PER_TICK = 160, PER_PLAYER_SECOND = 90;
    private static int leftThisTick = PER_TICK;
    // entity id -> {second, count}; a primitive-keyed map (no boxing per spawn)
    private static final it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<int[]> PER_PLAYER = new it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<>();
    // coloured dust settings, made once per colour and size
    private static final it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap<DustParticleOptions> DUST = new it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap<>();

    private Particles() {}

    static void newTick() {
        leftThisTick = PER_TICK;
        if (PER_PLAYER.size() > 256) PER_PLAYER.clear();
    }

    static void spawn(ClientLevel level, Player pl, Anim.Fx f, int primary, int accent, float bloom) {
        int sec = (int) (System.currentTimeMillis() / 1000);
        int[] c = PER_PLAYER.get(pl.getId());
        if (c == null) { c = new int[2]; PER_PLAYER.put(pl.getId(), c); }
        if (c[0] != sec) { c[0] = sec; c[1] = 0; }
        int count = Math.min(f.count(), Math.min(leftThisTick, PER_PLAYER_SECOND - c[1]));
        if (count <= 0) return;
        leftThisTick -= count;
        c[1] += count;
        spawn(level, pl, f, count, primary, accent, bloom);
    }

    private static void spawn(ClientLevel level, Player pl, Anim.Fx f, int count, int primary, int accent, float bloom) {
        double x = pl.getX(), y = pl.getY(), z = pl.getZ();
        double yaw = Math.toRadians(pl.yBodyRot);
        double fx = -Math.sin(yaw), fz = Math.cos(yaw); // the way the body faces
        double h = f.height() / 16.0, spread = f.spread() / 16.0;
        int color = "accent".equals(f.color()) ? accent : primary;
        float size = 0.6F + bloom * 0.9F;
        boolean dark = "dark".equals(f.color());
        for (int i = 0; i < count; i++) {
            double a = R.nextDouble() * Math.PI * 2;
            switch (f.kind()) {
                case "ring" -> {
                    double ang = i * Math.PI * 2 / count, r = spread * (0.6 + 0.4 * R.nextDouble());
                    dust(level, dark, color, size, x + Math.cos(ang) * r, y + h + 0.05, z + Math.sin(ang) * r, 0, 0.01, 0);
                    if (bloom > 0.6F && i % 4 == 0) level.addParticle(ParticleTypes.END_ROD, x + Math.cos(ang) * r, y + h + 0.1, z + Math.sin(ang) * r, 0, 0.02, 0);
                }
                case "burst" -> {
                    double r = spread * R.nextDouble();
                    double px = x + fx * 0.15 + Math.cos(a) * r, py = y + h + (R.nextDouble() - 0.5) * spread, pz = z + fz * 0.15 + Math.sin(a) * r;
                    dust(level, dark, color, size, px, py, pz, 0, 0, 0);
                    if (bloom > 0.5F && i % 3 == 0) level.addParticle(ParticleTypes.ELECTRIC_SPARK, px, py, pz, Math.cos(a) * 0.15, 0.05, Math.sin(a) * 0.15);
                }
                case "rise" -> {
                    double r = spread * Math.sqrt(R.nextDouble());
                    double px = x + Math.cos(a) * r, py = y + h + R.nextDouble() * 0.3, pz = z + Math.sin(a) * r;
                    if (i % 2 == 0) level.addParticle(ParticleTypes.REVERSE_PORTAL, px, py, pz, 0, 0.04 + R.nextDouble() * 0.04, 0);
                    else dust(level, dark, color, size, px, py, pz, 0, 0, 0);
                }
                case "smoke" -> {
                    double r = spread * R.nextDouble();
                    double px = x - fx * 0.2 + Math.cos(a) * r, py = y + h + 0.05, pz = z - fz * 0.2 + Math.sin(a) * r;
                    if (dark) level.addParticle(R.nextBoolean() ? ParticleTypes.SMOKE : ParticleTypes.LARGE_SMOKE, px, py, pz, 0, 0.01, 0);
                    else dust(level, false, color, size * 1.3F, px, py, pz, 0, 0, 0);
                }
                default -> { // trail: a footprint of light where the foot comes down
                    double side = (i % 2 == 0 ? 1 : -1) * 0.12;
                    dust(level, dark, color, size * 0.8F, x + fz * side + (R.nextDouble() - 0.5) * spread, y + 0.05, z - fx * side + (R.nextDouble() - 0.5) * spread, 0, 0, 0);
                }
            }
        }
    }

    private static void dust(ClientLevel level, boolean dark, int color, float size, double x, double y, double z, double vx, double vy, double vz) {
        if (dark) level.addParticle(ParticleTypes.SMOKE, x, y, z, vx, vy, vz);
        else level.addParticle(dust(color, size), x, y, z, vx, vy, vz);
    }

    private static DustParticleOptions dust(int color, float size) {
        int q = Math.round(Math.max(0.3F, Math.min(2.5F, size)) * 10);
        long key = ((long) (color & 0xFFFFFF) << 8) | q;
        DustParticleOptions o = DUST.get(key);
        if (o == null) {
            if (DUST.size() > 512) DUST.clear();
            o = new DustParticleOptions(0xFF000000 | (color & 0xFFFFFF), q / 10F);
            DUST.put(key, o);
        }
        return o;
    }
}
