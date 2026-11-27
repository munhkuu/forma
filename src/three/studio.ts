import * as THREE from 'three'
import type { EnvKind, LightPreset } from './presets'
import { clamp, lerp, smooth } from './geom'

// The photo studio around the avatar: a seamless cove (floor curving into the wall, all the way round so
// the set holds at every orbit angle) painted with a soft light falloff, a shadow catcher on its floor,
// and an environment map of softboxes and strip lights for believable reflections on skin and cloth.

const FLOOR = 6, COVE = 3, WALL = 16

/** Unlit cove with baked falloff, plus a transparent floor that only shows the key light's shadow. */
export function buildSet(p: LightPreset): THREE.Group {
  const g = new THREE.Group()
  g.name = 'set'

  // Profile (radius, height) from the centre outwards; s = distance along it.
  const prof: THREE.Vector2[] = []
  for (let i = 0; i <= 30; i++) prof.push(new THREE.Vector2((i / 30) * FLOOR, 0))
  for (let i = 1; i <= 24; i++) {
    const a = (i / 24) * (Math.PI / 2)
    prof.push(new THREE.Vector2(FLOOR + Math.sin(a) * COVE, COVE - Math.cos(a) * COVE))
  }
  for (let i = 1; i <= 16; i++) prof.push(new THREE.Vector2(FLOOR + COVE, COVE + (i / 16) * WALL))
  const geo = new THREE.LatheGeometry(prof, 128)

  const center = new THREE.Color(p.set.center), horizon = new THREE.Color(p.set.horizon), top = new THREE.Color(p.set.top)
  const pos = geo.attributes.position
  const col = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  const arc = COVE * (Math.PI / 2)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const r = Math.hypot(x, z)
    // Distance along the profile: floor radius, then round the cove, then up the wall.
    let s: number
    if (y < 1e-4) s = r
    else if (r < FLOOR + COVE - 1e-4) s = FLOOR + COVE * Math.asin(clamp((r - FLOOR) / COVE))
    else s = FLOOR + arc + (y - COVE)
    // A pool of light under the avatar that fades to the horizon, then the wall darkens with height.
    const t = smooth(0.4, FLOOR + arc * 0.6, s)
    c.copy(center).lerp(horizon, Math.pow(t, 0.9))
    const up = clamp((s - FLOOR - arc * 0.6) / 9)
    c.lerp(top, smooth(0, 1, up))
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const cove = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, dithering: true, fog: false }))
  cove.name = 'cove'
  g.add(cove)

  const catcher = new THREE.Mesh(new THREE.CircleGeometry(FLOOR, 64), new THREE.ShadowMaterial({ opacity: p.shadow, color: p.dark ? '#000000' : '#3a342c' }))
  catcher.rotation.x = -Math.PI / 2
  catcher.position.y = 0.001
  catcher.receiveShadow = true
  catcher.name = 'shadow-catcher'
  g.add(catcher)
  return g
}

export function disposeSet(g: THREE.Object3D) {
  g.traverse(o => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    ;(m.material as THREE.Material).dispose()
  })
}

// ---------------------------------------------------------------- environment

interface Panel { size: [number, number]; pos: [number, number, number]; power: number; color?: string }
interface EnvSpec { room: [string, string, string]; panels: Panel[] }

// room = [floor, horizon, ceiling] tones of the surrounding sphere (before the panels add light).
const ENV: Record<EnvKind, EnvSpec> = {
  softbox: {
    room: ['#9a978f', '#b8b5ae', '#8c8a86'],
    panels: [
      { size: [2.6, 3.2], pos: [-2.6, 2.6, 3.0], power: 5.5 },    // key softbox, front left
      { size: [3.0, 2.0], pos: [3.0, 1.6, 2.6], power: 2.2 },     // fill, front right
      { size: [4.0, 2.0], pos: [0, 5.0, 0.6], power: 3.5 },       // overhead
      { size: [0.7, 3.6], pos: [-3.0, 2.0, -2.4], power: 7 },     // strip, back left
      { size: [0.7, 3.6], pos: [3.0, 2.0, -2.4], power: 7 },      // strip, back right
    ],
  },
  daylight: {
    room: ['#8f7f69', '#9fb2c6', '#6f8fb5'],
    panels: [
      { size: [1.4, 1.4], pos: [5.0, 4.2, 2.0], power: 26, color: '#ffe6bd' },   // the sun
      { size: [6.0, 3.0], pos: [-4.0, 3.0, 2.0], power: 1.6, color: '#d8e6ff' }, // sky through a window
    ],
  },
  night: {
    room: ['#0b0b0d', '#08080a', '#050506'],
    panels: [
      { size: [1.6, 1.6], pos: [3.0, 3.4, 2.2], power: 12, color: '#fff1e2' },   // hard key
      { size: [0.5, 3.4], pos: [-2.6, 2.2, -2.6], power: 14, color: '#c9d4ff' }, // cool rim strip
      { size: [3.0, 0.6], pos: [0, 0.4, 2.6], power: 0.8, color: '#ffffff' },    // floor bounce
    ],
  },
}

function envScene(kind: EnvKind): THREE.Scene {
  const spec = ENV[kind]
  const scene = new THREE.Scene()
  const sphere = new THREE.SphereGeometry(12, 48, 24)
  const [lo, mid, hi] = spec.room.map(h => new THREE.Color(h))
  const pos = sphere.attributes.position
  const col = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 12
    if (y < 0) c.copy(mid).lerp(lo, smooth(0, 0.4, -y))
    else c.copy(mid).lerp(hi, smooth(0, 0.8, y))
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
  }
  sphere.setAttribute('color', new THREE.BufferAttribute(col, 3))
  scene.add(new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })))
  for (const p of spec.panels) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(p.size[0], p.size[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color ?? '#ffffff').multiplyScalar(p.power), side: THREE.DoubleSide }),
    )
    m.position.set(...p.pos)
    m.lookAt(0, lerp(1, p.pos[1], 0.25), 0)
    scene.add(m)
  }
  return scene
}

const envCache = new WeakMap<THREE.WebGLRenderer, Map<EnvKind, THREE.Texture>>()

/** PMREM-filtered studio environment for a renderer; cached, so switching presets back and forth is free. */
export function studioEnvironment(renderer: THREE.WebGLRenderer, kind: EnvKind): THREE.Texture {
  let byKind = envCache.get(renderer)
  if (!byKind) { byKind = new Map(); envCache.set(renderer, byKind) }
  const hit = byKind.get(kind)
  if (hit) return hit
  const pmrem = new THREE.PMREMGenerator(renderer)
  const scene = envScene(kind)
  const tex = pmrem.fromScene(scene, 0.02).texture
  pmrem.dispose()
  scene.traverse(o => {
    const m = o as THREE.Mesh
    if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() }
  })
  byKind.set(kind, tex)
  return tex
}
