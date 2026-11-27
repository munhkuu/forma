import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { BodyParams, Fabric, GarmentKind, Pose, Sex } from '../types'
import { fabricMaterial } from './fabrics'
import { BASE_LAYER, BASE_WEAR, withBaseLayer } from '../data/baseLayer'
import femaleMeta from '../data/avatar-female.json'
import maleMeta from '../data/avatar-male.json'

// The avatar is a MakeHuman body built in Blender (blender/build_avatar.py) and loaded from public/avatar/<sex>.glb.
// Every body slider is a pair of morph targets ("hips+", "hips-") on the body and on everything fitted to it
// (eyes, brows, lashes, hair, garments); measurements come from the JSON written by the same build.
// Garments (blender/garments.py) are meshes named after their kind. Each has an "ease" key, EASE_KEY_CM more girth
// (model scale), and the JSON says how much girth it already has over the body ("built"), at chest or hips.
// Tops and outerwear also have "over": the same garment over the layers below it sized up one ease key.

type Quantity = 'height' | 'ground' | 'chest' | 'waist' | 'hips'
interface Meta {
  base: Record<Quantity, number>
  keys: Record<string, Record<Quantity, number>>
  bones: string[]
  garments: Record<string, { built: number }>
  lift: Record<string, number>
  /** Garment per bit of the body's _cover attribute: the body vertices well inside that garment. */
  cover: string[]
}
const META: Record<Sex, Meta> = { female: femaleMeta as Meta, male: maleMeta as Meta }

export const SLIDER_KEYS = ['weight', 'shoulders', 'chest', 'waist', 'hips'] as const
const EASE_KEY_CM = 10

/** A garment to show: its fabric and colour, and how much bigger round than the body it is meant to be (cm). */
export interface Wear {
  kind: GarmentKind
  fabric: Fabric
  color: string
  accent?: string
  ease: number
  /** The mesh to show, when not the kind's own (the base layer's briefs). */
  mesh?: string
}

const SHOE_MESH: Partial<Record<GarmentKind, string>> = { sneakers: 'shoes_sneakers', boots: 'shoes_boots' }
const UNDER_MESH: Partial<Record<GarmentKind, string>> = { bra: 'under_bra', briefs: 'under_briefs' }
/** Layer order: a garment's "over" key follows the largest ease of the layers below it. */
const LAYER: Partial<Record<GarmentKind, number>> = {
  jeans: 0, trousers: 0, shorts: 0, skirt: 0, slipdress: 0, knitdress: 0, leggings: 0, swimsuit: 0,
  tee: 1, longsleeve: 1, sweater: 1, hoodie: 1, sportsbra: 1,
  jacket: 2,
}
const DRESSES = new Set<GarmentKind>(['slipdress', 'knitdress', 'swimsuit'])
/** Bottoms that close round each leg and fully cover the briefs. */
const CLOSED_BOTTOMS = new Set<GarmentKind>(['jeans', 'trousers', 'shorts', 'leggings'])
/** Not draped over in the build (blender/garments.py BULKY): what is worn over them is sized up by their extra girth. */
const BULKY = new Set<GarmentKind>(['sweater', 'hoodie', 'slipdress'])

/** Morph target weights for a body: each slider drives its "+" or "-" key. */
export function influences(p: BodyParams): Record<string, number> {
  const out: Record<string, number> = {}
  for (const k of SLIDER_KEYS) {
    const v = p[k]
    out[k + '+'] = Math.max(0, v)
    out[k + '-'] = Math.max(0, -v)
  }
  out['asian+'] = p.look === 'asian' ? 1 : 0
  return out
}

function quantity(p: BodyParams, q: Quantity, inf = influences(p)): number {
  const m = META[p.sex]
  let v = m.base[q]
  for (const k in inf) if (inf[k] > 0) v += inf[k] * (m.keys[k]?.[q] ?? 0)
  return v
}

/** Scale from the model's own height to the chosen height. */
export const humanScale = (p: BodyParams) => p.height / 100 / quantity(p, 'height')

