import * as THREE from 'three'
import { useSyncExternalStore } from 'react'
import { avatarReady, buildAvatar, type WornItem } from './avatar'
import { humanMeasures } from './human'
import { recommendSize } from '../data/sizing'
import { productById, type Product } from '../data/products'
import { DEFAULT_BODY } from '../store'
import { LIGHTS } from './presets'
import { buildSet, studioEnvironment } from './studio'

// Product "photos": every product rendered once on a studio mannequin with an offscreen renderer,
// cached as image URLs. Generated one at a time in the background so the page stays responsive.

const W = 560, H = 700
const cache = new Map<string, string>()
const listeners = new Set<() => void>()
const queue: { key: string; product: Product; color: string }[] = []
let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let busy = false

const keyOf = (id: string, color: string) => `${id}|${color}`

function setup() {
  // The fitting room's Softbox studio, so product shots and the avatar look like the same shoot.
  const L = LIGHTS.softbox
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(W, H)
  renderer.setPixelRatio(1)
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = L.exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  scene = new THREE.Scene()
  scene.background = new THREE.Color(L.bg)
  scene.environment = studioEnvironment(renderer, L.envKind)
  scene.environmentIntensity = L.env
  const key = new THREE.DirectionalLight(L.key.color, L.key.intensity * 1.2)
  key.position.set(-2.2, 4, 3.4)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  key.shadow.radius = 8
  Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 2.2, bottom: -0.3 })
  scene.add(key)
  for (const l of [L.fill, L.rim]) {
    const d = new THREE.DirectionalLight(l.color, l.intensity)
    d.position.set(...l.pos)
    scene.add(d)
  }
  scene.add(buildSet(L))
}

function companions(p: Product, measures: { chest: number; hips: number }): WornItem[] {
  const pick = (id: string, color = 0): WornItem => {
    const product = productById(id)!
    return { product, color: product.colors[color], size: recommendSize(product, measures) }
  }
  const fem = p.shotOn === 'female'
  switch (p.slot) {
    case 'top': return [fem ? pick('wide-trouser', 0) : pick('straight-jean'), pick('court-sneaker')]
    case 'outer': return [pick('essential-tee', fem ? 1 : 0), fem ? pick('wide-trouser', 0) : pick('straight-jean'), pick('chelsea-boot')]
    case 'bottom': return [pick('essential-tee', p.id === 'run-short' ? 1 : 0), pick('court-sneaker', p.id === 'run-short' ? 1 : 0)]
    case 'dress': return [pick('chelsea-boot')]
    case 'shoes': return [pick('essential-tee'), pick('straight-jean')]
    case 'bra': return [pick('everyday-brief')]
    case 'briefs': return [pick('soft-bandeau')]
  }
}

// Editorial crops: tops and dresses cut just under the nose (no half heads), bottoms from the waist down.
function frame(p: Product, scale: number): { pos: THREE.Vector3; target: THREE.Vector3; fov: number } {
  const s = scale
  switch (p.slot) {
    case 'top':
    case 'outer': return { pos: new THREE.Vector3(0.42, 1.2 * s, 1.62), target: new THREE.Vector3(0, 1.17 * s, 0), fov: 30 }
    case 'bottom': return { pos: new THREE.Vector3(0.55, 0.8 * s, 2.35), target: new THREE.Vector3(0, 0.6 * s, 0), fov: 30 }
    case 'dress': return { pos: new THREE.Vector3(0.6, 0.86 * s, 3.05), target: new THREE.Vector3(0, 0.79 * s, 0), fov: 30 }
    case 'shoes': return { pos: new THREE.Vector3(0.42, 0.42, 1.2), target: new THREE.Vector3(0, 0.1, 0.03), fov: 30 }
    case 'bra': return { pos: new THREE.Vector3(0.36, 1.18 * s, 1.25), target: new THREE.Vector3(0, 1.16 * s, 0), fov: 30 }
    case 'briefs': return { pos: new THREE.Vector3(0.45, 0.92 * s, 1.35), target: new THREE.Vector3(0, 0.9 * s, 0), fov: 30 }
  }
}

function renderOne(product: Product, colorName: string): string {
  if (!renderer) setup()
  const color = product.colors.find(c => c.name === colorName) ?? product.colors[0]
  const body = { ...DEFAULT_BODY[product.shotOn], finish: 'matte' as const, skin: '#5d5c60', hair: 'none' as const }
  const measures = humanMeasures(body)
  const group = buildAvatar(body, product.slot === 'shoes' ? 'apose' : 'relaxed', [
    { product, color, size: recommendSize(product, measures) },
    ...companions(product, measures),
  ])
  group.rotation.y = product.slot === 'shoes' ? -0.35 : -0.25
  scene!.add(group)
  const f = frame(product, body.height / 175)
  const cam = new THREE.PerspectiveCamera(f.fov, W / H, 0.05, 30)
  cam.position.copy(f.pos)
  cam.lookAt(f.target)
  renderer!.render(scene!, cam)
  const url = renderer!.domElement.toDataURL('image/jpeg', 0.88)
  scene!.remove(group)
  return url
}

function pump() {
  if (busy) return
  const next = queue.shift()
  if (!next) return
  busy = true
  avatarReady().then(() => setTimeout(() => {
    try {
      if (!cache.has(next.key)) cache.set(next.key, renderOne(next.product, next.color))
    } catch (e) {
      console.error('thumbnail failed', next.key, e)
      cache.set(next.key, '')
    }
    busy = false
    listeners.forEach(l => l())
    pump()
  }, 30))
}

export function requestThumb(product: Product, color: string) {
  const key = keyOf(product.id, color)
  if (cache.has(key) || queue.some(q => q.key === key)) return
  queue.push({ key, product, color })
  pump()
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Image URL for a product in a colour; undefined while it is being rendered. */
export function useThumb(product: Product | undefined, color?: string): string | undefined {
  const c = color ?? product?.colors[0].name ?? ''
  const key = product ? keyOf(product.id, c) : ''
  const url = useSyncExternalStore(subscribe, () => (key ? cache.get(key) : undefined))
  if (product && url === undefined) requestThumb(product, c)
  return url
}
