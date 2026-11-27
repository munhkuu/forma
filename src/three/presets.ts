import type { Lighting } from '../types'

export type EnvKind = 'softbox' | 'daylight' | 'night'

export interface LightPreset {
  label: string
  hint: string
  /** CSS colour behind the canvas (shown while it loads); matches the set's horizon. */
  bg: string
  /** Seamless cove colours: floor under the avatar, the horizon where floor turns into wall, and high on the wall. */
  set: { center: string; horizon: string; top: string }
  /** Which studio environment map lights reflections (see studio.ts). */
  envKind: EnvKind
  /** Strength of that environment map (soft light from every side). */
  env: number
  /** Renderer tone-mapping exposure. */
  exposure: number
  /** Opacity of the key light's cast shadow on the floor. */
  shadow: number
  /** Contact shadow opacity under the feet. */
  contact: number
  /** Blur radius of the key light's shadow map (higher = softer). */
  shadowRadius: number
  key: { color: string; intensity: number; pos: [number, number, number] }
  fill: { color: string; intensity: number; pos: [number, number, number] }
  rim: { color: string; intensity: number; pos: [number, number, number] }
  dark: boolean
}

// Light colours stay close to neutral so garments keep their catalogue colour under every preset;
// the presets differ in direction, contrast and surroundings rather than in tint.
export const LIGHTS: Record<Lighting, LightPreset> = {
  // A white photo cove lit by big softboxes: airy, almost shadowless, the most faithful colour.
  softbox: {
    label: 'Softbox', hint: 'White photo studio, big soft light, true colour',
    bg: '#e9e8e4', set: { center: '#f7f6f3', horizon: '#e7e5e0', top: '#d6d4cf' },
    envKind: 'softbox', env: 0.78, exposure: 1.0, shadow: 0.18, contact: 0.42, shadowRadius: 14, dark: false,
    key: { color: '#fffaf3', intensity: 2.3, pos: [-1.8, 4.0, 3.2] },
    fill: { color: '#f4f6fa', intensity: 0.45, pos: [2.8, 1.8, 2.6] },
    rim: { color: '#ffffff', intensity: 1.4, pos: [1.4, 3.2, -3.2] },
  },
  // Low warm sun from one side: crisp, long cast shadow, sand-coloured set, cool sky fill.
  daylight: {
    label: 'Daylight', hint: 'Warm sun from one side, crisp shadows, cool sky fill',
    bg: '#e6ddcf', set: { center: '#f3ece1', horizon: '#e4d9c8', top: '#cdbfa9' },
    envKind: 'daylight', env: 0.6, exposure: 1.02, shadow: 0.34, contact: 0.3, shadowRadius: 1.5, dark: false,
    key: { color: '#ffeccc', intensity: 3.6, pos: [4.2, 3.6, 1.6] },
    fill: { color: '#cfe0f5', intensity: 0.5, pos: [-3, 3, 2.5] },
    rim: { color: '#fff4e2', intensity: 0.6, pos: [-2, 3, -3] },
  },
  // Dark set with a pool of light on the floor, one hard key and a cool rim.
  night: {
    label: 'Night editorial', hint: 'Dark set, one hard key and a cool rim',
    bg: '#141418', set: { center: '#38373c', horizon: '#18181c', top: '#0d0d10' },
    envKind: 'night', env: 0.5, exposure: 1.0, shadow: 0.55, contact: 0.7, shadowRadius: 2, dark: true,
    key: { color: '#fff1e2', intensity: 3.2, pos: [2.8, 3.4, 1.8] },
    fill: { color: '#9aa3c0', intensity: 0.15, pos: [-3, 1.5, 2] },
    rim: { color: '#c9d4ff', intensity: 3.4, pos: [-2.2, 2.8, -2.6] },
  },
}

export const LIGHT_ORDER: Lighting[] = ['softbox', 'daylight', 'night']
