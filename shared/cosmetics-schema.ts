/**
 * Voidscar cosmetics & animation schema — the one source of truth.
 *
 * Everything that can be worn (scarves, effects, wings & cloaks, horns / crowns / visors), every walk
 * style and every emote lives here, with its colours, bloom and keyframes. The launcher's 3D studio,
 * the cosmetics service and the in-game `voidscar-cosmetics` mod all read the same data, so what you
 * see in the launcher is exactly what other players see in game.
 *
 * After editing, run `node tools/build-schema.js`. It writes plain copies for each reader:
 *   src/renderer/studio/schema.js · docs/schema.js · cosmetics-worker/schema.js ·
 *   cosmetics-mod/src/main/resources/assets/voidscar_cosmetics/schema.json
 * (`npm test` fails if a copy is out of date.)
 *
 * Units follow Minecraft's player model, so keyframes mean the same thing in Three.js and in game:
 *   - rotations in degrees, applied Z then Y then X (like ModelPart). +X tips a part forward/down.
 *   - positions in model pixels (1/16 block), Y pointing DOWN, -Z is the player's front,
 *     -X is the player's right.
 *   - `root` moves the whole body; it turns around `pivot` (pixels below the neck: 24 = the feet,
 *     12 = the hips).
 */

/* ------------------------------------------------------------------ types */

export type Hex = `#${string}`;
export type Bone = 'root' | 'head' | 'body' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg';
export const BONES: readonly Bone[] = ['root', 'head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'];

/** One keyframe: [time 0..1, rotX, rotY, rotZ, posX, posY, posZ]. Missing tail values are 0. */
export type Key = readonly [t: number, rx?: number, ry?: number, rz?: number, px?: number, py?: number, pz?: number];

/** Particles an animation gives off. `color` picks the wearer's primary or accent colour. */
export interface Fx {
  /** When it fires (0..1 of the clip). Trails use `every` instead. */
  at?: number;
  /** For walk trails: once per this fraction of a stride. */
  every?: number;
  kind: 'burst' | 'ring' | 'rise' | 'trail' | 'smoke';
  color: 'primary' | 'accent' | 'dark';
  count: number;
  /** Where, in pixels from the feet (Y up here, for readability). */
  height: number;
  /** How far out they spread, in pixels. */
  spread: number;
}

export interface Clip {
  /** Seconds for one play-through (emotes) — walk cycles are one stride and use the walk speed. */
  length: number;
  loop: boolean;
  /** Where `root` turns, in pixels below the neck. */
  pivot: number;
  /** Bones this clip doesn't list keep their normal (vanilla) pose. */
  tracks: Partial<Record<Bone, readonly Key[]>>;
  /** The head still follows where the player looks, scaled by this (0 = locked to the clip). */
  look: number;
  /**
   * How values move between keys: 'smooth' (eases in and out of every key, the default: good for
   * poses held at keys), 'linear' (steady spins), or 'spline' (a curve through the keys with no
   * stop at each one: walk cycles; wraps around for looping clips).
   */
  ease?: 'smooth' | 'linear' | 'spline';
  fx: readonly Fx[];
}

export interface Colors { primary: Hex; accent: Hex; bloom: number /* 0..100 */ }

export interface Style { id: string; name: string; about: string; colors?: Partial<{ color: Hex; second: Hex }> }

export interface Item {
  id: string;
  label: string;
  /** Which studio tab it lives on. */
  tab: 'scarves' | 'effects' | 'wings' | 'head';
  /** The bone it hangs from. */
  bone: 'head' | 'body' | 'root';
  color: Hex;
  /** The second colour's key and default, if the item has one. */
  second: readonly [key: string, label: string, def: Hex] | null;
  styles: readonly Style[];
  presets: { color: readonly Hex[]; second?: readonly Hex[] };
}

export interface WalkStyle {
  id: string;
  name: string;
  about: string;
  defaults: Colors;
  /** null = Minecraft's own walk. */
  cycle: Clip | null;
  /** How much scarves, wings and capes stream behind (0..2). */
  drag: number;
}

export interface Emote {
  id: string;
  name: string;
  about: string;
  icon: string;
  defaults: Colors;
  clip: Clip;
  /** Seconds to blend in and out of the clip. */
  blend: number;
  /** Moving cancels it (looping emotes always stop when you move). */
  cancelOnMove: boolean;
  /**
   * Its sound, heard from where the player stands by anyone nearby: assets/voidscar/sounds/emote/<id>.ogg
   * in the game (made by tools/build-emote-sounds.py), docs/sounds/<id>.ogg on the website.
   * repeat: plays again every time a looping clip comes round. volume: 0..1.
   */
  sound: { volume: number; repeat: boolean };
}

/** A theme for the game's title screen, pause menu and loading screen (and the launcher's picker). */
export interface Theme { id: string; name: string; primary: Hex; accent: Hex; particles: 'motes' | 'embers' | 'dust' | 'none'; about: string }

export interface Schema {
  version: number;
  items: readonly Item[];
  walks: readonly WalkStyle[];
  emotes: readonly Emote[];
  wheel: { slots: 8; defaults: readonly (string | null)[]; key: string };
  live: { path: string; heartbeatSeconds: number; maxEmotesPerMinute: number };
  themes: readonly Theme[];
}

/* ------------------------------------------------------------------ data
   Plain JSON-like data between the markers (tools/build-schema.js reads it). */