/** Tape measurements in cm. */
export function humanMeasures(p: BodyParams) {
  const inf = influences(p)
  const s = humanScale(p) * 100
  return {
    chest: Math.round(quantity(p, 'chest', inf) * s),
    waist: Math.round(quantity(p, 'waist', inf) * s),
    hips: Math.round(quantity(p, 'hips', inf) * s),
    height: Math.round(p.height),
  }
}

// ---------------------------------------------------------------- loading

const BASE = import.meta.env.BASE_URL + 'avatar/'
const loaded: Partial<Record<Sex, THREE.Object3D>> = {}
/** Mesh names in each loaded body: a garment only counts as worn if that body has it. */
const meshNames: Partial<Record<Sex, Set<string>>> = {}
const textures = new Map<string, THREE.Texture>()
let loading: Promise<void> | null = null

const TEXTURES = [
  'skin_female.jpg', 'skin_male.jpg', 'eyes.webp', 'brows_female.webp', 'brows_male.webp', 'lashes_female.webp', 'lashes_male.webp',
  'hair_buzz.webp', 'hair_short.webp', 'hair_bob.webp', 'hair_long.webp', 'hair_bun.webp',
]

/** Loads both base bodies and their textures once; every avatar is a clone (sharing geometry, so never dispose it). */
export function loadHumans(): Promise<void> {
  if (!loading) {
    // the GLBs are meshopt-compressed after the Blender build (npm run avatar:compress)
    const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const tl = new THREE.TextureLoader()
    loading = Promise.all([
      ...(['female', 'male'] as const).map(async sex => registerHuman(sex, (await gltf.loadAsync(BASE + sex + '.glb')).scene)),
      ...TEXTURES.map(async f => {
        const t = await tl.loadAsync(BASE + 'tex/' + f)
        t.colorSpace = THREE.SRGBColorSpace
        t.flipY = false // glTF UV convention
        t.anisotropy = 8
        textures.set(f.split('.')[0], t)
      }),
    ]).then(() => undefined)
  }
  return loading
}

/**
 * Takes a loaded body as the base for `sex`. Refuses an incomplete build (a `FORMA_FAST` run, or one that failed
 * half way) instead of showing it: such a file has no garments and no base layer to put on the avatar.
 */
export function registerHuman(sex: Sex, scene: THREE.Object3D) {
  const names = new Set<string>()
  scene.traverse(o => { names.add(o.name) })
  const need = [...BASE_LAYER[sex].map(b => BASE_WEAR[b].mesh), 'body']
  const missing = need.filter(n => !names.has(n))
  if (missing.length || !Object.keys(META[sex].garments).length) {
    throw new Error(`public/avatar/${sex}.glb is an incomplete build (missing ${missing.join(', ') || 'garments'}): run the full Blender build`)
  }
  loaded[sex] = scene
  meshNames[sex] = names
}

export const humansReady = () => !!loaded.female && !!loaded.male

// ---------------------------------------------------------------- materials

const matCache = new Map<string, THREE.Material>()
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined
  if (!m) { m = make(); matCache.set(key, m) }
  return m
}

/** Detail maps are stored at half the texture's average colour, so the tint is doubled. */
const tint = (hex: string) => new THREE.Color(hex).multiplyScalar(2)
const mixHex = (a: string, b: string, t: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()

let pores: THREE.Texture | null = null
/** Tiling skin micro-relief (pores and fine creases), repeated 180 times across the skin atlas (cells well under a millimetre: at 48 they read as scales). */
function poreMap(): THREE.Texture {
  if (pores) return pores
  const N = 256, H = new Float32Array(N * N)
  // a periodic cell pattern: each pixel's height is its distance to the nearest of a jittered grid of pore centres
  const G = 24, pts: [number, number][] = []
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const r = (k: number) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }
    pts.push([(i + r(1)) / G, (j + r(2)) / G])
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, ci = Math.floor(u * G), cj = Math.floor(v * G)
    let d = 9
    for (let oj = -1; oj <= 1; oj++) for (let oi = -1; oi <= 1; oi++) {
      const [px, py] = pts[((cj + oj + G) % G) * G + ((ci + oi + G) % G)]
      let dx = Math.abs(u - px), dy = Math.abs(v - py)
      dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy)
      d = Math.min(d, Math.hypot(dx, dy))
    }
    H[y * N + x] = Math.min(1, d * G * 1.4)
  }
  const data = new Uint8Array(N * N * 4)
  const at = (x: number, y: number) => H[((y + N) % N) * N + ((x + N) % N)]
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * 2, dy = (at(x, y + 1) - at(x, y - 1)) * 2
    const l = Math.hypot(dx, dy, 1), k = (y * N + x) * 4
    data[k] = (-dx / l * 0.5 + 0.5) * 255; data[k + 1] = (-dy / l * 0.5 + 0.5) * 255; data[k + 2] = (1 / l * 0.5 + 0.5) * 255; data[k + 3] = 255
  }
  const t = new THREE.DataTexture(data, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(180, 180)
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  pores = t
  return t
}

