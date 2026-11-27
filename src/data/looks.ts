import type { BodyParams, Lighting, Outfit, Pose, Slot, Worn } from '../types'
import { SIZES } from '../types'
import { productById } from './products'

export interface SavedLook {
  id: string
  name: string
  createdAt: number
  outfit: Outfit
  body: BodyParams
  pose: Pose
  lighting: Lighting
  /** Small JPEG data URL of the studio at save time; absent if capture failed. */
  preview?: string
}

export const SLOT_ORDER: Slot[] = ['outer', 'top', 'dress', 'bottom', 'shoes', 'bra', 'briefs']
export const SLOT_LABEL: Record<Slot, string> = { outer: 'Outerwear', top: 'Top', dress: 'Dress', bottom: 'Bottom', shoes: 'Shoes', bra: 'Bra', briefs: 'Briefs' }

/** Max looks kept: previews are ~40 KB each and localStorage holds ~5 MB. */
export const MAX_LOOKS = 24

export const newLookId = () => 'lk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

/** Worn items in slot order, with products that no longer exist dropped. */
export function lookItems(outfit: Outfit) {
  return SLOT_ORDER.flatMap(slot => {
    const w = outfit[slot]
    const p = w && productById(w.productId)
    if (!w || !p) return []
    const color = p.colors.find(c => c.name === w.color) ?? p.colors[0]
    return [{ slot, w, p, color }]
  })
}

export const outfitTotal = (outfit: Outfit) => lookItems(outfit).reduce((n, i) => n + i.p.price, 0)

/** Keeps only worn items that still match the catalogue (product, colour, size, slot). */
export function cleanOutfit(o: unknown): Outfit {
  const out: Outfit = {}
  if (!o || typeof o !== 'object') return out
  for (const slot of SLOT_ORDER) {
    const w = (o as Record<string, Partial<Worn> | undefined>)[slot]
    const p = w && typeof w.productId === 'string' ? productById(w.productId) : undefined
    if (!w || !p || p.slot !== slot) continue
    const color = p.colors.some(c => c.name === w.color) ? w.color! : p.colors[0].name
    const size = SIZES.includes(w.size as never) ? w.size! : 'M'
    out[slot] = { productId: p.id, color, size }
  }
  if (out.dress) { delete out.top; delete out.bottom }
  return out
}

/** Validates a look read back from storage; returns null when it can't be used at all. */
export function cleanLook(x: unknown, fallbackBody: BodyParams): SavedLook | null {
  if (!x || typeof x !== 'object') return null
  const l = x as Partial<SavedLook>
  if (typeof l.id !== 'string') return null
  const body = l.body && typeof l.body === 'object' && typeof l.body.height === 'number' ? { ...fallbackBody, ...l.body } : fallbackBody
  return {
    id: l.id,
    name: typeof l.name === 'string' && l.name.trim() ? l.name.slice(0, 60) : 'Untitled look',
    createdAt: typeof l.createdAt === 'number' ? l.createdAt : Date.now(),
    outfit: cleanOutfit(l.outfit),
    body,
    pose: (['apose', 'relaxed', 'walk', 'hips'] as Pose[]).includes(l.pose as Pose) ? l.pose! : 'relaxed',
    lighting: (['daylight', 'softbox', 'night'] as Lighting[]).includes(l.lighting as Lighting) ? l.lighting! : 'softbox',
    preview: typeof l.preview === 'string' && l.preview.startsWith('data:image/') ? l.preview : undefined,
  }
}
