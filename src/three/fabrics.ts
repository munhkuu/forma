import * as THREE from 'three'
import type { Fabric } from '../types'
import { clamp } from './geom'

// Procedural fabric surfaces. Each fabric is a tileable height function (one tile = TILE metres of cloth),
// turned into a normal map + a subtle colour-variation map, then used by a physically based cloth material.

type HeightFn = (x: number, y: number) => number

const SIZE = 256

/** Tileable value noise on a periodic grid (separate periods per axis allowed). */
function tnoise(x: number, y: number, period: number, periodY = period): number {
  const X = x * period, Y = y * periodY
  const xi = Math.floor(X), yi = Math.floor(Y)
  const xf = X - xi, yf = Y - yi
  const h = (a: number, b: number) => {
    a = ((a % period) + period) % period; b = ((b % periodY) + periodY) % periodY
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  const top = h(xi, yi) * (1 - u) + h(xi + 1, yi) * u
  const bot = h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u
  return top * (1 - v) + bot * v
}

function stitch(cols: number, rows: number, depth = 1): HeightFn {
  // Stockinette: every stitch is a "V" of two slanted loops.
  const ang = 0.45, ca = Math.cos(ang), sa = Math.sin(ang)
  return (x, y) => {
    const u = (x * cols) % 1, v = (y * rows) % 1
    const lobe = (cx: number, dir: number) => {
      const dx = u - cx, dy = v - 0.5
      const rx = dx * ca - dir * dy * sa, ry = dir * dx * sa + dy * ca
      return Math.exp(-((rx * rx) / 0.018 + (ry * ry) / 0.11))
    }
    return Math.pow(Math.max(lobe(0.29, 1), lobe(0.71, -1)), 0.8) * depth
  }
}

function worley(cells: number): HeightFn {
  const pts: [number, number][] = []
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453
    const t = Math.sin(i * 39.346 + j * 11.135) * 24634.6345
    pts.push([(i + (s - Math.floor(s))) / cells, (j + (t - Math.floor(t))) / cells])
  }
  return (x, y) => {
    let d1 = 9, d2 = 9
    for (const [px, py] of pts) {
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const dx = x - (px + ox), dy = y - (py + oy)
        const d = dx * dx + dy * dy
        if (d < d1) { d2 = d1; d1 = d } else if (d < d2) d2 = d
      }
    }
    return clamp((Math.sqrt(d2) - Math.sqrt(d1)) * cells * 1.6)
  }
}

interface FabricDef {
  tile: number
  height: HeightFn
  normal: number
  /** colour variation map amount (0 = flat) */
  mottle: number
  rough: number
  sheen: number
  sheenRough: number
  clearcoat?: number
  metalness?: number
}

const jersey = stitch(10, 13)
const rib = (x: number, y: number) => 0.9 * Math.pow(0.5 + 0.5 * Math.cos(x * Math.PI * 2 * 7), 0.7) + 0.1 * tnoise(x, y, 7, 30)
const knit = stitch(6, 8, 1) // 7.5 mm stitches: at 4 x 5 (12 mm) the merino read as a chunky fisherman's knit
const leather = worley(9)
const shoeLeather = worley(14)
const twill = (lines: number, slub: number): HeightFn => (x, y) => {
  const t = ((x + y) * lines) % 1
  const thread = Math.pow(Math.sin(t * Math.PI), 1.5)
  return thread + slub * (tnoise(x, y, 32, 3) - 0.5)
}

const FABRICS: Record<Fabric, FabricDef> = {
  jersey: { tile: 0.02, height: jersey, normal: 0.2, mottle: 0.06, rough: 0.92, sheen: 0.55, sheenRough: 0.75 },
  rib: { tile: 0.025, height: rib, normal: 0.45, mottle: 0.05, rough: 0.9, sheen: 0.6, sheenRough: 0.7 },
  fleece: { tile: 0.05, height: (x, y) => 0.35 * jersey(x, y) + 0.65 * tnoise(x, y, 16), normal: 0.45, mottle: 0.09, rough: 1, sheen: 1, sheenRough: 0.55 },
  knit: { tile: 0.045, height: (x, y) => knit(x, y) + 0.12 * tnoise(x, y, 40), normal: 0.6, mottle: 0.1, rough: 0.95, sheen: 0.85, sheenRough: 0.6 },
  leather: { tile: 0.035, height: (x, y) => 1 - leather(x, y), normal: 0.07, mottle: 0.08, rough: 0.5, sheen: 0, sheenRough: 1, clearcoat: 0.22 },
  denim: { tile: 0.014, height: twill(9, 0.25), normal: 0.45, mottle: 0, rough: 0.86, sheen: 0.25, sheenRough: 0.8 },
  wool: { tile: 0.012, height: twill(8, 0.15), normal: 0.4, mottle: 0.05, rough: 0.82, sheen: 0.5, sheenRough: 0.65 },
  // satin's shine is a broad soft sheen, not a mirror: at roughness 0.27 it read as vinyl, and its noise normal map broke the highlight into wet blotches
  satin: { tile: 0.03, height: (x, y) => 0.15 * tnoise(x, y, 8), normal: 0.04, mottle: 0.02, rough: 0.46, sheen: 1, sheenRough: 0.32 }, // no anisotropy: without tangents three derives them per triangle, and the highlight broke into blocks
  // stretch activewear / swim knit: too fine to see a stitch, a soft even sheen
  lycra: { tile: 0.02, height: (x, y) => 0.2 * tnoise(x, y, 24), normal: 0.03, mottle: 0.02, rough: 0.6, sheen: 0.6, sheenRough: 0.45 },
  nylon: { tile: 0.02, height: (x, y) => 0.5 * Math.max(Math.pow(Math.abs(Math.cos(x * Math.PI * 4)), 30), Math.pow(Math.abs(Math.cos(y * Math.PI * 4)), 30)) + 0.1 * tnoise(x, y, 8), normal: 0.3, mottle: 0.03, rough: 0.55, sheen: 0.2, sheenRough: 0.5 },
  shoeLeather: { tile: 0.04, height: (x, y) => 1 - shoeLeather(x, y), normal: 0.1, mottle: 0.04, rough: 0.48, sheen: 0, sheenRough: 1, clearcoat: 0.15 },
}