function bodyMaterial(p: BodyParams): THREE.Material {
  if (p.finish === 'matte') return cached('matte' + p.skin, () => new THREE.MeshPhysicalMaterial({ color: p.skin, roughness: 0.82, sheen: 0.2, sheenRoughness: 0.8, sheenColor: p.skin }))
  if (p.finish === 'gloss') return cached('gloss' + p.skin, () => new THREE.MeshPhysicalMaterial({ color: p.skin, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }))
  return cached('skin' + p.sex + p.skin, () => {
    const c = new THREE.Color(p.skin)
    return new THREE.MeshPhysicalMaterial({
      map: textures.get('skin_' + p.sex), color: tint(p.skin),
      // pores: a fine tiling normal map breaks the highlight up, which is most of what makes skin read as skin
      // and not as painted plastic
      roughness: 0.5, specularIntensity: 0.55, sheen: 0.4, sheenRoughness: 0.5,
      normalMap: poreMap(), normalScale: new THREE.Vector2(0.22, 0.22),
      sheenColor: c.clone().lerp(new THREE.Color(1, 0.55, 0.45), 0.55).multiplyScalar(0.8),
    })
  })
}

/**
 * The body material with the skin under worn garments left out: a triangle whose corners are all covered (bits of
 * the _cover attribute in `mask`) isn't drawn, so nothing pokes through a garment in a pose it wasn't fitted in.
 */
function coveredMaterial(p: BodyParams, mask: number): THREE.Material {
  const base = bodyMaterial(p)
  if (!mask) return base
  return cached(base.uuid + '|' + mask, () => {
    const m = base.clone()
    m.onBeforeCompile = shader => {
      shader.uniforms.uCover = { value: mask }
      shader.vertexShader = 'attribute float _cover;\nuniform int uCover;\nvarying float vCover;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n\tvCover = (int(_cover + 0.5) & uCover) != 0 ? 1.0 : 0.0;')
      shader.fragmentShader = 'varying float vCover;\n' + shader.fragmentShader.replace(
        'void main() {', 'void main() {\n\tif (vCover > 0.999) discard;')
    }
    m.customProgramCacheKey = () => 'cover'
    return m
  })
}

/** Brows, lashes and hair cards. `soft`: blended instead of cut at alphaTest (brows: a cut edge looked drawn on). */
function strandMaterial(tex: string, hex: string, alphaTest: number, soft = false): THREE.Material {
  return cached(tex + hex + soft, () => new THREE.MeshPhysicalMaterial({
    map: textures.get(tex), color: tint(hex), side: THREE.DoubleSide,
    ...(soft ? { transparent: true, depthWrite: false, alphaTest: 0.02 } : { alphaTest, alphaToCoverage: true }),
    // no sheen on the blended brows: over so little alpha its light turned dark brows tan
    roughness: 0.6, specularIntensity: soft ? 0.1 : 0.3, sheen: soft ? 0 : 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(hex).lerp(new THREE.Color('#fff2dd'), 0.3),
  }))
}

