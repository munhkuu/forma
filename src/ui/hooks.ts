import { useMemo } from 'react'
import { useStore } from '../store'
import { humanMeasures } from '../three/human'
import type { ProductColor } from '../data/products'

/** Tape measurements (cm) of the current avatar. */
export function useMeasures() {
  const body = useStore(s => s.body)
  return useMemo(() => humanMeasures(body), [body])
}

export const money = (n: number) => `$${n.toLocaleString('en-US')}`

/** CSS background for a colour swatch (two-tone items get a diagonal split). */
export const swatchBg = (c: ProductColor) =>
  c.accent && c.accent !== c.hex ? `linear-gradient(135deg, ${c.hex} 55%, ${c.accent} 55%)` : c.hex
