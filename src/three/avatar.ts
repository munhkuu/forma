import type * as THREE from 'three'
import type { BodyParams, Outfit, Pose, Size } from '../types'
import { productById, type Product, type ProductColor } from '../data/products'
import { applyPose, buildHuman, humanMeasures, loadHumans } from './human'
import { fitInfo } from '../data/sizing'

export interface WornItem {
  product: Product
  color: ProductColor
  size: Size
}

/** Loads the avatar files once; buildAvatar can be called after it resolves. */
export const avatarReady = loadHumans

/** The avatar for a body, posed and dressed. Avatars share geometry with the loaded files: drop them, don't dispose. */
export function buildAvatar(params: BodyParams, pose: Pose, worn: WornItem[]): THREE.Group {
  const measures = humanMeasures(params)
  const h = buildHuman(params, worn.map(w => ({
    kind: w.product.kind,
    fabric: w.product.fabric,
    color: w.color.hex,
    accent: w.color.accent,
    ease: fitInfo(w.product, w.size, measures).diff,
  })))
  applyPose(h, pose)
  return h.group
}

/** The products of an outfit, with unknown ones dropped. Empty slots are simply absent: buildHuman puts the locked
 * base layer (src/data/baseLayer.ts) on in their place. */
export function resolveWorn(outfit: Outfit): WornItem[] {
  const out: WornItem[] = []
  for (const w of Object.values(outfit)) {
    if (!w) continue
    const product = productById(w.productId)
    if (!product) continue
    const color = product.colors.find(c => c.name === w.color) ?? product.colors[0]
    out.push({ product, color, size: w.size })
  }
  return out
}
