import { useState } from 'react'
import { useStore } from '../store'
import { PRODUCTS, CATEGORIES, productById, type Product } from '../data/products'
import { recommendSize } from '../data/sizing'
import {
  ALL_CUTS, ALL_FAMILIES, ALL_MATERIALS, applyFilters, cutOf, EMPTY_FILTERS, FAMILY_HEX, materialOf, matchingColor,
  PRICE_STEPS, SORTS, type ColorFamily, type Cut, type Filters, type SortKey,
} from '../data/catalog'
import { useThumb } from '../three/thumbs'
import { StageView } from './StageView'
import { Swatch } from './Swatch'
import { money, useMeasures } from './hooks'

const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter(y => y !== x) : [...xs, x])

export function ShopPage({ category = 'All' }: { category?: string }) {
  const go = useStore(s => s.go)
  const outfit = useStore(s => s.outfit)
  const worn = Object.values(outfit).map(w => w && productById(w.productId)).filter((p): p is Product => !!p)
  const stored = useStore(s => s.filters)
  const setFilters = useStore(s => s.setFilters)
  const f: Filters = { ...stored, category: (CATEGORIES as string[]).includes(category) ? category as Filters['category'] : 'All' }
  const list = applyFilters(f)
  const [open, setOpen] = useState(false)

  const active: { label: string; clear: () => void }[] = [
    ...f.colors.map(c => ({ label: c, clear: () => setFilters({ colors: f.colors.filter(x => x !== c) }) })),
    ...f.materials.map(m => ({ label: m, clear: () => setFilters({ materials: f.materials.filter(x => x !== m) }) })),
    ...f.cuts.map(c => ({ label: `${c} cut`, clear: () => setFilters({ cuts: f.cuts.filter(x => x !== c) }) })),
    ...(f.maxPrice != null ? [{ label: `Under ${money(f.maxPrice)}`, clear: () => setFilters({ maxPrice: null }) }] : []),
  ]
  const clearAll = () => { setFilters({ ...EMPTY_FILTERS, sort: f.sort }); if (category !== 'All') go({ page: 'shop' }) }

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">FORMA / Autumn 01 · {PRODUCTS.length} pieces</p>
          <h1>Your style.<br />Your proportions.<br /><em>Your world.</em></h1>
          <p className="lede">Shape an avatar to your height and measurements, then try every piece in the collection on it in 3D. Clothes follow your body and change with the size you pick.</p>
          <div className="hero-actions">
            <button className="btn primary" onClick={() => document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' })}>Explore the collection</button>
            <button className="btn" onClick={() => go({ page: 'fitting' })}>Enter the fitting room</button>
          </div>
          <ol className="hero-steps">
            <li><b>01</b><span>Shape</span><small>Your height and measurements</small></li>
            <li><b>02</b><span>Try on</span><small>Every piece, in any size</small></li>
            <li><b>03</b><span>Keep</span><small>Save and compare looks</small></li>
          </ol>
        </div>
        <figure className="hero-stage">
          <StageView outfit={outfit} minimal lighting="softbox" />
          <span className="hero-label" aria-hidden>Studio 01</span>
          <span className="hero-label right" aria-hidden>360° view</span>
          <figcaption className="hero-caption">
            <span className="eyebrow">Look 01 · {worn.length} {worn.length === 1 ? 'piece' : 'pieces'}</span>
            <span className="hero-caption-items">{worn.map(p => p.name).join(' · ') || 'Nothing on yet'}</span>
            <button className="hero-tag" onClick={() => go({ page: 'fitting' })}>
              {worn.length ? <b className="price">{money(worn.reduce((t, p) => t + p.price, 0))}</b> : null} Style it in the studio →
            </button>
          </figcaption>
        </figure>
      </section>

      <section className="collection" id="collection" aria-labelledby="collection-title">
        <div className="collection-head">
          <h2 id="collection-title">The collection</h2>
          <div className="tabs" role="tablist" aria-label="Category">
            {CATEGORIES.map(c => (
              <button key={c} role="tab" aria-selected={f.category === c} onClick={() => go({ page: 'shop', category: c })}>{c}</button>
            ))}
          </div>
        </div>

        <div className="filter-bar">
          <button className="btn sm" aria-expanded={open} aria-controls="filters" onClick={() => setOpen(!open)}>
            Filters{active.length ? ` · ${active.length}` : ''}
          </button>
          <ul className="active-filters" aria-label="Active filters">
            {active.map(a => (
              <li key={a.label}><button className="chip removable" onClick={a.clear} aria-label={`Remove filter ${a.label}`}>{a.label} <span aria-hidden>×</span></button></li>
            ))}
            {(active.length > 0 || f.category !== 'All') && <li><button className="link" onClick={clearAll}>Clear all</button></li>}
          </ul>
          <span className="muted result-count" aria-live="polite">{list.length} {list.length === 1 ? 'piece' : 'pieces'}</span>
          <label className="sort">
            <span>Sort</span>
            <select value={f.sort} onChange={e => setFilters({ sort: e.target.value as SortKey })}>
              {SORTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        </div>

        {open && (
          <div className="filters" id="filters">
            <fieldset>
              <legend>Colour</legend>
              <div className="chips">
                {ALL_FAMILIES.map(c => (
                  <button key={c} className="chip" aria-pressed={f.colors.includes(c)} onClick={() => setFilters({ colors: toggle<ColorFamily>(f.colors, c) })}>
                    <i className="dot" style={{ background: FAMILY_HEX[c] }} aria-hidden />{c}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>Material</legend>
              <div className="chips">
                {ALL_MATERIALS.map(m => <button key={m} className="chip" aria-pressed={f.materials.includes(m)} onClick={() => setFilters({ materials: toggle(f.materials, m) })}>{m}</button>)}
              </div>
            </fieldset>
            <fieldset>
              <legend>Cut</legend>
              <div className="chips">
                {ALL_CUTS.map(c => <button key={c} className="chip" aria-pressed={f.cuts.includes(c)} onClick={() => setFilters({ cuts: toggle<Cut>(f.cuts, c) })}>{c}</button>)}
              </div>
            </fieldset>
            <fieldset>
              <legend>Price</legend>
              <div className="chips">
                <button className="chip" aria-pressed={f.maxPrice == null} onClick={() => setFilters({ maxPrice: null })}>Any</button>
                {PRICE_STEPS.map(n => <button key={n} className="chip" aria-pressed={f.maxPrice === n} onClick={() => setFilters({ maxPrice: n })}>Under {money(n)}</button>)}
              </div>
            </fieldset>
          </div>
        )}

        {list.length ? (
          <div className="grid">
            {list.map(p => <ProductCard key={p.id + f.colors.join()} p={p} initialColor={matchingColor(p, f.colors)} />)}
          </div>
        ) : (
          <div className="grid-empty">
            <p>Nothing matches these filters.</p>
            <button className="btn sm" onClick={clearAll}>Clear all filters</button>
          </div>
        )}
      </section>
    </>
  )
}

function ProductCard({ p, initialColor }: { p: Product; initialColor: string }) {
  const go = useStore(s => s.go)
  const tryOn = useStore(s => s.tryOn)
  const m = useMeasures()
  const [color, setColor] = useState(initialColor)
  const url = useThumb(p, color)
  const cut = cutOf(p)
  return (
    <article className="card">
      <div className="card-img">
        <button className="card-link" onClick={() => go({ page: 'product', id: p.id })} aria-label={`${p.name}, details`}>
          {url ? <img src={url} alt={`${p.name} in ${color}`} /> : url === '' ? <span className="img-missing">Image unavailable</span> : <span className="shimmer">Rendering in 3D…</span>}
        </button>
        {p.badge && <span className="badge">{p.badge}</span>}
        <button className="try" onClick={() => tryOn(p, color, recommendSize(p, m))} aria-label={`Try on ${p.name} in ${color}`}>Try on</button>
      </div>
      <div className="card-info">
        <button className="card-name" onClick={() => go({ page: 'product', id: p.id })}>{p.name}</button>
        <span className="price">{money(p.price)}</span>
      </div>
      <div className="card-meta">
        <div className="swatches" role="group" aria-label={`${p.name} colours`}>
          {p.colors.map(c => <Swatch key={c.name} c={c} size="xs" pressed={color === c.name} onClick={() => setColor(c.name)} onHover={() => setColor(c.name)} />)}
        </div>
        <span className="muted">{materialOf(p)}{cut ? ` · ${cut}` : ''}</span>
      </div>
    </article>
  )
}
