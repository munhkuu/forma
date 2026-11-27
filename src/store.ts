import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { BodyParams, Lighting, Outfit, Pose, Size, Slot, Worn } from './types'
import { productById, type Product } from './data/products'
import { EMPTY_FILTERS, type Filters } from './data/catalog'
import { cleanLook, cleanOutfit, MAX_LOOKS, newLookId, type SavedLook } from './data/looks'

export type Route =
  | { page: 'shop'; category?: string }
  | { page: 'product'; id: string }
  | { page: 'fitting' }
  | { page: 'looks' }
  | { page: 'checkout' }
  | { page: 'done'; order: string }

export interface CartItem {
  key: string
  productId: string
  color: string
  size: Size
  qty: number
}

export const DEFAULT_BODY: Record<'female' | 'male', BodyParams> = {
  female: { sex: 'female', height: 168, weight: 0, shoulders: 0, chest: 0, waist: 0, hips: 0, skin: '#e9b99a', finish: 'skin', hair: 'long', hairColor: '#15110f' },
  male: { sex: 'male', height: 180, weight: 0, shoulders: 0, chest: 0, waist: 0, hips: 0, skin: '#b07b5a', finish: 'skin', hair: 'short', hairColor: '#1a1410' },
}

const DEFAULT_OUTFIT: Outfit = {
  top: { productId: 'essential-tee', color: 'Chalk', size: 'S' },
  bottom: { productId: 'straight-jean', color: 'Indigo', size: 'S' },
  shoes: { productId: 'court-sneaker', color: 'White / Green', size: 'M' },
}

export interface Toast { id: number; text: string }

interface State {
  route: Route
  body: BodyParams
  outfit: Outfit
  pose: Pose
  lighting: Lighting
  turntable: boolean
  cart: CartItem[]
  cartOpen: boolean
  looks: SavedLook[]
  /** Up to two look ids picked for side-by-side comparison. */
  compare: string[]
  filters: Filters
  toast: Toast | null
  go: (r: Route) => void
  setBody: (p: Partial<BodyParams>) => void
  setSex: (s: 'female' | 'male') => void
  resetBody: () => void
  wear: (p: Product, color: string, size: Size) => void
  takeOff: (slot: Slot) => void
  setPose: (p: Pose) => void
  setLighting: (l: Lighting) => void
  setTurntable: (t: boolean) => void
  addToCart: (productId: string, color: string, size: Size) => void
  setQty: (key: string, qty: number) => void
  removeFromCart: (key: string) => void
  clearCart: () => void
  setCartOpen: (o: boolean) => void
  /** Puts a product on the avatar and opens the fitting room. */
  tryOn: (p: Product, color: string, size: Size) => void
  saveLook: (name: string, preview?: string) => SavedLook
  renameLook: (id: string, name: string) => void
  deleteLook: (id: string) => void
  restoreLook: (id: string) => void
  toggleCompare: (id: string) => void
  setFilters: (f: Partial<Filters>) => void
  notify: (text: string) => void
}

/** localStorage that survives quota errors (previews can fill it) instead of throwing inside set(). */
const safeStorage = createJSONStorage(() => ({
  getItem: k => { try { return localStorage.getItem(k) } catch { return null } },
  setItem: (k, v) => {
    try { localStorage.setItem(k, v) } catch (e) {
      console.warn('Could not save to localStorage', e)
      queueMicrotask(() => useStore.getState().notify('Storage is full: delete a saved look so new changes persist.'))
    }
  },
  removeItem: k => { try { localStorage.removeItem(k) } catch { /* ignore */ } },
}))