/** Shoes come in parts (blender/build_avatar.py split_shoe): the upper in the product colour, and these. */
function shoePart(zone: string, kind: GarmentKind, w: Wear): THREE.Material {
  const dark = new THREE.Color(w.color).getHSL({ h: 0, s: 0, l: 0 }).l < 0.25
  if (zone === 'accent') return fabricMaterial(w.fabric, w.accent ?? w.color)
  // the boot's "sock" is its shaft: in the leather it reads as a pull-on ankle boot
  if (zone === 'sock') return kind === 'boots' ? fabricMaterial(w.fabric, w.color) : fabricMaterial('jersey', dark ? '#2a2a2e' : '#e8e6e1')
  const sole = kind === 'boots' ? '#1d1916' : dark ? '#202020' : '#ebe8e1'
  return cached('sole' + sole, () => new THREE.MeshPhysicalMaterial({ color: sole, roughness: 0.75, specularIntensity: 0.4 }))
}

const eyeMaterial = () => cached('eyes', () => new THREE.MeshPhysicalMaterial({ map: textures.get('eyes'), alphaTest: 0.5, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 }))

// ---------------------------------------------------------------- poses

interface ArmPose { abd: number; flex: number; twist: number; elbow: number }
interface LegPose { flex: number; abd: number; knee: number }
// [left (+x), right (-x)], degrees. `hip`: the pelvis rolled so the left hip rises (contrapposto); the spine and neck
// turn back the other way so the shoulders tilt opposite and the head stays near level.
interface PoseDef { arm: [ArmPose, ArmPose]; leg: [LegPose, LegPose]; hip?: number }

const POSES: Record<Pose, PoseDef> = {
  apose: {
    arm: [{ abd: 24, flex: 4, twist: 0, elbow: 10 }, { abd: 24, flex: 4, twist: 0, elbow: 10 }],
    leg: [{ flex: 0, abd: 3, knee: 0 }, { flex: 0, abd: 3, knee: 0 }],
  },
  // weight on the left leg, slanted in under the body; the right hip drops and that knee bends. Arms hang loose;
  // clearHands swings them out of skirts as needed.
  relaxed: {
    arm: [{ abd: 13, flex: 3, twist: 15, elbow: 12 }, { abd: 14, flex: 6, twist: 10, elbow: 20 }],
    leg: [{ flex: 0, abd: -2, knee: 0 }, { flex: 10, abd: 7, knee: 18 }],
    hip: 6,
  },
  walk: {
    arm: [{ abd: 12, flex: -18, twist: 5, elbow: 16 }, { abd: 11, flex: 22, twist: 5, elbow: 30 }],
    leg: [{ flex: 20, abd: 1, knee: 6 }, { flex: -16, abd: 1, knee: 20 }],
  },
  hips: {
    arm: [{ abd: 48, flex: -12, twist: 85, elbow: 108 }, { abd: 48, flex: -12, twist: 85, elbow: 108 }],
    leg: [{ flex: 0, abd: 5, knee: 0 }, { flex: 0, abd: 5, knee: 0 }],
  },
}

const rad = THREE.MathUtils.degToRad
const FRONT = new THREE.Vector3(0, 0, 1)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _w = new THREE.Quaternion(), _p = new THREE.Quaternion()

/** Turn a bone so the line from it to `child` points along `dir` (avatar space: y up, +z front). */
function aim(bone: THREE.Bone, child: THREE.Bone, dir: THREE.Vector3) {
  bone.updateWorldMatrix(true, true)
  const cur = child.getWorldPosition(_b).sub(bone.getWorldPosition(_a)).normalize()
  _q.setFromUnitVectors(cur, dir)
  _w.copy(_q).multiply(bone.getWorldQuaternion(_p))
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(_p).invert().multiply(_w))
  bone.updateWorldMatrix(false, true)
}

/** Direction swung `abd` out to the side (sign s) and `flex` forward from straight down. */
const swing = (s: number, abd: number, flex: number) =>
  new THREE.Vector3(s * Math.sin(rad(abd)), -Math.cos(rad(abd)) * Math.cos(rad(flex)), Math.cos(rad(abd)) * Math.sin(rad(flex))).normalize()

/** `d` bent by `angle` towards `toward` (made perpendicular to d). */
function bend(d: THREE.Vector3, toward: THREE.Vector3, angle: number) {
  const perp = toward.clone().addScaledVector(d, -toward.dot(d)).normalize()
  return d.clone().multiplyScalar(Math.cos(rad(angle))).addScaledVector(perp, Math.sin(rad(angle)))
}

