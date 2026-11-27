import type { Fabric, GarmentKind, Sex } from '../types'

// The locked base layer. Every avatar always wears underwear: the woman a bra and briefs, the man briefs. Nothing
// in the app can take it off: removing a garment, clearing a slot, resetting, a saved look with empty slots, a URL
// or a dev page all end up here, because `withBaseLayer` runs inside `buildHuman`, the one place an avatar is
// dressed. A worn product may stand in for a base piece only if it covers at least the same area.

export type BasePiece = 'bra' | 'briefs'

/** The base pieces each body always wears. */
export const BASE_LAYER: Record<Sex, BasePiece[]> = { female: ['bra', 'briefs'], male: ['briefs'] }

/** Garments that cover at least the base piece's area, so they replace it. Nothing else does. */
export const REPLACES: Partial<Record<GarmentKind, BasePiece[]>> = {
  bra: ['bra'],
  sportsbra: ['bra'],
  swimsuit: ['bra', 'briefs'],
  briefs: ['briefs'],
}

/**
 * What the base layer is made of: plain black, the same rib and jersey as the shop's underwear. The bra is the
 * bandeau's mesh; the briefs are their own mid-rise mesh (`under_base`, blender/garments.py), cut higher than the
 * low-rise Everyday Brief so the seat is covered from behind on both bodies.
 */
export const BASE_WEAR: Record<BasePiece, { kind: BasePiece; mesh: string; fabric: Fabric; color: string; ease: number }> = {
  bra: { kind: 'bra', mesh: 'under_bra', fabric: 'rib', color: '#1d1c1f', ease: 0 },
  briefs: { kind: 'briefs', mesh: 'under_base', fabric: 'jersey', color: '#1d1c1f', ease: 0 },
}

/** The base pieces that nothing worn replaces. */
export function missingBase(kinds: Iterable<GarmentKind>, sex: Sex): BasePiece[] {
  const covered = new Set<BasePiece>()
  for (const k of kinds) for (const b of REPLACES[k] ?? []) covered.add(b)
  return BASE_LAYER[sex].filter(b => !covered.has(b))
}

/** `worn` plus the base pieces it doesn't replace. The only way worn items reach the avatar. */
export function withBaseLayer<T extends { kind: GarmentKind }>(worn: readonly T[], sex: Sex, base: (b: BasePiece) => T): T[] {
  // the bra is cut for the female body only; a male body never gets one, even if asked
  const ok = worn.filter(w => sex === 'female' || w.kind !== 'bra')
  return [...ok, ...missingBase(ok.map(w => w.kind), sex).map(base)]
}
