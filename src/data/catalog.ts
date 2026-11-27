import { PRODUCTS, type Category, type Product, type ProductColor } from './products'
import type { Fabric } from '../types'

// Filter facets derived from the product data itself (nothing here is new information about a product).

export type ColorFamily = 'Black' | 'White' | 'Grey' | 'Neutral' | 'Brown' | 'Red' | 'Pink' | 'Green' | 'Blue' | 'Purple' | 'Yellow'

function hsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

/** Colour family of a swatch, from its hex value. */
export function colorFamily(c: ProductColor): ColorFamily {
  const [h, s, l] = hsl(c.hex)
  if (l < 0.16) return 'Black'
  // Off-whites (chalk, bone, ivory) count as white; muted mid-tones like sage keep their hue.
  if (l > 0.85 && s < 0.5) return 'White'
  if (s < 0.08) return 'Grey'
  if (s < 0.4 && l > 0.6 && h < 60) return 'Neutral'
  if (h >= 345 || h < 15) return l > 0.6 && s < 0.6 ? 'Pink' : 'Red'
  if (h < 45) return l > 0.62 ? 'Neutral' : l < 0.45 || s < 0.55 ? 'Brown' : 'Red'
  if (h < 70) return s > 0.45 && l < 0.8 ? 'Yellow' : 'Neutral'
  if (h < 170) return 'Green'
  if (h < 250) return 'Blue'
  if (h < 300) return 'Purple'
  return 'Pink'
}

export const FAMILY_HEX: Record<ColorFamily, string> = {
  Black: '#17171b', White: '#f6f4ef', Grey: '#9a9a98', Neutral: '#d6c9af', Brown: '#7b4a2e',
  Red: '#a8323e', Pink: '#d7a0a6', Green: '#6f8a6a', Blue: '#3a5a92', Purple: '#9b88c4', Yellow: '#c8cf4a',
}

const MATERIAL: Record<Fabric, string> = {
  jersey: 'Cotton jersey', rib: 'Rib knit', fleece: 'Fleece', knit: 'Merino', leather: 'Leather',
  shoeLeather: 'Leather', denim: 'Denim', wool: 'Wool', satin: 'Satin', nylon: 'Nylon', lycra: 'Stretch knit',
}
export const materialOf = (p: Product) => MATERIAL[p.fabric]

export type Cut = 'Close' | 'Regular' | 'Relaxed'
/** How the product is cut, from its designed ease over the body (shoes have none). */
export function cutOf(p: Product): Cut | undefined {
  if (p.measure === 'none') return undefined
  return p.designEase <= 2 ? 'Close' : p.designEase <= 10 ? 'Regular' : 'Relaxed'
}

export type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'name'
export const SORTS: { id: SortKey; label: string }[] = [
  { id: 'featured', label: 'Featured' },
  { id: 'price-asc', label: 'Price, low to high' },
  { id: 'price-desc', label: 'Price, high to low' },
  { id: 'name', label: 'Name, A–Z' },
]

export interface Filters {
  category: 'All' | Category
  colors: ColorFamily[]
  materials: string[]
  cuts: Cut[]
  maxPrice: number | null
  sort: SortKey
}

export const EMPTY_FILTERS: Filters = { category: 'All', colors: [], materials: [], cuts: [], maxPrice: null, sort: 'featured' }

export const PRICE_MAX = Math.max(...PRODUCTS.map(p => p.price))
export const PRICE_STEPS = [50, 100, 150, 250].filter(n => n < PRICE_MAX)

const uniq = <T,>(xs: T[]) => [...new Set(xs)]
export const ALL_FAMILIES = uniq(PRODUCTS.flatMap(p => p.colors.map(colorFamily)))
  .sort((a, b) => Object.keys(FAMILY_HEX).indexOf(a) - Object.keys(FAMILY_HEX).indexOf(b))
export const ALL_MATERIALS = uniq(PRODUCTS.map(materialOf)).sort()
export const ALL_CUTS: Cut[] = ['Close', 'Regular', 'Relaxed']

/** Products matching the filters, in the chosen order. */
export function applyFilters(f: Filters, list: Product[] = PRODUCTS): Product[] {
  const out = list.filter(p =>
    (f.category === 'All' || p.category === f.category)
    && (!f.colors.length || p.colors.some(c => f.colors.includes(colorFamily(c))))
    && (!f.materials.length || f.materials.includes(materialOf(p)))
    && (!f.cuts.length || f.cuts.includes(cutOf(p) as Cut))
    && (f.maxPrice == null || p.price <= f.maxPrice))
  switch (f.sort) {
    case 'price-asc': return out.sort((a, b) => a.price - b.price)
    case 'price-desc': return out.sort((a, b) => b.price - a.price)
    case 'name': return out.sort((a, b) => a.name.localeCompare(b.name))
    default: return out
  }
}

/** The first colour of a product in one of the chosen families, so filtered cards show a matching swatch. */
export function matchingColor(p: Product, families: ColorFamily[]): string {
  return (families.length && p.colors.find(c => families.includes(colorFamily(c)))?.name) || p.colors[0].name
}
