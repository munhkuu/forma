import type { Size } from '../types'
import { SIZES } from '../types'
import type { Product } from './products'

/** Body measurement (cm) each size is graded for. */
const CHART: Record<'chest' | 'hips', Record<Size, number>> = {
  chest: { XS: 82, S: 88, M: 96, L: 104, XL: 112 },
  hips: { XS: 86, S: 92, M: 100, L: 108, XL: 116 },
}

export const SHOE_SIZES: Record<Size, string> = { XS: 'EU 37', S: 'EU 39', M: 'EU 41', L: 'EU 43', XL: 'EU 45' }

export type FitTone = 'tight' | 'fitted' | 'regular' | 'relaxed' | 'oversized' | 'none'

export interface Fit {
  /** Garment circumference minus body circumference, cm. */
  diff: number
  label: string
  tone: FitTone
}

interface Measures { chest: number; hips: number }

export function fitInfo(p: Product, size: Size, body: Measures): Fit {
  if (p.measure === 'none') return { diff: 0, label: 'True to size', tone: 'none' }
  const garment = CHART[p.measure][size] + p.designEase
  const diff = garment - body[p.measure]
  let tone: FitTone, label: string
  if (diff < -2) { tone = 'tight'; label = 'Too tight' }
  else if (diff < 3) { tone = 'fitted'; label = 'Fitted' }
  else if (diff < 10) { tone = 'regular'; label = 'Regular fit' }
  else if (diff < 20) { tone = 'relaxed'; label = 'Relaxed' }
  else { tone = 'oversized'; label = 'Oversized' }
  return { diff, label, tone }
}

/** The size graded closest to the body (rounding up rather than ending up too tight). */
export function recommendSize(p: Product, body: Measures): Size {
  if (p.measure === 'none') return 'M'
  const target = body[p.measure]
  let best: Size = 'M', bestScore = Infinity
  for (const s of SIZES) {
    const d = CHART[p.measure][s] - target
    const score = d < -3 ? 100 - d : Math.abs(d)
    if (score < bestScore) { bestScore = score; best = s }
  }
  return best
}