export const SCHEMA = /* @data-start */ {
  version: 2,

  items: [
    {
      id: 'scarf', label: 'Scarf', tab: 'scarves', bone: 'body', color: '#171226', second: ['trim', 'Trim', '#a855f7'],
      styles: [
        { id: 'void', name: 'Void Scarf', about: 'Layered wrap with a glowing trim', colors: { color: '#171226', second: '#a855f7' } },
        { id: 'tattered', name: 'Tattered Rift Scarf', about: 'Torn tails split by rift light', colors: { color: '#120e1f', second: '#c026d3' } },
        { id: 'crimson', name: 'Crimson Wrap', about: 'Wrapped across the chest, long tails', colors: { color: '#5b0f1f', second: '#f43f5e' } },
      ],
      presets: { color: ['#171226', '#120e1f', '#5b0f1f', '#2e2442', '#0f172a', '#f8fafc'], second: ['#a855f7', '#c026d3', '#f43f5e', '#22d3ee', '#fbbf24', '#f8fafc'] },
    },
    {
      id: 'aura', label: 'Effect', tab: 'effects', bone: 'root', color: '#9333ea', second: ['accent', 'Accent', '#f43f5e'],
      styles: [
        { id: 'embers', name: 'Void Embers', about: 'Sparks spiral up and fade', colors: { color: '#9333ea', second: '#f43f5e' } },
        { id: 'rift', name: 'Shadow Rift Aura', about: 'Dark smoke over a turning rift', colors: { color: '#7c3aed', second: '#c026d3' } },
        { id: 'sparks', name: 'Crimson Sparks', about: 'Bursts thrown out from your chest', colors: { color: '#f43f5e', second: '#fb7185' } },
        { id: 'runes', name: 'Orbiting Amethyst Runes', about: 'Four runes circle your waist', colors: { color: '#a855f7', second: '#c084fc' } },
      ],
      presets: { color: ['#9333ea', '#7c3aed', '#f43f5e', '#a855f7', '#22d3ee', '#34d399'], second: ['#f43f5e', '#c026d3', '#fb7185', '#c084fc', '#f8fafc', '#fbbf24'] },
    },
    {
      id: 'wings', label: 'Wings', tab: 'wings', bone: 'body', color: '#2e2442', second: null,
      styles: [
        { id: 'seraph', name: 'Seraph Wings', about: 'Layered feathers, a bright edge', colors: { color: '#e9e4f5' } },
        { id: 'fallen', name: 'Fallen Wings', about: 'Torn membrane, crimson veins', colors: { color: '#2e2442' } },
      ],
      presets: { color: ['#2e2442', '#e9e4f5', '#09080d', '#4c1d95', '#7f1d1d', '#c4b5fd'] },
    },
    {
      id: 'cloak', label: 'Cape', tab: 'wings', bone: 'body', color: '#12101a', second: ['trim', 'Rift', '#9333ea'],
      styles: [
        { id: 'rift', name: 'Rift Cloak', about: 'A glowing rift seam down the back' },
        { id: 'sigil', name: 'Sigil Cloak', about: 'The Voidscar sigil' },
        { id: 'scar', name: 'Scar Cloak', about: 'One clean scar' },
        { id: 'plain', name: 'Plain Cloak', about: 'Just the cloth' },
      ],
      presets: { color: ['#12101a', '#09080d', '#2e2442', '#4c1d95', '#7f1d1d', '#f8fafc'], second: ['#9333ea', '#c026d3', '#f43f5e', '#22d3ee', '#f8fafc', '#fbbf24'] },
    },
    {
      id: 'horns', label: 'Horns', tab: 'head', bone: 'head', color: '#1a1524', second: ['tip', 'Glow tip', '#c026d3'],
      styles: [
        { id: 'swept', name: 'Swept Horns', about: 'Back over the head' },
        { id: 'ram', name: 'Ram Horns', about: 'Curled out to the sides' },
      ],
      presets: { color: ['#1a1524', '#09080d', '#2e2442', '#f8fafc', '#7f1d1d', '#4c1d95'], second: ['#c026d3', '#9333ea', '#f43f5e', '#22d3ee', '#f8fafc', '#fbbf24'] },
    },
    {
      id: 'crown', label: 'Crown', tab: 'head', bone: 'head', color: '#c4b5fd', second: null,
      styles: [
        { id: 'crown', name: 'Floating Crown', about: 'Spikes and a crimson gem' },
        { id: 'halo', name: 'Halo', about: 'A slow-turning ring of light' },
      ],
      presets: { color: ['#c4b5fd', '#f8fafc', '#fbbf24', '#f43f5e', '#9333ea', '#22d3ee'] },
    },
    {
      id: 'visor', label: 'Visor', tab: 'head', bone: 'head', color: '#0d0a16', second: ['lens', 'Lens', '#c026d3'],
      styles: [
        { id: 'rift', name: 'Rift Visor', about: 'A dark band with one glowing slit', colors: { color: '#0d0a16', second: '#c026d3' } },
        { id: 'shard', name: 'Shard Visor', about: 'An angled amethyst lens over the eyes', colors: { color: '#1a1524', second: '#a855f7' } },
      ],
      presets: { color: ['#0d0a16', '#1a1524', '#2e2442', '#f8fafc', '#7f1d1d', '#4c1d95'], second: ['#c026d3', '#a855f7', '#f43f5e', '#22d3ee', '#34d399', '#fbbf24'] },
    },
  ],

  walks: [
    {
      id: 'default', name: 'Default', about: "Minecraft's own walk",
      defaults: { primary: '#9333ea', accent: '#c026d3', bloom: 0 }, cycle: null, drag: 1,
    },
    {
      id: 'void-stride', name: 'Void Stride', about: 'Long, sure steps that leave fading footprints',
      defaults: { primary: '#9333ea', accent: '#c026d3', bloom: 60 }, drag: 1.1,
      cycle: {
        length: 1, loop: true, pivot: 24, look: 1, ease: 'spline',
        tracks: {
          root: [[0, 5, -4, 0, 0, 0.41, 0], [0.0625, 5, -3.7, 0.61, 0.13, 0.62, 0], [0.125, 5, -2.83, 1.13, 0.25, -0.46, 0], [0.1875, 5, -1.53, 1.48, 0.32, -0.61, 0], [0.25, 5, 0, 1.6, 0.35, -0.15, 0], [0.3125, 5, 1.53, 1.48, 0.32, -0.01, 0], [0.375, 5, 2.83, 1.13, 0.25, 0, 0], [0.4375, 5, 3.7, 0.61, 0.13, 0, 0], [0.5, 5, 4, 0, 0, 0.41, 0], [0.5625, 5, 3.7, -0.61, -0.13, 0.62, 0], [0.625, 5, 2.83, -1.13, -0.25, -0.46, 0], [0.6875, 5, 1.53, -1.48, -0.32, -0.61, 0], [0.75, 5, 0, -1.6, -0.35, -0.15, 0], [0.8125, 5, -1.53, -1.48, -0.32, -0.01, 0], [0.875, 5, -2.83, -1.13, -0.25, 0, 0], [0.9375, 5, -3.7, -0.61, -0.13, 0, 0], [1, 5, -4, 0, 0, 0.41, 0]],
          body: [[0, 0, 13, 0], [0.0625, 0, 12.01, -0.24], [0.125, 0, 9.19, -0.45], [0.1875, 0, 4.97, -0.59], [0.25, 0, 0, -0.64], [0.3125, 0, -4.97, -0.59], [0.375, 0, -9.19, -0.45], [0.4375, 0, -12.01, -0.24], [0.5, 0, -13, 0], [0.5625, 0, -12.01, 0.24], [0.625, 0, -9.19, 0.45], [0.6875, 0, -4.97, 0.59], [0.75, 0, 0, 0.64], [0.8125, 0, 4.97, 0.59], [0.875, 0, 9.19, 0.45], [0.9375, 0, 12.01, 0.24], [1, 0, 13, 0]],
          head: [[0, -4.25, 3.6, 0], [0.0625, -4.25, 3.33, -0.49], [0.125, -4.25, 2.55, -0.91], [0.1875, -4.25, 1.38, -1.18], [0.25, -4.25, 0, -1.28], [0.3125, -4.25, -1.38, -1.18], [0.375, -4.25, -2.55, -0.91], [0.4375, -4.25, -3.33, -0.49], [0.5, -4.25, -3.6, 0], [0.5625, -4.25, -3.33, 0.49], [0.625, -4.25, -2.55, 0.91], [0.6875, -4.25, -1.38, 1.18], [0.75, -4.25, 0, 1.28], [0.8125, -4.25, 1.38, 1.18], [0.875, -4.25, 2.55, 0.91], [0.9375, -4.25, 3.33, 0.49], [1, -4.25, 3.6, 0]],
          rightArm: [[0, -31.23, 0, 6.93], [0.0625, -31.52, 0, 6.96], [0.125, -27.02, 0, 6.53], [0.1875, -18.4, 0, 5.73], [0.25, -6.98, 0, 4.65], [0.3125, 5.5, 0, 4.52], [0.375, 17.15, 0, 5.61], [0.4375, 26.18, 0, 6.45], [0.5, 31.23, 0, 6.93], [0.5625, 31.52, 0, 6.96], [0.625, 27.02, 0, 6.53], [0.6875, 18.4, 0, 5.73], [0.75, 6.98, 0, 4.65], [0.8125, -5.5, 0, 4.52], [0.875, -17.15, 0, 5.61], [0.9375, -26.18, 0, 6.45], [1, -31.23, 0, 6.93]],
          leftArm: [[0, 31.23, 0, -6.93], [0.0625, 31.52, 0, -6.96], [0.125, 27.02, 0, -6.53], [0.1875, 18.4, 0, -5.73], [0.25, 6.98, 0, -4.65], [0.3125, -5.5, 0, -4.52], [0.375, -17.15, 0, -5.61], [0.4375, -26.18, 0, -6.45], [0.5, -31.23, 0, -6.93], [0.5625, -31.52, 0, -6.96], [0.625, -27.02, 0, -6.53], [0.6875, -18.4, 0, -5.73], [0.75, -6.98, 0, -4.65], [0.8125, 5.5, 0, -4.52], [0.875, 17.15, 0, -5.61], [0.9375, 26.18, 0, -6.45], [1, 31.23, 0, -6.93]],
          rightLeg: [[0, 42.32, 0, 0.5], [0.0625, 45.97, 0, 0.5], [0.125, 31.73, 0, 0.5], [0.1875, 5.69, 0, 0.5], [0.25, -11.08, 0, 0.5], [0.3125, -18.97, 0, 0.5], [0.375, -37.05, 0, 0.5], [0.4375, -47.82, 0, 0.5], [0.5, -46, 0, 0.5], [0.5625, -38.81, 0, 0.5], [0.625, -23, 0, 0.5], [0.6875, -7.19, 0, 0.5], [0.75, 0, 0, 0.5], [0.8125, 6.61, 0, 0.5], [0.875, 21.16, 0, 0.5], [0.9375, 35.71, 0, 0.5], [1, 42.32, 0, 0.5]],
          leftLeg: [[0, -46, 0, -0.5], [0.0625, -38.81, 0, -0.5], [0.125, -23, 0, -0.5], [0.1875, -7.19, 0, -0.5], [0.25, 0, 0, -0.5], [0.3125, 6.61, 0, -0.5], [0.375, 21.16, 0, -0.5], [0.4375, 35.71, 0, -0.5], [0.5, 42.32, 0, -0.5], [0.5625, 45.97, 0, -0.5], [0.625, 31.73, 0, -0.5], [0.6875, 5.69, 0, -0.5], [0.75, -11.08, 0, -0.5], [0.8125, -18.97, 0, -0.5], [0.875, -37.05, 0, -0.5], [0.9375, -47.82, 0, -0.5], [1, -46, 0, -0.5]],
        },
        fx: [{ every: 0.5, kind: 'trail', color: 'primary', count: 4, height: 0, spread: 2 }],
      },
    },
    {
      id: 'phantom-glide', name: 'Phantom Glide', about: 'You drift a hand above the ground, arms trailing',
      defaults: { primary: '#a855f7', accent: '#e9d5ff', bloom: 70 }, drag: 0.6,
      cycle: {
        length: 1, loop: true, pivot: 24, look: 1, ease: 'spline',
        tracks: {
          root: [[0, 9, -2, 0, 0, -2.2, 0], [0.0625, 9, -1.85, 0.96, 0.42, -2.47, 0], [0.125, 9, -1.41, 1.77, 0.78, -2.69, 0], [0.1875, 9, -0.77, 2.31, 1.02, -2.85, 0], [0.25, 9, 0, 2.5, 1.1, -2.9, 0], [0.3125, 9, 0.77, 2.31, 1.02, -2.85, 0], [0.375, 9, 1.41, 1.77, 0.78, -2.69, 0], [0.4375, 9, 1.85, 0.96, 0.42, -2.47, 0], [0.5, 9, 2, 0, 0, -2.2, 0], [0.5625, 9, 1.85, -0.96, -0.42, -1.93, 0], [0.625, 9, 1.41, -1.77, -0.78, -1.71, 0], [0.6875, 9, 0.77, -2.31, -1.02, -1.55, 0], [0.75, 9, 0, -2.5, -1.1, -1.5, 0], [0.8125, 9, -0.77, -2.31, -1.02, -1.55, 0], [0.875, 9, -1.41, -1.77, -0.78, -1.71, 0], [0.9375, 9, -1.85, -0.96, -0.42, -1.93, 0], [1, 9, -2, 0, 0, -2.2, 0]],
          body: [[0, 3, 6, 0], [0.0625, 3, 5.54, -0.38], [0.125, 3, 4.24, -0.71], [0.1875, 3, 2.3, -0.92], [0.25, 3, 0, -1], [0.3125, 3, -2.3, -0.92], [0.375, 3, -4.24, -0.71], [0.4375, 3, -5.54, -0.38], [0.5, 3, -6, 0], [0.5625, 3, -5.54, 0.38], [0.625, 3, -4.24, 0.71], [0.6875, 3, -2.3, 0.92], [0.75, 3, 0, 1], [0.8125, 3, 2.3, 0.92], [0.875, 3, 4.24, 0.71], [0.9375, 3, 5.54, 0.38], [1, 3, 6, 0]],
          head: [[0, -8.1, 1.8, 0], [0.0625, -8.1, 1.66, -0.77], [0.125, -8.1, 1.27, -1.41], [0.1875, -8.1, 0.69, -1.85], [0.25, -8.1, 0, -2], [0.3125, -8.1, -0.69, -1.85], [0.375, -8.1, -1.27, -1.41], [0.4375, -8.1, -1.66, -0.77], [0.5, -8.1, -1.8, 0], [0.5625, -8.1, -1.66, 0.77], [0.625, -8.1, -1.27, 1.41], [0.6875, -8.1, -0.69, 1.85], [0.75, -8.1, 0, 2], [0.8125, -8.1, 0.69, 1.85], [0.875, -8.1, 1.27, 1.41], [0.9375, -8.1, 1.66, 0.77], [1, -8.1, 1.8, 0]],
          rightArm: [[0, 25.63, 0, 17.19], [0.0625, 24.39, 0, 17.81], [0.125, 24, 0, 18], [0.1875, 24.53, 0, 17.73], [0.25, 25.89, 0, 17.05], [0.3125, 27.88, 0, 16.06], [0.375, 30.19, 0, 15.09], [0.4375, 32.47, 0, 16.23], [0.5, 34.37, 0, 17.19], [0.5625, 35.61, 0, 17.81], [0.625, 36, 0, 18], [0.6875, 35.47, 0, 17.73], [0.75, 34.11, 0, 17.05], [0.8125, 32.12, 0, 16.06], [0.875, 29.81, 0, 15.09], [0.9375, 27.53, 0, 16.23], [1, 25.63, 0, 17.19]],
          leftArm: [[0, 34.37, 0, -17.19], [0.0625, 35.61, 0, -17.81], [0.125, 36, 0, -18], [0.1875, 35.47, 0, -17.73], [0.25, 34.11, 0, -17.05], [0.3125, 32.12, 0, -16.06], [0.375, 29.81, 0, -15.09], [0.4375, 27.53, 0, -16.23], [0.5, 25.63, 0, -17.19], [0.5625, 24.39, 0, -17.81], [0.625, 24, 0, -18], [0.6875, 24.53, 0, -17.73], [0.75, 25.89, 0, -17.05], [0.8125, 27.88, 0, -16.06], [0.875, 30.19, 0, -15.09], [0.9375, 32.47, 0, -16.23], [1, 34.37, 0, -17.19]],
          rightLeg: [[0, 17, 0, 0], [0.0625, 15.71, 0, 0], [0.125, 12.02, 0, 0], [0.1875, 6.51, 0, 0], [0.25, 0, 0, 0], [0.3125, -6.51, 0, 0], [0.375, -12.02, 0, 0], [0.4375, -15.71, 0, 0], [0.5, -17, 0, 0], [0.5625, -15.71, 0, 0], [0.625, -12.02, 0, 0], [0.6875, -6.51, 0, 0], [0.75, 0, 0, 0], [0.8125, 6.51, 0, 0], [0.875, 12.02, 0, 0], [0.9375, 15.71, 0, 0], [1, 17, 0, 0]],
          leftLeg: [[0, -17, 0, 0], [0.0625, -15.71, 0, 0], [0.125, -12.02, 0, 0], [0.1875, -6.51, 0, 0], [0.25, 0, 0, 0], [0.3125, 6.51, 0, 0], [0.375, 12.02, 0, 0], [0.4375, 15.71, 0, 0], [0.5, 17, 0, 0], [0.5625, 15.71, 0, 0], [0.625, 12.02, 0, 0], [0.6875, 6.51, 0, 0], [0.75, 0, 0, 0], [0.8125, -6.51, 0, 0], [0.875, -12.02, 0, 0], [0.9375, -15.71, 0, 0], [1, -17, 0, 0]],
        },
        fx: [{ every: 0.25, kind: 'smoke', color: 'accent', count: 2, height: 2, spread: 3 }],
      },
    },
    {
      id: 'shadow-sprint', name: 'Shadow Sprint', about: 'Low and fast, shadow peeling off your heels',
      defaults: { primary: '#1a1524', accent: '#f43f5e', bloom: 55 }, drag: 1.6,
      cycle: {
        length: 1, loop: true, pivot: 24, look: 0.6, ease: 'spline',
        tracks: {
          root: [[0, 15, -5, 0, 0, 0.68, 0.6], [0.0625, 15, -4.62, 0.46, 0.1, 1.04, 0.6], [0.125, 15, -3.54, 0.85, 0.18, -0.77, 0.6], [0.1875, 15, -1.91, 1.11, 0.23, -1.01, 0.6], [0.25, 15, 0, 1.2, 0.25, -0.26, 0.6], [0.3125, 15, 1.91, 1.11, 0.23, -0.01, 0.6], [0.375, 15, 3.54, 0.85, 0.18, 0, 0.6], [0.4375, 15, 4.62, 0.46, 0.1, 0, 0.6], [0.5, 15, 5, 0, 0, 0.68, 0.6], [0.5625, 15, 4.62, -0.46, -0.1, 1.04, 0.6], [0.625, 15, 3.54, -0.85, -0.18, -0.77, 0.6], [0.6875, 15, 1.91, -1.11, -0.23, -1.01, 0.6], [0.75, 15, 0, -1.2, -0.25, -0.26, 0.6], [0.8125, 15, -1.91, -1.11, -0.23, -0.01, 0.6], [0.875, 15, -3.54, -0.85, -0.18, 0, 0.6], [0.9375, 15, -4.62, -0.46, -0.1, 0, 0.6], [1, 15, -5, 0, 0, 0.68, 0.6]],
          body: [[0, 0, 18, 0], [0.0625, 0, 16.63, -0.18], [0.125, 0, 12.73, -0.34], [0.1875, 0, 6.89, -0.44], [0.25, 0, 0, -0.48], [0.3125, 0, -6.89, -0.44], [0.375, 0, -12.73, -0.34], [0.4375, 0, -16.63, -0.18], [0.5, 0, -18, 0], [0.5625, 0, -16.63, 0.18], [0.625, 0, -12.73, 0.34], [0.6875, 0, -6.89, 0.44], [0.75, 0, 0, 0.48], [0.8125, 0, 6.89, 0.44], [0.875, 0, 12.73, 0.34], [0.9375, 0, 16.63, 0.18], [1, 0, 18, 0]],
          head: [[0, -12, 4.5, 0], [0.0625, -12, 4.16, -0.37], [0.125, -12, 3.18, -0.68], [0.1875, -12, 1.72, -0.89], [0.25, -12, 0, -0.96], [0.3125, -12, -1.72, -0.89], [0.375, -12, -3.18, -0.68], [0.4375, -12, -4.16, -0.37], [0.5, -12, -4.5, 0], [0.5625, -12, -4.16, 0.37], [0.625, -12, -3.18, 0.68], [0.6875, -12, -1.72, 0.89], [0.75, -12, 0, 0.96], [0.8125, -12, 1.72, 0.89], [0.875, -12, 3.18, 0.68], [0.9375, -12, 4.16, 0.37], [1, -12, 4.5, 0]],
          rightArm: [[0, -60.9, 0, 9.93], [0.0625, -60.71, 0, 9.92], [0.125, -51.28, 0, 9.31], [0.1875, -34.04, 0, 8.2], [0.25, -11.62, 0, 6.75], [0.3125, 12.57, 0, 6.81], [0.375, 34.85, 0, 8.25], [0.4375, 51.82, 0, 9.34], [0.5, 60.9, 0, 9.93], [0.5625, 60.71, 0, 9.92], [0.625, 51.28, 0, 9.31], [0.6875, 34.04, 0, 8.2], [0.75, 11.62, 0, 6.75], [0.8125, -12.57, 0, 6.81], [0.875, -34.85, 0, 8.25], [0.9375, -51.82, 0, 9.34], [1, -60.9, 0, 9.93]],
          leftArm: [[0, 60.9, 0, -9.93], [0.0625, 60.71, 0, -9.92], [0.125, 51.28, 0, -9.31], [0.1875, 34.04, 0, -8.2], [0.25, 11.62, 0, -6.75], [0.3125, -12.57, 0, -6.81], [0.375, -34.85, 0, -8.25], [0.4375, -51.82, 0, -9.34], [0.5, -60.9, 0, -9.93], [0.5625, -60.71, 0, -9.92], [0.625, -51.28, 0, -9.31], [0.6875, -34.04, 0, -8.2], [0.75, -11.62, 0, -6.75], [0.8125, 12.57, 0, -6.81], [0.875, 34.85, 0, -8.25], [0.9375, 51.82, 0, -9.34], [1, 60.9, 0, -9.93]],
          rightLeg: [[0, 64.4, 0, 0.5], [0.0625, 69.96, 0, 0.5], [0.125, 48.28, 0, 0.5], [0.1875, 8.66, 0, 0.5], [0.25, -16.87, 0, 0.5], [0.3125, -28.87, 0, 0.5], [0.375, -56.37, 0, 0.5], [0.4375, -72.77, 0, 0.5], [0.5, -70, 0, 0.5], [0.5625, -59.06, 0, 0.5], [0.625, -35, 0, 0.5], [0.6875, -10.94, 0, 0.5], [0.75, 0, 0, 0.5], [0.8125, 10.06, 0, 0.5], [0.875, 32.2, 0, 0.5], [0.9375, 54.34, 0, 0.5], [1, 64.4, 0, 0.5]],
          leftLeg: [[0, -70, 0, -0.5], [0.0625, -59.06, 0, -0.5], [0.125, -35, 0, -0.5], [0.1875, -10.94, 0, -0.5], [0.25, 0, 0, -0.5], [0.3125, 10.06, 0, -0.5], [0.375, 32.2, 0, -0.5], [0.4375, 54.34, 0, -0.5], [0.5, 64.4, 0, -0.5], [0.5625, 69.96, 0, -0.5], [0.625, 48.28, 0, -0.5], [0.6875, 8.66, 0, -0.5], [0.75, -16.87, 0, -0.5], [0.8125, -28.87, 0, -0.5], [0.875, -56.37, 0, -0.5], [0.9375, -72.77, 0, -0.5], [1, -70, 0, -0.5]],
        },
        fx: [
          { every: 0.25, kind: 'smoke', color: 'dark', count: 3, height: 1, spread: 2 },
          { every: 0.5, kind: 'trail', color: 'accent', count: 2, height: 1, spread: 2 },
        ],
      },
    },
    {
      id: 'warden-march', name: 'Warden March', about: 'Heavy, swaying stomps that shake sculk from the ground',
      defaults: { primary: '#0f3b3a', accent: '#2dd4bf', bloom: 60 }, drag: 0.8,
      cycle: {
        length: 1, loop: true, pivot: 24, look: 0.7, ease: 'spline',
        tracks: {
          root: [[0, 4, -3.5, 0, 0, 0.72, 0], [0.0625, 4, -3.23, 1.61, 0.99, 1.11, 0], [0.125, 4, -2.47, 2.97, 1.84, -0.82, 0], [0.1875, 4, -1.34, 3.88, 2.4, -1.08, 0], [0.25, 4, 0, 4.2, 2.6, -0.27, 0], [0.3125, 4, 1.34, 3.88, 2.4, -0.01, 0], [0.375, 4, 2.47, 2.97, 1.84, 0, 0], [0.4375, 4, 3.23, 1.61, 0.99, 0, 0], [0.5, 4, 3.5, 0, 0, 0.72, 0], [0.5625, 4, 3.23, -1.61, -0.99, 1.11, 0], [0.625, 4, 2.47, -2.97, -1.84, -0.82, 0], [0.6875, 4, 1.34, -3.88, -2.4, -1.08, 0], [0.75, 4, 0, -4.2, -2.6, -0.27, 0], [0.8125, 4, -1.34, -3.88, -2.4, -0.01, 0], [0.875, 4, -2.47, -2.97, -1.84, 0, 0], [0.9375, 4, -3.23, -1.61, -0.99, 0, 0], [1, 4, -3.5, 0, 0, 0.72, 0]],
          body: [[0, 0, 11.5, 0], [0.0625, 0, 10.62, -0.64], [0.125, 0, 8.13, -1.19], [0.1875, 0, 4.4, -1.55], [0.25, 0, 0, -1.68], [0.3125, 0, -4.4, -1.55], [0.375, 0, -8.13, -1.19], [0.4375, 0, -10.62, -0.64], [0.5, 0, -11.5, 0], [0.5625, 0, -10.62, 0.64], [0.625, 0, -8.13, 1.19], [0.6875, 0, -4.4, 1.55], [0.75, 0, 0, 1.68], [0.8125, 0, 4.4, 1.55], [0.875, 0, 8.13, 1.19], [0.9375, 0, 10.62, 0.64], [1, 0, 11.5, 0]],
          head: [[0, -1.15, 3.15, 0], [0.0625, 0.05, 2.91, -1.29], [0.125, -3.4, 2.23, -2.38], [0.1875, -3.4, 1.21, -3.1], [0.25, -3.4, 0, -3.36], [0.3125, -3.4, -1.21, -3.1], [0.375, -3.4, -2.23, -2.38], [0.4375, -3.4, -2.91, -1.29], [0.5, -1.15, -3.15, 0], [0.5625, 0.05, -2.91, 1.29], [0.625, -3.4, -2.23, 2.38], [0.6875, -3.4, -1.21, 3.1], [0.75, -3.4, 0, 3.36], [0.8125, -3.4, 1.21, 3.1], [0.875, -3.4, 2.23, 2.38], [0.9375, -3.4, 2.91, 1.29], [1, -1.15, 3.15, 0]],
          rightArm: [[0, -28.53, 0, 14.76], [0.0625, -29.91, 0, 14.98], [0.125, -26.73, 0, 14.46], [0.1875, -19.48, 0, 13.25], [0.25, -9.27, 0, 11.55], [0.3125, 2.35, 0, 10.39], [0.375, 13.62, 0, 12.27], [0.4375, 22.81, 0, 13.8], [0.5, 28.53, 0, 14.76], [0.5625, 29.91, 0, 14.98], [0.625, 26.73, 0, 14.46], [0.6875, 19.48, 0, 13.25], [0.75, 9.27, 0, 11.55], [0.8125, -2.35, 0, 10.39], [0.875, -13.62, 0, 12.27], [0.9375, -22.81, 0, 13.8], [1, -28.53, 0, 14.76]],
          leftArm: [[0, 28.53, 0, -14.76], [0.0625, 29.91, 0, -14.98], [0.125, 26.73, 0, -14.46], [0.1875, 19.48, 0, -13.25], [0.25, 9.27, 0, -11.55], [0.3125, -2.35, 0, -10.39], [0.375, -13.62, 0, -12.27], [0.4375, -22.81, 0, -13.8], [0.5, -28.53, 0, -14.76], [0.5625, -29.91, 0, -14.98], [0.625, -26.73, 0, -14.46], [0.6875, -19.48, 0, -13.25], [0.75, -9.27, 0, -11.55], [0.8125, 2.35, 0, -10.39], [0.875, 13.62, 0, -12.27], [0.9375, 22.81, 0, -13.8], [1, 28.53, 0, -14.76]],
          rightLeg: [[0, 36.8, 0, 1.5], [0.0625, 39.98, 0, 1.5], [0.125, 27.59, 0, 1.5], [0.1875, 4.95, 0, 1.5], [0.25, -9.64, 0, 1.5], [0.3125, -16.5, 0, 1.5], [0.375, -32.21, 0, 1.5], [0.4375, -41.58, 0, 1.5], [0.5, -40, 0, 1.5], [0.5625, -33.75, 0, 1.5], [0.625, -20, 0, 1.5], [0.6875, -6.25, 0, 1.5], [0.75, 0, 0, 1.5], [0.8125, 5.75, 0, 1.5], [0.875, 18.4, 0, 1.5], [0.9375, 31.05, 0, 1.5], [1, 36.8, 0, 1.5]],
          leftLeg: [[0, -40, 0, -1.5], [0.0625, -33.75, 0, -1.5], [0.125, -20, 0, -1.5], [0.1875, -6.25, 0, -1.5], [0.25, 0, 0, -1.5], [0.3125, 5.75, 0, -1.5], [0.375, 18.4, 0, -1.5], [0.4375, 31.05, 0, -1.5], [0.5, 36.8, 0, -1.5], [0.5625, 39.98, 0, -1.5], [0.625, 27.59, 0, -1.5], [0.6875, 4.95, 0, -1.5], [0.75, -9.64, 0, -1.5], [0.8125, -16.5, 0, -1.5], [0.875, -32.21, 0, -1.5], [0.9375, -41.58, 0, -1.5], [1, -40, 0, -1.5]],
        },
        fx: [
          { every: 0.5, kind: 'smoke', color: 'dark', count: 4, height: 0, spread: 3 },
          { every: 0.5, kind: 'trail', color: 'accent', count: 3, height: 0, spread: 3 },
        ],
      },
    },
  ],

  emotes: [
    {
      id: 'void-rift-summon', name: 'Void Rift Summon', about: 'Raise both hands and tear open a rift at your feet', icon: '◈',
      defaults: { primary: '#9333ea', accent: '#c026d3', bloom: 90 }, blend: 0.25, cancelOnMove: true, sound: { volume: 1, repeat: false },
      clip: {
        length: 3.2, loop: false, pivot: 24, look: 0.2,
        tracks: {
          root: [[0, 0], [0.2, -6], [0.45, -8, 0, 0, 0, -1], [0.6, 6, 0, 0, 0, 1], [0.85, 4, 0, 0, 0, 0.5], [1, 0]],
          head: [[0, 0], [0.2, -22], [0.45, -28], [0.6, 18], [0.85, 12], [1, 0]],
          rightArm: [[0, 0, 0, 3], [0.2, -150, 0, -22], [0.45, -170, 0, -12], [0.6, -40, 0, 36], [0.85, -30, 0, 40], [1, 0, 0, 3]],
          leftArm: [[0, 0, 0, -3], [0.2, -150, 0, 22], [0.45, -170, 0, 12], [0.6, -40, 0, -36], [0.85, -30, 0, -40], [1, 0, 0, -3]],
        },
        fx: [
          { at: 0.25, kind: 'rise', color: 'accent', count: 18, height: 30, spread: 4 },
          { at: 0.58, kind: 'ring', color: 'primary', count: 36, height: 0, spread: 18 },
          { at: 0.6, kind: 'burst', color: 'accent', count: 24, height: 2, spread: 10 },
          { at: 0.72, kind: 'ring', color: 'accent', count: 28, height: 1, spread: 24 },
        ],
      },
    },
    {
      id: 'shadow-meditation', name: 'Shadow Meditation', about: 'Float cross-legged while shadow motes rise', icon: '☾',
      defaults: { primary: '#2e2442', accent: '#a855f7', bloom: 65 }, blend: 0.6, cancelOnMove: true, sound: { volume: 0.55, repeat: true },
      clip: {
        length: 4, loop: true, pivot: 24, look: 0.15,
        tracks: {
          root: [[0, 0, 0, 0, 0, 7], [0.5, 0, 0, 0, 0, 5.5], [1, 0, 0, 0, 0, 7]],
          body: [[0, 4], [0.5, 2], [1, 4]],
          head: [[0, 14], [0.5, 10], [1, 14]],
          rightArm: [[0, -42, 0, 18], [0.5, -46, 0, 16], [1, -42, 0, 18]],
          leftArm: [[0, -42, 0, -18], [0.5, -46, 0, -16], [1, -42, 0, -18]],
          rightLeg: [[0, -88, 28, 0], [1, -88, 28, 0]],
          leftLeg: [[0, -88, -28, 0], [1, -88, -28, 0]],
        },
        fx: [
          { at: 0.1, kind: 'rise', color: 'accent', count: 6, height: 2, spread: 10 },
          { at: 0.6, kind: 'rise', color: 'primary', count: 6, height: 2, spread: 10 },
        ],
      },
    },
    {
      id: 'crimson-salute', name: 'Crimson Salute', about: 'A sharp salute that throws crimson sparks', icon: '✦',
      defaults: { primary: '#f43f5e', accent: '#fb7185', bloom: 75 }, blend: 0.2, cancelOnMove: false, sound: { volume: 0.9, repeat: false },
      clip: {
        length: 1.8, loop: false, pivot: 24, look: 0.4,
        tracks: {
          root: [[0, 0], [0.15, -2], [0.8, -2], [1, 0]],
          head: [[0, 0], [0.15, -6], [0.8, -6], [1, 0]],
          rightArm: [[0, 0, 0, 3], [0.18, -128, -22, -38], [0.3, -132, -22, -40], [0.78, -132, -22, -40], [1, 0, 0, 3]],
          leftArm: [[0, 0, 0, -3], [0.18, 4, 0, -2], [0.8, 4, 0, -2], [1, 0, 0, -3]],
        },
        fx: [{ at: 0.2, kind: 'burst', color: 'primary', count: 16, height: 27, spread: 4 }],
      },
    },
    {
      id: 'backflip', name: 'Backflip', about: 'Crouch, launch, tuck and land', icon: '↺',
      defaults: { primary: '#c026d3', accent: '#9333ea', bloom: 50 }, blend: 0.12, cancelOnMove: false, sound: { volume: 0.85, repeat: false },
      clip: {
        length: 1.15, loop: false, pivot: 12, look: 0,
        tracks: {
          root: [[0, 0], [0.14, 6, 0, 0, 0, 2], [0.26, -25, 0, 0, 0, -5], [0.5, -180, 0, 0, 0, -12], [0.74, -315, 0, 0, 0, -6], [0.88, -360, 0, 0, 0, 1.5], [1, -360]],
          head: [[0, 0], [0.14, 12], [0.26, -15], [0.5, 25], [0.74, 10], [0.88, 8], [1, 0]],
          rightArm: [[0, 0, 0, 3], [0.14, 40, 0, 6], [0.26, -170, 0, -12], [0.5, -50, 0, 20], [0.74, -40, 0, 20], [0.88, -20, 0, 30], [1, 0, 0, 3]],
          leftArm: [[0, 0, 0, -3], [0.14, 40, 0, -6], [0.26, -170, 0, 12], [0.5, -50, 0, -20], [0.74, -40, 0, -20], [0.88, -20, 0, -30], [1, 0, 0, -3]],
          rightLeg: [[0, 0], [0.14, -20], [0.26, 8], [0.5, -95], [0.74, -40], [0.88, -18], [1, 0]],
          leftLeg: [[0, 0], [0.14, -20], [0.26, 8], [0.5, -95], [0.74, -40], [0.88, -18], [1, 0]],
        },
        fx: [
          { at: 0.25, kind: 'smoke', color: 'dark', count: 8, height: 0, spread: 6 },
          { at: 0.88, kind: 'ring', color: 'primary', count: 16, height: 0, spread: 10 },
        ],
      },
    },
    {
      id: 'wave', name: 'Wave', about: 'A friendly wave', icon: '✋',
      defaults: { primary: '#a855f7', accent: '#c084fc', bloom: 30 }, blend: 0.2, cancelOnMove: false, sound: { volume: 0.7, repeat: false },
      clip: {
        length: 2.2, loop: false, pivot: 24, look: 0.8,
        tracks: {
          body: [[0, 0], [0.15, 0, -4], [0.85, 0, -4], [1, 0]],
          head: [[0, 0], [0.15, 0, 0, -6], [0.85, 0, 0, -6], [1, 0]],
          rightArm: [[0, 0, 0, 3], [0.15, -160, 0, -14], [0.27, -160, 0, -36], [0.39, -160, 0, -10], [0.51, -160, 0, -36], [0.63, -160, 0, -10], [0.75, -160, 0, -34], [0.86, -160, 0, -14], [1, 0, 0, 3]],
        },
        fx: [],
      },
    },
    {
      id: 'breakdance', name: 'Breakdance', about: 'Drop low and spin, arms out, legs kicking', icon: '✺',
      defaults: { primary: '#c026d3', accent: '#22d3ee', bloom: 55 }, blend: 0.25, cancelOnMove: true, sound: { volume: 0.75, repeat: true },
      clip: {
        length: 2.4, loop: true, pivot: 24, look: 0, ease: 'linear',
        tracks: {
          root: [[0, 0, 0, 0, 0, 4], [0.25, 0, 180, 0, 0, 5], [0.5, 0, 360, 0, 0, 4], [0.75, 0, 540, 0, 0, 5], [1, 0, 720, 0, 0, 4]],
          body: [[0, 10, 0, 6], [0.25, 14, 0, -6], [0.5, 10, 0, 6], [0.75, 14, 0, -6], [1, 10, 0, 6]],
          head: [[0, -6], [0.5, -2], [1, -6]],
          rightArm: [[0, -10, 0, 95], [0.25, -40, 0, 80], [0.5, -10, 0, 95], [0.75, -40, 0, 80], [1, -10, 0, 95]],
          leftArm: [[0, -40, 0, -80], [0.25, -10, 0, -95], [0.5, -40, 0, -80], [0.75, -10, 0, -95], [1, -40, 0, -80]],
          rightLeg: [[0, -70, 0, 10], [0.25, 30, 0, 4], [0.5, -70, 0, 10], [0.75, 30, 0, 4], [1, -70, 0, 10]],
          leftLeg: [[0, 30, 0, -4], [0.25, -70, 0, -10], [0.5, 30, 0, -4], [0.75, -70, 0, -10], [1, 30, 0, -4]],
        },
        fx: [{ at: 0.05, kind: 'ring', color: 'accent', count: 14, height: 0, spread: 9 }, { at: 0.55, kind: 'ring', color: 'primary', count: 14, height: 0, spread: 9 }],
      },
    },
    {
      id: 'sit', name: 'Sit', about: 'Sit down and lean back on your hands', icon: '◒',
      defaults: { primary: '#a855f7', accent: '#c084fc', bloom: 20 }, blend: 0.45, cancelOnMove: true, sound: { volume: 0.6, repeat: false },
      clip: {
        length: 4, loop: true, pivot: 24, look: 0.9,
        tracks: {
          root: [[0, 0, 0, 0, 0, 10], [0.5, 0, 0, 0, 0, 10.2], [1, 0, 0, 0, 0, 10]],
          body: [[0, -6], [0.5, -7], [1, -6]],
          rightArm: [[0, 28, 0, 12], [0.5, 30, 0, 12], [1, 28, 0, 12]],
          leftArm: [[0, 28, 0, -12], [0.5, 30, 0, -12], [1, 28, 0, -12]],
          rightLeg: [[0, -88, 8], [1, -88, 8]],
          leftLeg: [[0, -88, -8], [1, -88, -8]],
        },
        fx: [],
      },
    },
    {
      id: 'facepalm', name: 'Facepalm', about: 'Hand to face, head shaking slowly', icon: '☹',
      defaults: { primary: '#9333ea', accent: '#c026d3', bloom: 10 }, blend: 0.18, cancelOnMove: false, sound: { volume: 0.8, repeat: false },
      clip: {
        length: 2, loop: false, pivot: 24, look: 0.3,
        tracks: {
          root: [[0, 0], [0.2, 3], [0.82, 3], [1, 0]],
          head: [[0, 0], [0.2, 22], [0.4, 22, -8], [0.55, 22, 8], [0.7, 22, -6], [0.82, 22], [1, 0]],
          rightArm: [[0, 0, 0, 3], [0.2, -118, 0, -38], [0.82, -118, 0, -38], [1, 0, 0, 3]],
          leftArm: [[0, 0, 0, -3], [0.2, 6, 0, -6], [0.82, 6, 0, -6], [1, 0, 0, -3]],
        },
        fx: [],
      },
    },
  ],

  wheel: { slots: 8, defaults: ['wave', 'crimson-salute', 'backflip', 'void-rift-summon', 'shadow-meditation', 'breakdance', 'sit', 'facepalm'], key: 'B' },
  live: { path: '/v1/live', heartbeatSeconds: 25, maxEmotesPerMinute: 20 },

  // In-game themes (config/voidscar-theme.json). "custom" takes your own two colours from the launcher.
  themes: [
    { id: 'amethyst', name: 'Voidscar Amethyst', primary: '#9333ea', accent: '#c026d3', particles: 'motes', about: 'Violet glass and drifting amethyst motes' },
    { id: 'crimson', name: 'Crimson Rift', primary: '#f43f5e', accent: '#9333ea', particles: 'embers', about: 'Crimson edges and rising embers' },
    { id: 'abyssal', name: 'Abyssal Cyan', primary: '#22d3ee', accent: '#6366f1', particles: 'dust', about: 'Deep-sea cyan and slow void dust' },
    { id: 'obsidian', name: 'Obsidian Minimal', primary: '#e4e4e7', accent: '#a855f7', particles: 'none', about: 'Quiet black glass, nothing moving' },
    { id: 'custom', name: 'Custom', primary: '#9333ea', accent: '#c026d3', particles: 'motes', about: 'Your own primary and accent colours' },
  ],
} /* @data-end */ as const satisfies Schema;

/* ------------------------------------------------------------------ what a player saves
   items.<id>: { on, color, style, glow, <second key> }   (as before)
   items.walk:   { style, color, accent, glow }            style = a walk id
   items.emotes: { color, accent, glow, wheel: [6 × emote id | null] }
*/
export interface Worn { on: boolean; color: Hex; style: string; glow: number; [second: string]: unknown }
export interface WalkChoice { style: string; color: Hex; accent: Hex; glow: number }
export interface EmoteChoice { color: Hex; accent: Hex; glow: number; wheel: (string | null)[] }