function aimArm(B: Record<string, THREE.Bone>, side: 'l' | 'r', arm: ArmPose) {
  const s = side === 'l' ? 1 : -1
  const up = swing(s, arm.abd, arm.flex)
  aim(B['upperarm_' + side], B['lowerarm_' + side], up)
  // twisting the upper arm turns the way the elbow bends: forwards at 0, in towards the body at 90
  const fold = FRONT.clone().applyAxisAngle(up, rad(arm.twist) * s)
  aim(B['lowerarm_' + side], B['hand_' + side], bend(up, fold, arm.elbow))
}

/** Turn a bone by `deg` about the avatar's front axis (+ lifts its left side). */
function roll(bone: THREE.Bone, deg: number) {
  bone.updateWorldMatrix(true, false)
  _q.setFromAxisAngle(FRONT, rad(deg))
  _w.copy(_q).multiply(bone.getWorldQuaternion(_p))
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(_p).invert().multiply(_w))
  bone.updateWorldMatrix(false, true)
}

/** The lower foot's height in the avatar group. */
function footY(h: Human) {
  h.group.updateWorldMatrix(true, true)
  return Math.min(...(['foot_l', 'foot_r'] as const).map(n => h.group.worldToLocal(h.bones[n].getWorldPosition(new THREE.Vector3())).y))
}

/** Pose the skeleton. The model is built in MakeHuman's A pose (arms ~45 degrees out); garments are skinned to it. */
export function applyPose(h: Human, pose: Pose) {
  const def = POSES[pose]
  const B = h.bones
  h.group.updateWorldMatrix(true, true)
  const rest = footY(h)
  if (def.hip) {
    roll(B.pelvis, def.hip)
    roll(B.spine_02, -def.hip * 0.8)
    roll(B.spine_03, -def.hip * 0.8)
    roll(B.neck_01, def.hip * 0.5)
  }
  ;(['l', 'r'] as const).forEach((side, i) => {
    const s = side === 'l' ? 1 : -1
    const leg = def.leg[i]
    aimArm(B, side, def.arm[i])
    const thigh = swing(s, leg.abd, leg.flex)
    aim(B['thigh_' + side], B['calf_' + side], thigh)
    aim(B['calf_' + side], B['foot_' + side], bend(thigh, FRONT.clone().negate(), leg.knee))
  })
  // a rolled pelvis lifts the standing hip, and the foot under it: put that foot back on the floor
  if (def.hip) h.group.children[0].position.y += rest - footY(h)
  if (pose !== 'hips') clearHands(h, def)
}

// ---------------------------------------------------------------- hands clear of the hips

const HIP_BONES = /^(pelvis|spine_01|thigh_[lr])$/
const ARM_BONES = /^(upperarm|lowerarm|hand|index|middle|pinky|ring|thumb)_/
const HAND_GAP = 0.022 // hand bones to the surface beside them: half a hand's thickness and a little air (model m)
const hipVerts = new WeakMap<THREE.BufferGeometry, Int32Array>()
const _v = new THREE.Vector3(), _inv = new THREE.Matrix4()

/** Vertices moved mostly by the pelvis and thighs: where a hanging hand meets the body. */
function hipVertices(m: THREE.SkinnedMesh): Int32Array {
  let out = hipVerts.get(m.geometry)
  if (!out) {
    const hip = m.skeleton.bones.map(b => HIP_BONES.test(b.name))
    const arm = m.skeleton.bones.map(b => ARM_BONES.test(b.name))
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight
    const idx: number[] = []
    for (let i = 0; i < si.count; i++) {
      let a = 0, b = 0
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k)
        if (hip[si.getComponent(i, k)]) a += w
        if (arm[si.getComponent(i, k)]) b += w
      }
      if (a > 0.5 && b < 0.1) idx.push(i)
    }
    hipVerts.set(m.geometry, out = Int32Array.from(idx))
  }
  return out
}

/**
 * The poses are set for the base body: on wider hips, or under a dress that stands off them, a hanging hand would
 * sink in. Swing each arm out until its hand clears the body and what is worn over it, beside the hand.
 */