// ---------------------------------------------------------------- texture generation

function heightField(fn: HeightFn): Float32Array {
  const H = new Float32Array(SIZE * SIZE)
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) H[j * SIZE + i] = fn(i / SIZE, j / SIZE)
  return H
}

function canvasTex(draw: (img: ImageData) => void, srgb: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(SIZE, SIZE)
  draw(img)
  ctx.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.needsUpdate = true
  return t
}

function normalTex(H: Float32Array, strength: number): THREE.CanvasTexture {
  return canvasTex(img => {
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const at = (x: number, y: number) => H[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]
      const dx = (at(i + 1, j) - at(i - 1, j)) * strength * 4
      const dy = (at(i, j + 1) - at(i, j - 1)) * strength * 4
      const l = Math.sqrt(dx * dx + dy * dy + 1)
      const k = (j * SIZE + i) * 4
      img.data[k] = ((-dx / l) * 0.5 + 0.5) * 255
      img.data[k + 1] = ((dy / l) * 0.5 + 0.5) * 255
      img.data[k + 2] = ((1 / l) * 0.5 + 0.5) * 255
      img.data[k + 3] = 255
    }
  }, false)
}

/** Greyscale variation (crevices slightly darker), multiplied with the garment colour. */
function mottleTex(H: Float32Array, amount: number): THREE.CanvasTexture {
  return canvasTex(img => {
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const k = (j * SIZE + i) * 4
      const n = 0.6 * tnoise(i / SIZE, j / SIZE, 5) + 0.4 * tnoise(i / SIZE, j / SIZE, 11)
      const v = 255 * clamp(1 - amount + amount * (0.55 * H[j * SIZE + i] + 0.45 * n))
      img.data[k] = img.data[k + 1] = img.data[k + 2] = v
      img.data[k + 3] = 255
    }
  }, true)
}

/** Denim: dyed warp threads over undyed weft that shows through between them. */
function denimTex(H: Float32Array, color: THREE.Color): THREE.CanvasTexture {
  const weft = new THREE.Color(0.86, 0.85, 0.8)
  const c = new THREE.Color()
  return canvasTex(img => {
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const k = (j * SIZE + i) * 4
      const h = H[j * SIZE + i]
      const slub = 0.65 * tnoise(i / SIZE, j / SIZE, 40, 3) + 0.35 * tnoise(i / SIZE, j / SIZE, 9)
      const mix = clamp(0.45 * (1 - h) + 0.25 * slub - 0.12)
      c.copy(color).lerp(weft, mix * 0.55).convertLinearToSRGB()
      img.data[k] = c.r * 255; img.data[k + 1] = c.g * 255; img.data[k + 2] = c.b * 255
      img.data[k + 3] = 255
    }
  }, true)
}

const fieldCache = new Map<Fabric, Float32Array>()
const normalCache = new Map<Fabric, THREE.Texture>()
const mottleCache = new Map<Fabric, THREE.Texture>()
const matCache = new Map<string, THREE.MeshPhysicalMaterial>()

function field(f: Fabric) {
  let H = fieldCache.get(f)
  if (!H) { H = heightField(FABRICS[f].height); fieldCache.set(f, H) }
  return H
}

function tiled<T extends THREE.Texture>(t: T, tile: number): T {
  t.repeat.set(1 / tile, 1 / tile)
  return t
}

export function fabricMaterial(fabric: Fabric, hex: string): THREE.MeshPhysicalMaterial {
  const key = fabric + hex
  const hit = matCache.get(key)
  if (hit) return hit
  const d = FABRICS[fabric]
  const H = field(fabric)
  let nt = normalCache.get(fabric)
  if (!nt) { nt = tiled(normalTex(H, d.normal * 6), d.tile); normalCache.set(fabric, nt) }
  const color = new THREE.Color(hex)
  const m = new THREE.MeshPhysicalMaterial({
    color: fabric === 'denim' ? 0xffffff : color,
    roughness: d.rough,
    metalness: d.metalness ?? 0,
    normalMap: nt,
    normalScale: new THREE.Vector2(1, 1),
    sheen: d.sheen,
    sheenRoughness: d.sheenRough,
    sheenColor: color.clone().lerp(new THREE.Color(1, 1, 1), 0.35),
    clearcoat: d.clearcoat ?? 0,
    clearcoatRoughness: 0.45,
    side: THREE.DoubleSide,
    vertexColors: fabric === 'denim',
  })
  if (fabric === 'denim') {
    m.map = tiled(denimTex(H, color), d.tile)
  } else if (d.mottle > 0) {
    let mt = mottleCache.get(fabric)
    if (!mt) { mt = tiled(mottleTex(H, d.mottle), d.tile); mottleCache.set(fabric, mt) }
    m.map = mt
  }
  matCache.set(key, m)
  return m
}
