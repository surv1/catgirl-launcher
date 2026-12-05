package net.voidscar.cosmetics;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;
import net.minecraft.client.Minecraft;
import net.minecraft.client.resources.sounds.EntityBoundSoundInstance;
import net.minecraft.client.resources.sounds.SoundInstance;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.entity.player.Player;

/**
 * Each emote's sound (assets/voidscar/sounds.json → sounds/emote/&lt;id&gt;.ogg), played from the player who
 * emotes and following them, so everyone within 24 blocks hears it from where they stand: louder close
 * up, to the left or right as it should be. It goes with Minecraft's Players volume, and the launcher's
 * "Emote sounds" setting turns it off. A looping emote plays its sound again each time round; a sound
 * stops when its emote is cut short (you walk off) or replaced. Client tick thread only.
 */
final class EmoteSounds {
    private EmoteSounds() {}
    static final float RANGE = 24F;
    private static final Map<String, SoundEvent> EVENTS = new HashMap<>();
    private static final ConcurrentLinkedQueue<SoundInstance> CUT = new ConcurrentLinkedQueue<>();

    private static SoundEvent event(String emote) {
        SoundEvent e = EVENTS.get(emote);
        if (e == null) {
            e = SoundEvent.createFixedRangeEvent(Identifier.fromNamespaceAndPath("voidscar", "emote." + emote), RANGE);
            EVENTS.put(emote, e);
        }
        return e;
    }

    /** Every tick for each player who's emoting: start the sound when the clip (or a new round of it) begins. */
    static void tick(Player pl, Anim.Playing p, long now, double distSq) {
        Anim.Emote e = p.emote;
        if (p.end >= 0) {
            if (e.clip().loop() && p.sound != null) { CUT.add(p.sound); p.sound = null; } // walked off: the loop stops with them
            return;
        }
        float length = e.clip().length();
        int round = e.clip().loop() && e.soundRepeat() ? (int) ((now - p.start) / 1000F / length) : 0;
        if (round == p.soundRound) return;
        p.soundRound = round;
        if (!Cosmetics.emoteSounds || e.soundVolume() <= 0 || Bench.ON || distSq > RANGE * RANGE || pl.isInvisible()) return;
        SoundInstance s = new EntityBoundSoundInstance(event(e.id()), SoundSource.PLAYERS, e.soundVolume(), 1F, pl, pl.getRandom().nextLong());
        Minecraft.getInstance().getSoundManager().play(s);
        p.sound = s;
    }

    /**
     * This emote is over (replaced: true when another emote takes its place): stop its sound at the next
     * tick. A one-shot that simply finished keeps its tail (a landing thump can ring past the clip). Any thread.
     */
    static void cut(Anim.Playing p, boolean replaced) {
        SoundInstance s = p.sound;
        if (s != null && (replaced || p.emote.clip().loop())) CUT.add(s);
        p.sound = null;
    }

    static void flush() {
        SoundInstance s;
        while ((s = CUT.poll()) != null) Minecraft.getInstance().getSoundManager().stop(s);
    }
}
