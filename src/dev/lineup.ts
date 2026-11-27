// Dev-only render check: a lineup of avatars in different outfits/poses, viewed from a URL-chosen angle.
import * as THREE from 'three'
import { avatarReady, buildAvatar, type WornItem } from '../three/avatar'
import { productById } from '../data/products'
import type { BodyParams, Lighting, Pose, Size } from '../types'
import { LIGHTS } from '../three/presets'
import { buildSet, studioEnvironment } from '../three/studio'

// dev server only: never part of the production build (vite builds index.html alone)
if (!import.meta.env.DEV) throw new Error('dev page')

const q = new URLSearchParams(location.search)
const view = q.get('view') ?? 'front'
const only = q.get('only')

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.NeutralToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
document.body.style.margin = '0'
document.body.appendChild(renderer.domElement)

// Same studio as the app: ?light=softbox|daylight|night
const L = LIGHTS[(q.get('light') as Lighting) ?? 'softbox'] ?? LIGHTS.softbox
renderer.toneMappingExposure = L.exposure
const scene = new THREE.Scene()
scene.background = new THREE.Color(L.bg)
scene.environment = studioEnvironment(renderer, L.envKind)
scene.environmentIntensity = L.env
const key = new THREE.DirectionalLight(L.key.color, L.key.intensity)
key.position.set(...L.key.pos)
key.castShadow = true
key.shadow.mapSize.set(2048, 2048)
key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 3; key.shadow.camera.bottom = -1
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02
key.shadow.radius = L.shadowRadius
scene.add(key)
for (const l of [L.fill, L.rim]) {
  const d = new THREE.DirectionalLight(l.color, l.intensity)
  d.position.set(...l.pos)
  scene.add(d)
}
scene.add(buildSet(L))

const body = (o: Partial<BodyParams>): BodyParams => ({
  sex: 'female', height: 170, weight: 0, shoulders: 0, chest: 0, waist: 0, hips: 0,
  skin: '#c99a7b', finish: 'skin', hair: 'long', hairColor: '#2b1d14', ...o,
})
const w = (id: string, color = 0, size: Size = 'M'): WornItem => {
  const product = productById(id)!
  return { product, color: product.colors[color], size }
}

const looks: { b: BodyParams; pose: Pose; worn: WornItem[] }[] = [
  { b: body({}), pose: 'apose', worn: [w('essential-tee'), w('straight-jean'), w('court-sneaker')] },
  { b: body({ sex: 'male', height: 182, hair: 'short', skin: '#8d5a3d', hairColor: '#111' }), pose: 'walk', worn: [w('cloud-hoodie'), w('run-short', 0), w('court-sneaker', 1)] },
  { b: body({ hair: 'bob', skin: '#f0cdb6', hairColor: '#b9874f' }), pose: 'relaxed', worn: [w('satin-slip', 1), w('chelsea-boot')] },
  { b: body({ sex: 'male', height: 178, hair: 'buzz', skin: '#e2b896', weight: 0.4 }), pose: 'hips', worn: [w('essential-tee', 1), w('moto-jacket'), w('straight-jean', 2), w('chelsea-boot', 1)] },
  { b: body({ hair: 'bun', skin: '#5e3b2a', hairColor: '#0d0a08', hips: 0.5 }), pose: 'walk', worn: [w('merino-crew'), w('pleated-skirt'), w('chelsea-boot')] },
  { b: body({ hair: 'long', skin: '#d9a888', hairColor: '#4a2f1d' }), pose: 'apose', worn: [w('rib-longsleeve', 2), w('wide-trouser', 1), w('court-sneaker', 2)] },
  { b: body({ sex: 'male', height: 175, hair: 'short', finish: 'matte', skin: '#e9e6e1', hairColor: '#e9e6e1' }), pose: 'apose', worn: [w('everyday-brief', 2)] },
  { b: body({ hair: 'none', finish: 'gloss', skin: '#1e1e20' }), pose: 'relaxed', worn: [w('rib-midi-dress', 0)] },
  { b: body({ height: 168, hair: 'none', finish: 'matte', skin: '#5d5c60' }), pose: 'relaxed', worn: [w('satin-slip', 0, 'XS'), w('chelsea-boot')] },
  { b: body({ hair: 'long', skin: '#b98566', hairColor: '#3a2416', chest: 0.5 }), pose: 'relaxed', worn: [w('soft-bandeau', 2), w('everyday-brief', 1)] },
]