let toastSeq = 0

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      route: hashToRoute(location.hash),
      body: DEFAULT_BODY.female,
      outfit: DEFAULT_OUTFIT,
      pose: 'relaxed',
      lighting: 'softbox',
      turntable: false,
      cart: [],
      cartOpen: false,
      looks: [],
      compare: [],
      filters: EMPTY_FILTERS,
      toast: null,
      go: route => {
        const stay = route.page === 'shop' && get().route.page === 'shop'
        set({ route, cartOpen: false })
        if (!stay) window.scrollTo({ top: 0 })
      },
      setBody: p => set({ body: { ...get().body, ...p } }),
      setSex: s => {
        const keep = get().body
        // what is cut for the other body (the bra) comes off
        const outfit = Object.fromEntries(Object.entries(get().outfit).filter(([, w]) => {
          const only = productById(w.productId)?.only
          return !only || only === s
        })) as Outfit
        set({ body: { ...DEFAULT_BODY[s], skin: keep.skin, finish: keep.finish }, outfit })
      },
      resetBody: () => set({ body: DEFAULT_BODY[get().body.sex] }),
      wear: (p, color, size) => {
        if (p.only && p.only !== get().body.sex) return get().notify(cutFor(p))
        set({ outfit: withItem(get().outfit, p, color, size) })
      },
      takeOff: slot => {
        const outfit = { ...get().outfit }
        delete outfit[slot]
        set({ outfit })
      },
      setPose: pose => set({ pose }),
      setLighting: lighting => set({ lighting }),
      setTurntable: turntable => set({ turntable }),
      addToCart: (productId, color, size) => {
        const key = `${productId}|${color}|${size}`
        const cart = [...get().cart]
        const hit = cart.find(c => c.key === key)
        if (hit) hit.qty += 1
        else cart.push({ key, productId, color, size, qty: 1 })
        set({ cart, cartOpen: true })
      },
      setQty: (key, qty) => set({ cart: get().cart.map(c => (c.key === key ? { ...c, qty: Math.max(1, qty) } : c)) }),
      removeFromCart: key => set({ cart: get().cart.filter(c => c.key !== key) }),
      clearCart: () => set({ cart: [] }),
      setCartOpen: cartOpen => set({ cartOpen }),
      tryOn: (p, color, size) => {
        if (p.only && p.only !== get().body.sex) return get().notify(cutFor(p) + ' Switch to it in the fitting room to try it on.')
        const before = get().outfit
        get().wear(p, color, size)
        get().go({ page: 'fitting' })
        const replaced = p.slot === 'dress' && (before.top || before.bottom) ? ' (replaces top and bottom)'
          : (p.slot === 'top' || p.slot === 'bottom') && before.dress ? ' (replaces the dress)' : ''
        get().notify(`${p.name} in ${color} is on your avatar${replaced}`)
      },
      saveLook: (name, preview) => {
        const s = get()
        const look: SavedLook = {
          id: newLookId(), name: name.trim().slice(0, 60) || 'Untitled look', createdAt: Date.now(),
          outfit: s.outfit, body: s.body, pose: s.pose, lighting: s.lighting, preview,
        }
        set({ looks: [look, ...s.looks].slice(0, MAX_LOOKS) })
        s.notify(`Saved "${look.name}" to your lookbook`)
        return look
      },
      renameLook: (id, name) => set({ looks: get().looks.map(l => (l.id === id ? { ...l, name: name.trim().slice(0, 60) || l.name } : l)) }),
      deleteLook: id => set({ looks: get().looks.filter(l => l.id !== id), compare: get().compare.filter(c => c !== id) }),
      restoreLook: id => {
        const l = get().looks.find(x => x.id === id)
        if (!l) return
        set({ outfit: cleanOutfit(l.outfit), body: l.body, pose: l.pose, lighting: l.lighting })
        get().go({ page: 'fitting' })
        get().notify(`Restored "${l.name}"`)
      },
      toggleCompare: id => {
        const c = get().compare
        set({ compare: c.includes(id) ? c.filter(x => x !== id) : [...c, id].slice(-2) })
      },
      setFilters: f => set({ filters: { ...get().filters, ...f } }),
      notify: text => set({ toast: { id: ++toastSeq, text } }),
    }),
    {
      name: 'forma-store-v2',
      version: 3,
      storage: safeStorage,
      partialize: s => ({ body: s.body, outfit: s.outfit, pose: s.pose, lighting: s.lighting, cart: s.cart, looks: s.looks, compare: s.compare }),
      // v2 used studio / daylight / evening lighting and had no looks.
      migrate: persisted => {
        const p = (persisted ?? {}) as Record<string, unknown>
        const map: Record<string, Lighting> = { studio: 'softbox', evening: 'night', daylight: 'daylight', softbox: 'softbox', night: 'night' }
        return { ...p, lighting: map[p.lighting as string] ?? 'softbox' } as unknown as State
      },
      // Whatever came from storage, keep only items and looks that still exist in the catalogue.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>
        const body = p.body && typeof p.body.height === 'number' ? { ...DEFAULT_BODY.female, ...p.body } : current.body
        const looks = Array.isArray(p.looks) ? p.looks.map(l => cleanLook(l, body)).filter((l): l is SavedLook => !!l) : []
        const cart = Array.isArray(p.cart) ? p.cart.filter(c => productById(c.productId)) : []
        return {
          ...current, ...p, body, looks, cart,
          outfit: p.outfit ? cleanOutfit(p.outfit) : current.outfit,
          compare: Array.isArray(p.compare) ? p.compare.filter(id => looks.some(l => l.id === id)) : [],
        }
      },
    },
  ),
)

/** An outfit with a product put on, keeping dresses and separates exclusive. */
const cutFor = (p: Product) => `${p.name} is cut for the ${p.only} base body.`

export function withItem(outfit: Outfit, p: Product, color: string, size: Size): Outfit {
  const o = { ...outfit }
  const w: Worn = { productId: p.id, color, size }
  if (p.slot === 'dress') { delete o.top; delete o.bottom }
  if (p.slot === 'top' || p.slot === 'bottom') delete o.dress
  o[p.slot] = w
  return o
}

export const cartTotal = (cart: CartItem[]) =>
  cart.reduce((sum, c) => sum + (productById(c.productId)?.price ?? 0) * c.qty, 0)

// ------------------------------------------------------------------ hash routing

export function routeToHash(r: Route): string {
  switch (r.page) {
    case 'shop': return r.category && r.category !== 'All' ? `#/shop/${encodeURIComponent(r.category)}` : '#/'
    case 'product': return `#/product/${r.id}`
    case 'fitting': return '#/fitting-room'
    case 'looks': return '#/lookbook'
    case 'checkout': return '#/checkout'
    case 'done': return `#/thanks/${r.order}`
  }
}

export function hashToRoute(h: string): Route {
  const parts = h.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'product' && parts[1] && productById(parts[1])) return { page: 'product', id: parts[1] }
  if (parts[0] === 'fitting-room') return { page: 'fitting' }
  if (parts[0] === 'lookbook') return { page: 'looks' }
  if (parts[0] === 'checkout') return { page: 'checkout' }
  if (parts[0] === 'thanks' && parts[1]) return { page: 'done', order: parts[1] }
  if (parts[0] === 'shop' && parts[1]) return { page: 'shop', category: decodeURIComponent(parts[1]) }
  return { page: 'shop' }
}
