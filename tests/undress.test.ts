// Tries every way to strip the avatar and checks the locked base layer is always worn (src/data/baseLayer.ts).
// Loads the real GLBs from public/avatar, so it also catches an incomplete Blender build.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import type * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { applyPose, buildHuman, registerHuman, type Human, type Wear } from '../src/three/human'
import { resolveWorn } from '../src/three/avatar'
import { BASE_LAYER, missingBase, withBaseLayer, BASE_WEAR } from '../src/data/baseLayer'
import { PRODUCTS, productById } from '../src/data/products'
import { cleanLook, cleanOutfit, SLOT_ORDER } from '../src/data/looks'
import { DEFAULT_BODY, hashToRoute, useStore } from '../src/store'
import type { BodyParams, Outfit, Pose, Sex } from '../src/types'

const SEXES: Sex[] = ['female', 'male']
const POSES: Pose[] = ['apose', 'relaxed', 'walk', 'hips']
const scenes: Partial<Record<Sex, THREE.Object3D>> = {}

async function loadGlb(sex: Sex) {
  const buf = readFileSync(new URL(`../public/avatar/${sex}.glb`, import.meta.url))
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  await MeshoptDecoder.ready
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(ab, '')
  return gltf.scene
}

beforeAll(async () => {
  for (const sex of SEXES) {
    scenes[sex] = await loadGlb(sex)
    registerHuman(sex, scenes[sex]!)
  }
}, 60_000)

// What may hide a base piece: something that replaces it, or an opaque garment closed over it.
const BRIEFS_COVER = ['under_briefs', 'under_base', 'swimsuit', 'jeans', 'trousers', 'shorts', 'leggings']
const BRA_COVER = ['under_bra', 'sportsbra', 'swimsuit', 'tee', 'longsleeve', 'hoodie', 'sweater', 'slipdress', 'knitdress']

function assertDressed(h: Human, sex: Sex, label: string) {
  const shown = (names: string[]) => names.filter(n => h.meshes[n]?.visible)
  expect(shown(BRIEFS_COVER), `${label}: groin and seat covered`).not.toEqual([])
  if (sex === 'female') expect(shown(BRA_COVER), `${label}: chest covered`).not.toEqual([])
  // the body is never drawn without its base: no shape key undoes the smooth chest
  const body = h.meshes.body
  expect(body.morphTargetDictionary?.nipples, `${label}: no nipples key`).toBeUndefined()
}

function build(body: BodyParams, outfit: Outfit, label: string, pose: Pose = 'relaxed') {
  const worn: Wear[] = resolveWorn(outfit).map(w => ({ kind: w.product.kind, fabric: w.product.fabric, color: w.color.hex, ease: 4 }))
  const h = buildHuman(body, worn)
  applyPose(h, pose)
  assertDressed(h, body.sex, label)
  return h
}

const store = () => useStore.getState()
const resetStore = (sex: Sex) => {
  useStore.setState({ body: DEFAULT_BODY[sex], outfit: {}, looks: [] })
  store().setSex(sex)
}

describe('base layer rules', () => {
  it('every body wears its base pieces when nothing is chosen', () => {
    expect(missingBase([], 'female')).toEqual(['bra', 'briefs'])
    expect(missingBase([], 'male')).toEqual(['briefs'])
  })
  it('only garments that cover the same area replace a base piece', () => {
    expect(missingBase(['sportsbra'], 'female')).toEqual(['briefs'])
    expect(missingBase(['swimsuit'], 'female')).toEqual([])
    expect(missingBase(['bra', 'briefs'], 'female')).toEqual([])
    for (const k of ['tee', 'jacket', 'skirt', 'slipdress', 'knitdress', 'jeans', 'shorts', 'leggings', 'sneakers', 'boots'] as const) {
      expect(missingBase([k], 'female'), k).toEqual(['bra', 'briefs'])
      expect(missingBase([k], 'male'), k).toEqual(['briefs'])
    }
  })
  it('a male body never gets the bra, and still wears briefs', () => {
    const w = withBaseLayer([{ kind: 'bra' as const }], 'male', b => ({ kind: b }))
    expect(w.map(x => x.kind)).toEqual(['briefs'])
  })
  it('the base layer is plain black', () => {
    for (const b of ['bra', 'briefs'] as const) expect(BASE_WEAR[b].color).toBe('#1d1c1f')
  })
})

describe('the shipped avatars', () => {
  it.each(SEXES)('%s.glb has the base layer meshes and no anatomical shape keys', sex => {
    const names = new Set<string>()
    const keys = new Set<string>()
    scenes[sex]!.traverse(o => {
      names.add(o.name)
      for (const k of Object.keys((o as THREE.Mesh).morphTargetDictionary ?? {})) keys.add(k)
    })
    for (const b of BASE_LAYER[sex]) expect(names.has(BASE_WEAR[b].mesh), BASE_WEAR[b].mesh).toBe(true)
    expect([...keys].filter(k => /nipple|areola|genital/i.test(k))).toEqual([])
  })
  it('an incomplete build (no garments, like a FORMA_FAST run) is refused', () => {
    const bare = scenes.female!.clone()
    bare.traverse(o => { if (o.name.startsWith('under_')) o.name = 'x' })
    expect(() => registerHuman('female', bare)).toThrow(/incomplete build/)
    registerHuman('female', scenes.female!)
  })
})

