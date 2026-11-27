// Dev-only render check for the Blender avatar (public/avatar): bodies, hair and slider extremes side by side.
import * as THREE from 'three'
import { buildHuman, loadHumans, type Wear } from '../three/human'
import { productById } from '../data/products'
import type { BodyParams, Lighting } from '../types'
import { LIGHTS } from '../three/presets'
import { buildSet, studioEnvironment } from '../three/studio'

// dev server only: never part of the production build (vite builds index.html alone)
if (!import.meta.env.DEV) throw new Error('dev page')

const q = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.NeutralToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
document.body.style.margin = '0'
document.body.appendChild(renderer.domElement)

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
  sex: 'female', height: 168, weight: 0, shoulders: 0, chest: 0, waist: 0, hips: 0,
  skin: '#c99a7b', finish: 'skin', hair: 'long', hairColor: '#2b1d14', ...o,
})
const easeMul = Number(q.get('ease') ?? 1)
// product id, colour index, ease (cm of girth over the body)
const wear = (...items: [string, number, number][]): Wear[] => items.map(([id, c, ease]) => {
  const pr = productById(id)!
  return { kind: pr.kind, fabric: pr.fabric, color: pr.colors[c].hex, accent: pr.colors[c].accent, ease: ease * easeMul }
})
const looks: { b: BodyParams; worn: Wear[] }[] = [
  { b: body({}), worn: wear(['essential-tee', 0, 8], ['straight-jean', 0, 4], ['court-sneaker', 0, 0]) },
  { b: body({ hair: 'bob', skin: '#f0cdb6', hairColor: '#b9874f' }), worn: wear(['satin-slip', 0, 6]) },
  { b: body({ hair: 'bun', skin: '#5e3b2a', hairColor: '#0d0a08', weight: 1 }), worn: wear(['merino-crew', 1, 10], ['pleated-skirt', 0, 6], ['chelsea-boot', 0, 0]) },
  { b: body({ sex: 'male', height: 180, hair: 'short', skin: '#b07b5a', hairColor: '#1a1410' }), worn: wear(['cloud-hoodie', 0, 14], ['wide-trouser', 0, 8], ['court-sneaker', 1, 0]) },
  { b: body({ sex: 'male', height: 178, hair: 'buzz', skin: '#e2b896', weight: -1, shoulders: 1 }), worn: wear(['rib-longsleeve', 0, 2], ['moto-jacket', 0, 8], ['run-short', 0, 6]) },
  { b: body({ hair: 'long', skin: '#8d5a3f', hairColor: '#20160f', hips: 1 }), worn: wear(['rib-midi-dress', 0, 2], ['chelsea-boot', 0, 0]) },
  { b: body({ hair: 'none', finish: 'matte', skin: '#e9e6e1' }), worn: [] }, // nothing chosen: the base layer only
]

await loadHumans()
const only = q.get('only')
const list = only ? looks.filter((_, i) => only.split(',').includes(String(i))) : looks
list.forEach((l, i) => {
  const h = buildHuman(l.b, l.worn)
  h.group.position.x = (i - (list.length - 1) / 2) * 0.75
  scene.add(h.group)
})

const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 50)
const vec = (k: string) => q.get(k)?.split(',').map(Number) as [number, number, number] | undefined
const camQ = vec('cam'), atQ = vec('at')
const dist = Math.max(4.2, list.length * 0.75 * 1.15)
cam.position.set(...(camQ ?? [0, 1.05, dist]))
if (camQ) { cam.fov = Number(q.get('fov') ?? 15); cam.updateProjectionMatrix() }
cam.lookAt(...(atQ ?? [0, 0.9, 0]))
renderer.render(scene, cam)
document.title = 'rendered'
