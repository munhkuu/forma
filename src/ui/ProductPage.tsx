import { useMemo, useState } from 'react'
import { useStore, withItem } from '../store'
import { productById, PRODUCTS } from '../data/products'
import { fitInfo, recommendSize, SHOE_SIZES } from '../data/sizing'
import { SIZES, type Outfit, type Size, type Slot } from '../types'
import { cutOf, materialOf } from '../data/catalog'
import type { Focus } from '../three/Stage'
import { StageView } from './StageView'
import { BodyPanel } from './BodyPanel'
import { useMeasures, money } from './hooks'
import { Swatch } from './Swatch'

const SLOT_FOCUS: Record<string, Focus> = { top: 'top', outer: 'top', bottom: 'bottom', dress: 'full', shoes: 'feet', bra: 'top', briefs: 'bottom' }
/** What would hide an underwear piece in the preview. */
const UNCOVER: Partial<Record<Slot, Slot[]>> = { bra: ['outer', 'top', 'dress'], briefs: ['bottom', 'dress'] }

export function ProductPage({ id }: { id: string }) {
  const p = productById(id)!
  const { outfit, go, wear, addToCart, tryOn } = useStore()
  const m = useMeasures()
  const worn = outfit[p.slot]?.productId === p.id ? outfit[p.slot] : undefined
  const [color, setColor] = useState(worn?.color ?? p.colors[0].name)
  const [size, setSize] = useState<Size>(worn?.size ?? recommendSize(p, m))
  const [focus, setFocus] = useState<Focus>(SLOT_FOCUS[p.slot])
  const [tab, setTab] = useState<'product' | 'body'>('product')
  const [saved, setSaved] = useState(false)

  const rec = recommendSize(p, m)
  const fit = fitInfo(p, size, m)

  // Preview: your saved outfit with this product swapped in (not saved until you choose to). Underwear is shown
  // with what would cover it taken off, or the preview would show the tee over it.
  const preview = useMemo<Outfit>(() => {
    const o = withItem(outfit, p, color, size)
    for (const s of UNCOVER[p.slot] ?? []) delete o[s]
    return o
  }, [outfit, p, color, size])
  const cut = cutOf(p)

  const others = PRODUCTS.filter(x => x.id !== p.id && x.slot !== p.slot).slice(0, 4)

  return (
    <div className="pdp">
      <div className="pdp-stage">
        <StageView
          outfit={preview}
          focus={focus}
          onFocus={setFocus}
          footer={p.measure !== 'none' && (
            <div className={`fit-pill tone-${fit.tone}`}>
              <span className="dot" aria-hidden />Size {size} · {fit.label}
              <span className="muted"> · {fit.diff >= 0 ? '+' : ''}{Math.round(fit.diff)} cm vs your {p.measure}</span>
            </div>
          )}
        />
      </div>

      <aside className="pdp-info">
        <nav className="crumbs">
          <button className="link" onClick={() => go({ page: 'shop' })}>Shop</button> /
          <button className="link" onClick={() => go({ page: 'shop', category: p.category })}>{p.category}</button>
        </nav>
        <div className="tabs small" role="tablist">
          <button role="tab" aria-selected={tab === 'product'} onClick={() => setTab('product')}>Product</button>
          <button role="tab" aria-selected={tab === 'body'} onClick={() => setTab('body')}>Your body</button>
        </div>

        {tab === 'body' ? <BodyPanel /> : (
          <>
            <h1 className="pdp-title">{p.name}</h1>
            <p className="pdp-price">{money(p.price)}</p>
            <p className="pdp-blurb">{p.blurb}</p>

            <div className="field">
              <div className="field-label">Colour <span className="muted">{color}</span></div>
              <div className="swatches">
                {p.colors.map(c => <Swatch key={c.name} c={c} pressed={color === c.name} onClick={() => setColor(c.name)} />)}
              </div>
            </div>

            <div className="field">
              <div className="field-label">
                Size {p.measure !== 'none' && <span className="rec">Recommended for you: <b>{rec}</b></span>}
              </div>
              <div className="sizes" role="group" aria-label="Size">
                {SIZES.map(s => {
                  const f = fitInfo(p, s, m)
                  return (
                    <button key={s} aria-pressed={size === s} onClick={() => setSize(s)} className={`size tone-${f.tone}`} title={f.label}>
                      <b>{p.measure === 'none' ? SHOE_SIZES[s] : s}</b>
                      {p.measure !== 'none' && <small>{f.label.replace(' fit', '')}</small>}
                      {s === rec && p.measure !== 'none' && <i className="rec-dot" aria-label="recommended" />}
                    </button>
                  )
                })}
              </div>
              {p.measure !== 'none' && (
                <p className="fit-note">
                  On your {p.measure} of {m[p.measure]} cm, size {size} is <b>{fit.label.toLowerCase()}</b>. Switch sizes to watch the fit change on the avatar.
                </p>
              )}
            </div>

            <div className="pdp-actions">
              <button className="btn primary wide" onClick={() => addToCart(p.id, color, size)}>Add to bag · {money(p.price)}</button>
              <div className="two-btn">
                <button className="btn wide" onClick={() => { wear(p, color, size); setSaved(true) }}>
                  {saved || (worn && worn.color === color && worn.size === size) ? 'In your outfit ✓' : 'Keep on my avatar'}
                </button>
                <button className="btn wide" onClick={() => tryOn(p, color, size)}>Open in fitting room</button>
              </div>
            </div>

            <details className="details" open>
              <summary>Fabric &amp; fit</summary>
              <dl className="spec">
                <div><dt>Fabric</dt><dd>{p.fabricLabel}</dd></div>
                {cut && <div><dt>Cut</dt><dd>{cut}, {p.designEase} cm ease over the size's {p.measure}</dd></div>}
                <div><dt>Material</dt><dd>{materialOf(p)}</dd></div>
                <div><dt>Colours</dt><dd>{p.colors.map(c => c.name).join(', ')}</dd></div>
                <div><dt>Sizes</dt><dd>{p.measure === 'none' ? 'EU 37–45' : 'XS–XL'}</dd></div>
              </dl>
              <ul>{p.details.map(d => <li key={d}>{d}</li>)}</ul>
            </details>

            <div className="pair">
              <h4>Wear it with</h4>
              <div className="pair-list">
                {others.map(o => (
                  <button key={o.id} className="pair-item" onClick={() => go({ page: 'product', id: o.id })}>
                    <span>{o.name}</span><span className="muted">{money(o.price)}</span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