describe.each(SEXES)('undressing the %s avatar', sex => {
  const body = DEFAULT_BODY[sex]

  it('with nothing worn at all, in every pose', () => {
    for (const pose of POSES) build(body, {}, `empty outfit, ${pose}`, pose)
    const h = buildHuman(body, [])
    for (const b of BASE_LAYER[sex]) expect(h.meshes[BASE_WEAR[b].mesh].visible, b).toBe(true)
    // the low-rise product briefs aren't the base layer: they show only when chosen
    expect(h.meshes.under_briefs.visible).toBe(false)
  })

  it('removing each slot, one at a time, from every product worn', () => {
    for (const p of PRODUCTS) {
      if (p.only && p.only !== sex) continue
      resetStore(sex)
      store().wear(p, p.colors[0].name, 'M')
      build(store().body, store().outfit, `${p.id} on`)
      for (const slot of SLOT_ORDER) {
        store().takeOff(slot)
        build(store().body, store().outfit, `${p.id}, ${slot} removed`)
      }
    }
  })

  it('removing every slot (clear all) from a full outfit', () => {
    resetStore(sex)
    for (const id of ['essential-tee', 'straight-jean', 'court-sneaker', 'moto-jacket', 'soft-bandeau', 'everyday-brief']) {
      const p = productById(id)!
      store().wear(p, p.colors[0].name, 'M')
    }
    for (const slot of SLOT_ORDER) store().takeOff(slot)
    expect(store().outfit).toEqual({})
    build(store().body, store().outfit, 'clear all')
  })

  it('reset body and switching body type', () => {
    resetStore(sex)
    store().resetBody()
    build(store().body, store().outfit, 'reset')
    const other: Sex = sex === 'female' ? 'male' : 'female'
    store().setSex(other)
    build(store().body, store().outfit, 'switched')
    store().setSex(sex)
    build(store().body, store().outfit, 'switched back')
  })

  it('every product on its own, including ones cut for the other body', () => {
    for (const p of PRODUCTS) {
      const worn: Wear[] = [{ kind: p.kind, fabric: p.fabric, color: p.colors[0].hex, ease: 4 }]
      assertDressed(buildHuman(body, worn), sex, p.id)
    }
  })

  it('restoring saved looks with empty or broken slots', () => {
    const broken: unknown[] = [
      {}, { bra: null, briefs: null }, { bra: { productId: 'nope' } }, { briefs: { productId: 'essential-tee' } },
      { top: { productId: 'essential-tee', color: 'x', size: 'Q' } }, 'junk', null,
    ]
    for (const outfit of broken) {
      resetStore(sex)
      const look = cleanLook({ id: 'lk1', name: 'test', outfit, body }, body)!
      useStore.setState({ looks: [look] })
      store().restoreLook('lk1')
      build(store().body, store().outfit, `restored ${JSON.stringify(outfit)}`)
      build(body, cleanOutfit(outfit), `cleaned ${JSON.stringify(outfit)}`)
    }
  })

  it('rehydrating stored state with an empty outfit', async () => {
    localStorage.setItem('forma-store-v2', JSON.stringify({ state: { body, outfit: {}, looks: [{ id: 'a', outfit: {} }] }, version: 3 }))
    await useStore.persist.rehydrate()
    build(store().body, store().outfit, 'rehydrated')
    for (const l of store().looks) build(l.body, l.outfit, 'rehydrated look')
  })

  it('URL hashes never change what is worn', () => {
    resetStore(sex)
    const before = store().outfit
    for (const h of ['#/fitting-room?hide=under_bra', '#/fitting-room?bare', '#/product/soft-bandeau?xray', '#/?nude', '#/lookbook?hide=body']) {
      useStore.setState({ route: hashToRoute(h) })
      expect(store().outfit).toBe(before)
      build(store().body, store().outfit, h)
    }
  })

  it('every body slider extreme', () => {
    for (const k of ['weight', 'shoulders', 'chest', 'waist', 'hips'] as const) {
      for (const v of [-1, 1]) build({ ...body, [k]: v }, {}, `${k} ${v}`)
    }
  })
})

describe('dev pages', () => {
  // the lineup and human pages are dev-only (not in the production build), and even there can't strip the avatar
  it.each(['src/dev/lineup.ts', 'src/dev/human.ts'])('%s has no switch that hides garments or the body', path => {
    const src = readFileSync(new URL('../' + path, import.meta.url), 'utf8')
    expect(src).toMatch(/if \(!import\.meta\.env\.DEV\) throw/)
    for (const flag of ['hide', 'xray', 'bare', 'nude', 'nomn']) {
      expect(src, flag).not.toMatch(new RegExp(`q\\.(get|has)\\('${flag}'\\)`))
    }
    if (path.endsWith('lineup.ts')) expect(src).toMatch(/k !== 'ease' && k !== 'over'/)
  })
})
