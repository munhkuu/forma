export type Sex = 'female' | 'male'
export type Pose = 'apose' | 'relaxed' | 'walk' | 'hips'
export type Lighting = 'daylight' | 'softbox' | 'night'
export type HairStyle = 'none' | 'buzz' | 'short' | 'bob' | 'long' | 'bun'
export type Finish = 'skin' | 'matte' | 'gloss'

export interface BodyParams {
  sex: Sex
  /** cm */
  height: number
  /** -1 (slim) .. 1 (heavy) */
  weight: number
  shoulders: number
  chest: number
  waist: number
  hips: number
  skin: string
  finish: Finish
  hair: HairStyle
  hairColor: string
  /** A face (and race) variant of the base body: the GLB's "<look>+" key. Female only so far. */
  look?: Look
}

export type Look = 'classic' | 'asian'

export type Slot = 'top' | 'bottom' | 'dress' | 'outer' | 'shoes' | 'bra' | 'briefs'
export type Size = 'XS' | 'S' | 'M' | 'L' | 'XL'
export const SIZES: Size[] = ['XS', 'S', 'M', 'L', 'XL']

export type GarmentKind =
  | 'tee' | 'longsleeve' | 'hoodie' | 'sweater' | 'jacket'
  | 'jeans' | 'trousers' | 'shorts' | 'skirt'
  | 'slipdress' | 'knitdress'
  | 'leggings' | 'sportsbra' | 'swimsuit'
  | 'sneakers' | 'boots'
  | 'bra' | 'briefs'

export type Fabric =
  | 'jersey' | 'rib' | 'fleece' | 'knit' | 'leather'
  | 'denim' | 'wool' | 'satin' | 'nylon' | 'shoeLeather' | 'lycra'

export interface Worn {
  productId: string
  color: string
  size: Size
}

export type Outfit = Partial<Record<Slot, Worn>>
