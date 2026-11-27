// Just enough browser for the store and the fabric textures to load in Node.
const mem = new Map<string, string>()
Object.assign(globalThis, {
  location: { hash: '', search: '' },
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, String(v)) },
    removeItem: (k: string) => { mem.delete(k) },
    clear: () => mem.clear(),
  },
  history: { pushState() {} },
  addEventListener() {},
  removeEventListener() {},
})
Object.assign(globalThis, { window: globalThis })
;(globalThis as unknown as { window: { scrollTo: () => void } }).window.scrollTo = () => {}

// fabrics.ts paints its textures on a 2D canvas
const canvas = () => ({
  width: 0, height: 0,
  getContext: () => ({
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  }),
})
Object.assign(globalThis, { document: { createElement: canvas, createElementNS: canvas } })

// the skin and hair textures aren't loaded in Node (no image decoder): three warns about each material without one
const warn = console.warn
console.warn = (...a: unknown[]) => { if (!String(a[0]).includes("parameter 'map' has value of undefined")) warn(...a) }