function clearHands(h: Human, def: PoseDef) {
  const fig = h.group.children[0]
  const B = h.bones
  fig.updateWorldMatrix(true, true)
  _inv.copy(fig.matrixWorld).invert()
  const local = (b: THREE.Bone) => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(_inv)
  // round the hips, in plan: angle and radius about the point between the hip joints
  const c = local(B.thigh_l).add(local(B.thigh_r)).multiplyScalar(0.5)
  // the hips, thighs and what is worn over them don't move with the arms: skin them once
  const ys: number[] = [], as: number[] = [], rs: number[] = []
  for (const m of Object.values(h.meshes)) {
    if (!m.visible || /^(hair_|shoes|brows|lashes|eyes)/.test(m.name)) continue
    const idx = hipVertices(m)
    for (let k = 0; k < idx.length; k++) {
      m.getVertexPosition(idx[k], _v).applyMatrix4(m.matrixWorld).applyMatrix4(_inv)
      ys.push(_v.y); as.push(Math.atan2(_v.x - c.x, _v.z - c.z)); rs.push(Math.hypot(_v.x - c.x, _v.z - c.z))
    }
  }
  ;(['l', 'r'] as const).forEach((side, i) => {
    const arm = { ...def.arm[i] }
    const tips = ['hand', 'index_03', 'middle_03', 'ring_03', 'pinky_03', 'thumb_03'].map(n => B[n + '_' + side]).filter(Boolean)
    for (let round = 0; round < 4; round++) {
      let need = 0
      for (const p of tips.map(local)) {
        const a = Math.atan2(p.x - c.x, p.z - c.z), r = Math.hypot(p.x - c.x, p.z - c.z)
        let out = 0
        for (let k = 0; k < ys.length; k++) {
          if (Math.abs(ys[k] - p.y) < 0.025 && Math.abs(((as[k] - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) < 0.1) out = Math.max(out, rs[k])
        }
        // the arm swings out sideways: a hand at the front of the hips moves out of them slowly
        need = Math.max(need, (out + HAND_GAP - r) / Math.max(Math.abs(Math.sin(a)), 0.4))
      }
      if (need < 0.002) break
      const reach = Math.max(...tips.map(b => local(b).distanceTo(local(B['upperarm_' + side]))))
      arm.abd += THREE.MathUtils.radToDeg(Math.atan2(need, reach)) * 1.15 + 0.3
      aimArm(B, side, arm)
    }
  })
}

// ---------------------------------------------------------------- building

export interface Human {
  group: THREE.Group
  scale: number
  bones: Record<string, THREE.Bone>
  /** Skinned meshes by name (body, eyes, brows, lashes, hair_*, under_*, garments, shoes_*). */
  meshes: Record<string, THREE.SkinnedMesh>
}

export function buildHuman(p: BodyParams, worn: readonly Wear[] = []): Human {
  const src = loaded[p.sex]
  if (!src) throw new Error('loadHumans() first')
  const meta = META[p.sex]
  const fig = cloneSkinned(src) as THREE.Group
  const inf = influences(p)
  const meshes: Record<string, THREE.SkinnedMesh> = {}
  const bones: Record<string, THREE.Bone> = {}
  const skin = p.finish === 'skin'
  const scale = humanScale(p)
  // the locked base layer (src/data/baseLayer.ts): whatever is asked for, the underwear nothing replaces goes on
  // (a garment this body doesn't have, like the swimsuit on the man, is dropped first: it can't replace anything)
  const has = meshNames[p.sex]!
  const meshOf = (k: GarmentKind) => SHOE_MESH[k] ?? UNDER_MESH[k] ?? k
  worn = withBaseLayer(worn.filter(w => has.has(meshOf(w.kind)) || has.has(meshOf(w.kind) + '_sole')), p.sex, b => ({ ...BASE_WEAR[b] }))
  const wearing = new Map<string, Wear>()
  for (const w of worn) wearing.set(w.mesh ?? SHOE_MESH[w.kind] ?? UNDER_MESH[w.kind] ?? w.kind, w)
  // underwear is drawn unless something opaque and closed is worn over it: briefs under trousers, jeans, shorts
  // and leggings; the bra under a top or a dress (not under a jacket alone, which may hang open). Under a skirt or a dress the briefs stay drawn, so a
  // stride shows them, never skin.
  const underCovered = (name: string) => worn.some(w => name !== 'under_bra' ? CLOSED_BOTTOMS.has(w.kind)
    : LAYER[w.kind] === 1 || DRESSES.has(w.kind))
  const shown = (name: string) => wearing.has(name) && !(name.startsWith('under_') && underCovered(name))
  // the size chart's girth over the body, minus what the garment already has, in ease keys. Never below
  // the built drape: it is already as close as the layers allow, and shrinking it pushes skin through.
  const ease = new Map<GarmentKind, number>()
  for (const w of worn) {
    const extra = w.ease / 100 / scale - (meta.garments[w.kind]?.built ?? 0)
    ease.set(w.kind, Math.max(0, extra / (EASE_KEY_CM / 100)))
  }
  const bulk = (k: GarmentKind) =>
    BULKY.has(k) ? Math.max(0, (meta.garments[k]?.built ?? 0) - (meta.garments.tee?.built ?? 0)) / (EASE_KEY_CM / 100) : 0
  const over = (kind: GarmentKind) => {
    let v = 0
    for (const [k, e] of ease) if ((LAYER[k] ?? -1) >= 0 && LAYER[k]! < LAYER[kind]!) v = Math.max(v, e + bulk(k))
    return v
  }
  let lift = 0
  let mask = 0
  meta.cover.forEach((name, i) => { if (shown(name)) mask |= 1 << i })
  fig.traverse(o => {
    if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone
    const m = o as THREE.SkinnedMesh
    if (!m.isMesh) return
    meshes[m.name] = m
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false // skinned + morphed bounds aren't tracked
    const dict = m.morphTargetDictionary
    if (dict && m.morphTargetInfluences) for (const k in dict) m.morphTargetInfluences[dict[k]] = inf[k] ?? 0
    const name = m.name
    if (name === 'body') {
      m.material = coveredMaterial(p, mask)
    }
    else if (name === 'eyes') m.material = skin ? eyeMaterial() : bodyMaterial(p)
    else if (name === 'brows' || name === 'lashes') {
      m.visible = skin
      // lashes dark whatever the hair (as with mascara); brows a shade softer than the hair, or dark hair made them a bar
      const strand = name === 'lashes' ? mixHex(p.hairColor, '#140f0c', 0.7) : mixHex(p.hairColor, p.skin, 0.15)
      m.material = strandMaterial(name + '_' + p.sex, strand, 0.3, name === 'brows')
      m.castShadow = false
    } else if (name.startsWith('hair_')) {
      m.visible = name === 'hair_' + p.hair
      m.material = strandMaterial(name, p.hairColor, 0.45)
    } else if (name.startsWith('under_')) {
      const w = wearing.get(name)
      m.visible = shown(name)
      if (w) m.material = fabricMaterial(w.fabric, w.color)
    } else {
      const [, base, zone] = /^(.*?)(?:_(sole|sock|accent))?$/.exec(name)!
      const w = wearing.get(base)
      m.visible = !!w
      if (!w) return
      // a sock or a boot's shaft is inside a long trouser leg: drawn, its corners came through the jeans' shin
      if (zone === 'sock' && worn.some(x => x.kind === 'jeans' || x.kind === 'trousers')) m.visible = false
      m.material = zone ? shoePart(zone, w.kind, w) : fabricMaterial(w.fabric, w.color)
      lift = Math.max(lift, meta.lift[name] ?? 0)
      if (dict && m.morphTargetInfluences) {
        if (dict.ease !== undefined) m.morphTargetInfluences[dict.ease] = ease.get(w.kind) ?? 0
        if (dict.over !== undefined) m.morphTargetInfluences[dict.over] = over(w.kind)
      }
    }
  })
  const group = new THREE.Group()
  group.name = 'avatar'
  group.add(fig)
  fig.position.y = -quantity(p, 'ground', inf) + lift
  group.scale.setScalar(scale)
  return { group, scale, bones, meshes }
}