let list = only ? looks.filter((_, i) => only.split(',').includes(String(i))) : looks
// ?bodies=chest:1|hips:1,waist:-0.5: the first look once per body, with these sliders set
const bodies = q.get('bodies')
if (bodies) list = bodies.split('|').map(spec => ({
  ...list[0],
  b: { ...list[0].b, ...Object.fromEntries(spec.split(',').filter(Boolean).map(kv => [kv.split(':')[0], Number(kv.split(':')[1])])) },
}))
// ?wear=moto-jacket,essential-tee: dress every look in these products instead
const wear = q.get('wear')
if (wear) for (const l of list) l.worn = wear.split(',').map(id => w(id))
// ?hair=bob&hc=14100e&skin=e3b79c: the same hair, hair colour and skin on every look (for judging a face)
for (const l of list) {
  if (q.get('hair')) l.b.hair = q.get('hair') as typeof l.b.hair
  if (q.get('hc')) l.b.hairColor = '#' + q.get('hc')
  if (q.get('skin')) l.b.skin = '#' + q.get('skin')
  if (q.get('look')) l.b.look = q.get('look') as typeof l.b.look
}
await avatarReady()
const t0 = performance.now()
list.forEach((l, i) => {
  const group = buildAvatar(l.b, (q.get('pose') as Pose | null) ?? l.pose, l.worn)
  // ?morph=over:0,ease:1: set a garment's size keys (ease, over) on every mesh. Only those: the body's own keys are
  // the sliders, and the base layer can't be hidden or taken off from here (src/data/baseLayer.ts)
  for (const kv of q.get('morph')?.split(',') ?? []) {
    const [k, v] = kv.split(':')
    if (k !== 'ease' && k !== 'over') continue
    group.traverse(o => {
      const m = o as THREE.Mesh
      const i = m.morphTargetDictionary?.[k]
      if (i !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[i] = Math.max(0, Number(v) || 0)
    })
  }
  group.position.x = (i - (list.length - 1) / 2) * 0.75
  scene.add(group)
})
const buildMs = performance.now() - t0

const cam = new THREE.PerspectiveCamera(view === 'close' ? 20 : 30, innerWidth / innerHeight, 0.1, 50)
const span = list.length * 0.75
const dist = Math.max(4.2, span * 1.15)
if (view === 'back') cam.position.set(0, 1.05, -dist)
else if (view === 'side') cam.position.set(dist, 1.05, 0.01)
else if (view === 'close') cam.position.set(0.6, 1.25, 2.4)
else if (view === 'feet') cam.position.set(0.4, 0.35, 2.2)
else cam.position.set(0, 1.05, dist)
cam.lookAt(0, view === 'close' ? 1.15 : view === 'feet' ? 0.15 : 0.9, 0)
// Free camera for close-ups: ?cam=x,y,z&at=x,y,z&fov=12
const vec = (k: string) => q.get(k)?.split(',').map(Number) as [number, number, number] | undefined
const camQ = vec('cam'), atQ = vec('at')
if (camQ) {
  cam.position.set(...camQ)
  cam.fov = Number(q.get('fov') ?? 15)
  cam.updateProjectionMatrix()
  cam.lookAt(...(atQ ?? [0, 1, 0]))
}
renderer.render(scene, cam)
document.title = `built ${list.length} in ${buildMs.toFixed(0)}ms`
console.log(document.title)
