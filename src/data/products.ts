import type { Fabric, GarmentKind, Sex, Slot } from '../types'

export type Category = 'Tops' | 'Bottoms' | 'Dresses' | 'Outerwear' | 'Shoes' | 'Underwear'

export interface ProductColor {
  name: string
  hex: string
  /** Second colour on two-tone items (sneaker panels). */
  accent?: string
}

export interface Product {
  id: string
  name: string
  price: number
  category: Category
  slot: Slot
  kind: GarmentKind
  fabric: Fabric
  colors: ProductColor[]
  /** Built-in ease, in cm of circumference over the size's body measurement. */
  designEase: number
  measure: 'chest' | 'hips' | 'none'
  fabricLabel: string
  blurb: string
  details: string[]
  /** Which base body the product photo is shot on. */
  shotOn: 'female' | 'male'
  /** Cut for one base body only (the bra): it can't be worn on the other. */
  only?: Sex
  badge?: string
}

export const PRODUCTS: Product[] = [
  {
    id: 'essential-tee', name: 'Essential Tee', price: 32, category: 'Tops', slot: 'top', kind: 'tee', fabric: 'jersey',
    colors: [{ name: 'Chalk', hex: '#ece8df' }, { name: 'Ink', hex: '#1e2026' }, { name: 'Sage', hex: '#97a58f' }, { name: 'Cobalt', hex: '#2e4bd0' }],
    designEase: 10, measure: 'chest', fabricLabel: '100% organic cotton jersey, 180 gsm', shotOn: 'male',
    blurb: 'The one you reach for first. Mid-weight jersey, a clean crew neck and a body that skims instead of clinging.',
    details: ['Regular fit, hits at the hip', 'Rib-knit crew neck', 'Garment dyed for a soft, lived-in hand'],
  },
  {
    id: 'rib-longsleeve', name: 'Rib Long Sleeve', price: 48, category: 'Tops', slot: 'top', kind: 'longsleeve', fabric: 'rib',
    colors: [{ name: 'Bone', hex: '#e6dfd2' }, { name: 'Black', hex: '#171718' }, { name: 'Merlot', hex: '#6a2433' }],
    designEase: 0, measure: 'chest', fabricLabel: '94% cotton, 6% elastane 2x2 rib', shotOn: 'female',
    blurb: 'A second-skin rib with real stretch. Layer it under everything or wear it on its own.',
    details: ['Fitted, body-hugging', 'Long sleeves that stack at the wrist', 'Holds its shape wash after wash'],
  },
  {
    id: 'cloud-hoodie', name: 'Cloud Hoodie', price: 89, category: 'Tops', slot: 'top', kind: 'hoodie', fabric: 'fleece',
    colors: [{ name: 'Heather Grey', hex: '#a7a7a3' }, { name: 'Forest', hex: '#2f4a3b' }, { name: 'Sky', hex: '#a9c3de' }, { name: 'Black', hex: '#1c1c1e' }],
    designEase: 26, measure: 'chest', fabricLabel: 'Brushed-back cotton fleece, 420 gsm', shotOn: 'male', badge: 'Bestseller',
    blurb: 'Heavyweight, brushed inside and cut roomy. The hood lies flat when it is down, the pocket fits a phone and both hands.',
    details: ['Relaxed, slightly dropped shoulder', 'Ribbed cuffs and hem that pull in', 'Kangaroo pocket, flat drawcords'],
  },
  {
    id: 'merino-crew', name: 'Merino Crew', price: 120, category: 'Tops', slot: 'top', kind: 'sweater', fabric: 'knit',
    colors: [{ name: 'Oat', hex: '#d6c9af' }, { name: 'Navy', hex: '#1f2a44' }, { name: 'Rust', hex: '#a24f2b' }],
    designEase: 14, measure: 'chest', fabricLabel: '100% extra-fine merino, 7 gauge', shotOn: 'female',
    blurb: 'A chunky hand-feel knit in fine merino, so it is warm without the itch.',
    details: ['Easy fit through the body', 'Deep rib at neck, cuffs and hem', 'Fully fashioned shoulders'],
  },
  {
    id: 'moto-jacket', name: 'Moto Leather Jacket', price: 340, category: 'Outerwear', slot: 'outer', kind: 'jacket', fabric: 'leather',
    colors: [{ name: 'Black', hex: '#151515' }, { name: 'Cognac', hex: '#7b4426' }],
    designEase: 10, measure: 'chest', fabricLabel: 'Vegetable-tanned lambskin', shotOn: 'female', badge: 'New',
    blurb: 'The classic biker shape: asymmetric zip, wide lapels, a buckled hem. Softens and moulds to you over time.',
    details: ['Cut to layer over a tee or knit', 'Asymmetric front zip', 'Buckled belt at the hem'],
  },
  {
    id: 'straight-jean', name: 'Straight Jean', price: 98, category: 'Bottoms', slot: 'bottom', kind: 'jeans', fabric: 'denim',
    colors: [{ name: 'Indigo', hex: '#23345c' }, { name: 'Mid Wash', hex: '#5875a4' }, { name: 'Washed Black', hex: '#2a2c31' }],
    designEase: 4, measure: 'hips', fabricLabel: '13.5 oz rigid selvedge denim', shotOn: 'male', badge: 'Bestseller',
    blurb: 'Mid rise, straight from the knee down, finished long enough to stack a little at the ankle.',
    details: ['Mid rise, sits at the hip', 'Straight leg, 17 cm hem', 'Fades at the thigh and knee as you wear it'],
  },
  {
    id: 'wide-trouser', name: 'Wide Wool Trouser', price: 145, category: 'Bottoms', slot: 'bottom', kind: 'trousers', fabric: 'wool',
    colors: [{ name: 'Charcoal', hex: '#3a3b3f' }, { name: 'Camel', hex: '#b08a5b' }, { name: 'Ivory', hex: '#e8e2d5' }],
    designEase: 14, measure: 'hips', fabricLabel: 'Italian wool twill', shotOn: 'female',
    blurb: 'High waisted with a sharp pressed crease and a leg that falls wide all the way to the floor.',
    details: ['High rise', 'Wide, full-length leg', 'Pressed front crease'],
  },
  {
    id: 'run-short', name: 'Run Short', price: 45, category: 'Bottoms', slot: 'bottom', kind: 'shorts', fabric: 'nylon',
    colors: [{ name: 'Black', hex: '#18191b' }, { name: 'Coral', hex: '#e46d58' }, { name: 'Volt', hex: '#c5df4d' }],
    designEase: 12, measure: 'hips', fabricLabel: 'Recycled ripstop nylon', shotOn: 'male',
    blurb: 'Light, quick-drying and cut short enough to move. Elastic waist with an inner drawcord.',
    details: ['Elastic waist', 'Mid-thigh length', 'Quick-dry ripstop'],
  },
  {
    id: 'pleated-skirt', name: 'Pleated Midi Skirt', price: 110, category: 'Bottoms', slot: 'bottom', kind: 'skirt', fabric: 'satin',
    colors: [{ name: 'Sage', hex: '#a2b09a' }, { name: 'Black', hex: '#151515' }, { name: 'Lilac', hex: '#b7a5d3' }],
    designEase: 4, measure: 'hips', fabricLabel: 'Liquid satin, permanent knife pleats', shotOn: 'female',
    blurb: 'Knife pleats that swing open as you walk. A flat waistband keeps it neat at the top.',
    details: ['Sits at the natural waist', 'Midi length', 'Pleats open with movement'],
  },
  {
    id: 'satin-slip', name: 'Satin Slip Dress', price: 160, category: 'Dresses', slot: 'dress', kind: 'slipdress', fabric: 'satin',
    colors: [{ name: 'Champagne', hex: '#d8c19d' }, { name: 'Emerald', hex: '#1f5c4a' }, { name: 'Midnight', hex: '#1b2238' }, { name: 'Rose', hex: '#c88b92' }],
    designEase: 6, measure: 'chest', fabricLabel: 'Bias-cut sandwashed satin', shotOn: 'female', badge: 'New',
    blurb: 'Cut on the bias so it drapes and moves with you. Thin straps, a soft V and a midi hem.',
    details: ['Bias cut', 'Adjustable fine straps', 'Midi length'],
  },
  {
    id: 'rib-midi-dress', name: 'Rib Knit Midi Dress', price: 135, category: 'Dresses', slot: 'dress', kind: 'knitdress', fabric: 'rib',
    colors: [{ name: 'Mocha', hex: '#6d5443' }, { name: 'Black', hex: '#161616' }, { name: 'Ivory', hex: '#ebe5d9' }],
    designEase: 0, measure: 'chest', fabricLabel: 'Stretch viscose rib', shotOn: 'female',
    blurb: 'A long-sleeved rib knit that follows the body and eases out into a column skirt.',
    details: ['Close fit with stretch', 'Crew neck, long sleeves', 'Midi length'],
  },
  {
    id: 'court-sneaker', name: 'Court Sneaker', price: 130, category: 'Shoes', slot: 'shoes', kind: 'sneakers', fabric: 'shoeLeather',
    colors: [{ name: 'White / Green', hex: '#f2f1ed', accent: '#2f6a4e' }, { name: 'White / Navy', hex: '#f2f1ed', accent: '#1f2a46' }, { name: 'Triple Black', hex: '#1c1c1c', accent: '#1c1c1c' }],
    designEase: 0, measure: 'none', fabricLabel: 'Full-grain leather upper, rubber cupsole', shotOn: 'male',
    blurb: 'A clean court shoe with a stitched cupsole and a padded collar. Goes with everything here.',
    details: ['Leather upper', 'Natural rubber cupsole', 'Padded collar'],
  },
  {
    id: 'chelsea-boot', name: 'Chelsea Boot', price: 210, category: 'Shoes', slot: 'shoes', kind: 'boots', fabric: 'shoeLeather',
    colors: [{ name: 'Black', hex: '#171615' }, { name: 'Dark Brown', hex: '#5a3925' }],
    designEase: 0, measure: 'none', fabricLabel: 'Polished calf leather, elastic gore', shotOn: 'female',
    blurb: 'Pull-on boots with elastic side panels and a stacked heel. Polishes up beautifully.',
    details: ['Elastic gussets', 'Leather sole with rubber heel', '3 cm heel'],
  },
  {
    id: 'studio-legging', name: 'Studio Legging', price: 68, category: 'Bottoms', slot: 'bottom', kind: 'leggings', fabric: 'lycra',
    colors: [{ name: 'Black', hex: '#1b1b1e' }, { name: 'Graphite', hex: '#44464c' }, { name: 'Plum', hex: '#4a2b3f' }, { name: 'Navy', hex: '#222c44' }],
    designEase: 0, measure: 'hips', fabricLabel: 'Brushed nylon-elastane interlock', shotOn: 'female', badge: 'New',
    blurb: 'A high-rise legging with a second-skin fit and a waistband that stays put.',
    details: ['High rise', 'Full length', 'Four-way stretch'],
  },
  {
    id: 'studio-bra', name: 'Studio Sports Bra', price: 42, category: 'Tops', slot: 'top', kind: 'sportsbra', fabric: 'lycra',
    colors: [{ name: 'Black', hex: '#1b1b1e' }, { name: 'Coral', hex: '#e9695c' }, { name: 'Sky', hex: '#a9bfe6' }, { name: 'White', hex: '#efede8' }],
    designEase: 0, measure: 'chest', fabricLabel: 'Brushed nylon-elastane interlock', shotOn: 'female', only: 'female', badge: 'New',
    blurb: 'A scoop-neck sports bra that works as a crop top: medium support, soft straps, no hardware.',
    details: ['Scoop neck', 'Medium support', 'Pull-on'],
  },
  {
    id: 'tank-swimsuit', name: 'Tank Swimsuit', price: 78, category: 'Dresses', slot: 'dress', kind: 'swimsuit', fabric: 'lycra',
    colors: [{ name: 'Navy', hex: '#1f2a4d' }, { name: 'Black', hex: '#18191b' }, { name: 'Coral', hex: '#e9695c' }, { name: 'Sky', hex: '#a9bfe6' }],
    designEase: 0, measure: 'chest', fabricLabel: 'Recycled nylon-elastane, fully lined', shotOn: 'female', only: 'female', badge: 'New',
    blurb: 'A classic one-piece with a scoop neck and fine straps. Cut to swim in, not just to lie in.',
    details: ['Scoop neck', 'Fine straps', 'High-cut leg', 'Chlorine resistant'],
  },
  {
    id: 'soft-bandeau', name: 'Soft Bandeau', price: 38, category: 'Underwear', slot: 'bra', kind: 'bra', fabric: 'rib',
    colors: [{ name: 'Natural', hex: '#cdc5ba' }, { name: 'Black', hex: '#1d1c1e' }, { name: 'Blush', hex: '#d6a79c' }, { name: 'White', hex: '#efede8' }, { name: 'Sky', hex: '#a9bfe6' }, { name: 'Coral', hex: '#e9695c' }],
    designEase: 0, measure: 'chest', fabricLabel: 'Organic cotton rib with elastane', shotOn: 'female', only: 'female',
    blurb: 'A soft, unpadded bandeau in stretch rib. No wires, no hooks: it just pulls on.',
    details: ['Unpadded', 'Wire-free', 'Pull-on'],
  },
  {
    id: 'everyday-brief', name: 'Everyday Brief', price: 24, category: 'Underwear', slot: 'briefs', kind: 'briefs', fabric: 'jersey',
    colors: [{ name: 'Natural', hex: '#cdc5ba' }, { name: 'Black', hex: '#1d1c1e' }, { name: 'White', hex: '#efede8' }, { name: 'Navy', hex: '#26304a' }, { name: 'Sky', hex: '#a9bfe6' }, { name: 'Coral', hex: '#e9695c' }],
    designEase: 0, measure: 'hips', fabricLabel: 'Organic cotton jersey with elastane', shotOn: 'female',
    blurb: 'A low-rise brief in soft cotton jersey with a flat, covered waistband. Cut for both base bodies.',
    details: ['Low rise', 'Covered elastic waistband', 'Cotton gusset'],
  },
]

export const productById = (id: string) => PRODUCTS.find(p => p.id === id)
export const CATEGORIES: ('All' | Category)[] = ['All', 'Tops', 'Bottoms', 'Dresses', 'Outerwear', 'Shoes', 'Underwear']
