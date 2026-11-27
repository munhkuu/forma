import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { useStore } from '../store'
import { PRODUCTS, productById, type Product } from '../data/products'
import { fitInfo, recommendSize, SHOE_SIZES } from '../data/sizing'
import { lookItems, outfitTotal, SLOT_LABEL, SLOT_ORDER } from '../data/looks'
import { useThumb } from '../three/thumbs'
import type { Focus, StageApi } from '../three/Stage'
import { SIZES, type Outfit, type Size, type Slot, type Worn } from '../types'
import { StageView } from './StageView'
import { BodyPanel } from './BodyPanel'
import { Swatch } from './Swatch'
import { useMeasures, money } from './hooks'

export function FittingRoom() {
  const outfit = useStore(s => s.outfit)
  const api = useRef<StageApi | null>(null)
  const [tab, setTab] = useState<'outfit' | 'body'>('outfit')
  const [focus, setFocus] = useState<Focus>('full')
  const [saving, setSaving] = useState(false)

  return (
    <div className={`fitting show-${tab}`}>
      <aside className="fit-left" aria-label="Your body"><BodyPanel /></aside>
      <section className="fit-center" aria-label="3D studio">
        <div className="fit-stage"><StageView outfit={outfit} apiRef={api} focus={focus} onFocus={setFocus} /></div>
        <LookSummary outfit={outfit} onSave={() => setSaving(true)} />
      </section>
      <div className="fit-tabs tabs" role="tablist" aria-label="Fitting room panels">
        <button role="tab" aria-selected={tab === 'outfit'} onClick={() => setTab('outfit')}>Your outfit</button>
        <button role="tab" aria-selected={tab === 'body'} onClick={() => setTab('body')}>Your body</button>
      </div>
      <aside className="fit-right" aria-label="Your outfit"><OutfitPanel outfit={outfit} /></aside>
      {saving && <SaveLookDialog api={api} onClose={() => setSaving(false)} />}
    </div>
  )
}

// ------------------------------------------------------------------ outfit

function OutfitPanel({ outfit }: { outfit: Outfit }) {
  const sex = useStore(s => s.body.sex)
  const n = lookItems(outfit).length
  // a slot with nothing cut for this body (the bra on the male base) isn't offered
  const slots = SLOT_ORDER.filter(slot => PRODUCTS.some(o => o.slot === slot && (!o.only || o.only === sex)))
  return (
    <div className="outfit-panel">
      <div className="panel-head">
        <h3>Your outfit</h3>
        <span className="muted">{n} {n === 1 ? 'piece' : 'pieces'}</span>
      </div>
      {slots.map(slot => <SlotSection key={slot} slot={slot} outfit={outfit} />)}
    </div>
  )
}

function SlotSection({ slot, outfit }: { slot: Slot; outfit: Outfit }) {
  const { wear, takeOff } = useStore()
  const m = useMeasures()
  const [picking, setPicking] = useState(false)
  const w = outfit[slot]
  const p = w ? productById(w.productId) : undefined
  const options = PRODUCTS.filter(o => o.slot === slot)
  const label = SLOT_LABEL[slot]
  const blockedBy = slot === 'dress' && (outfit.top || outfit.bottom) ? 'Choosing a dress takes off the top and bottom.'
    : (slot === 'top' || slot === 'bottom') && outfit.dress ? 'You are wearing a dress. Choosing one takes it off.' : ''

  const pick = (o: Product) => {
    wear(o, w?.productId === o.id ? w.color : o.colors[0].name, w?.productId === o.id ? w.size : recommendSize(o, m))
    setPicking(false)
  }

  return (
    <section className={`slot${w ? ' worn' : ''}`} aria-label={label}>
      <div className="slot-head">
        <h4>{label}</h4>
        <div className="slot-actions">
          {w && <button className="link" onClick={() => setPicking(!picking)} aria-expanded={picking}>{picking ? 'Cancel' : 'Change'}</button>}
          {w && <button className="link" onClick={() => { takeOff(slot); setPicking(false) }} aria-label={`Remove ${p?.name ?? label}`}>Remove</button>}
        </div>
      </div>
      {p && w ? <WornItem p={p} w={w} slot={slot} /> : !picking && (
        <button className="slot-empty" onClick={() => setPicking(true)}>
          <span>+ Add {label.toLowerCase()}</span>
          {blockedBy && <small>{blockedBy}</small>}
          {!blockedBy && (slot === 'bra' || slot === 'briefs') && <small>Plain black base layer on. It stays on under everything.</small>}
        </button>
      )}
      {picking && (
        <ul className="picker" aria-label={`${label} options`}>
          {blockedBy && <li className="picker-note">{blockedBy}</li>}
          {options.map(o => (
            <li key={o.id}>
              <button aria-pressed={w?.productId === o.id} onClick={() => pick(o)}>
                <span>{o.name}</span><span className="muted">{money(o.price)}</span>
              </button>
            </li>
          ))}
          {!w && <li><button className="picker-cancel" onClick={() => setPicking(false)}>Cancel</button></li>}
        </ul>
      )}
    </section>
  )
}

function WornItem({ p, w, slot }: { p: Product; w: Worn; slot: Slot }) {
  const { wear, go } = useStore()
  const m = useMeasures()
  const url = useThumb(p, w.color)
  const fit = fitInfo(p, w.size, m)
  return (
    <div className="worn-item">
      <button className="worn-thumb" onClick={() => go({ page: 'product', id: p.id })} aria-label={`${p.name} details`}>
        {url ? <img src={url} alt="" /> : <span className="shimmer" aria-hidden />}
      </button>
      <div className="worn-info">
        <div className="worn-line"><b>{p.name}</b><span className="price">{money(p.price)}</span></div>
        <div className="swatches" role="group" aria-label={`${SLOT_LABEL[slot]} colour`}>
          {p.colors.map(c => <Swatch key={c.name} c={c} size="sm" pressed={w.color === c.name} onClick={() => wear(p, c.name, w.size)} />)}
        </div>
        <div className="worn-meta">
          <span className="muted">{w.color}</span>
          <select aria-label={`${SLOT_LABEL[slot]} size`} value={w.size} onChange={e => wear(p, w.color, e.target.value as Size)}>
            {SIZES.map(s => <option key={s} value={s}>{p.measure === 'none' ? SHOE_SIZES[s] : `Size ${s}`}</option>)}
          </select>
          {fit.tone !== 'none' && <span className={`fit-tag tone-${fit.tone}`}><i aria-hidden />{fit.label}</span>}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ summary + save

function LookSummary({ outfit, onSave }: { outfit: Outfit; onSave: () => void }) {
  const { addToCart, go, looks } = useStore()
  const items = lookItems(outfit)
  const total = outfitTotal(outfit)
  return (
    <div className="look-bar" aria-label="Current look">
      <div className="look-bar-info">
        <span className="eyebrow">Current look</span>
        <span><b>{items.length}</b> {items.length === 1 ? 'piece' : 'pieces'} · <b className="price">{money(total)}</b></span>
      </div>
      <div className="look-bar-actions">
        <button className="btn sm" disabled={!items.length} onClick={onSave}>Save look</button>
        <button className="btn sm" onClick={() => go({ page: 'looks' })} title="Open the lookbook to compare saved looks">
          Compare{looks.length ? ` (${looks.length})` : ''}
        </button>
        <button className="btn sm primary" disabled={!items.length}
          onClick={() => items.forEach(i => addToCart(i.p.id, i.w.color, i.w.size))}>Add look to bag</button>
      </div>
    </div>
  )
}

function SaveLookDialog({ api, onClose }: { api: RefObject<StageApi | null>; onClose: () => void }) {
  const { saveLook, looks, go } = useStore()
  const ref = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(`Look ${String(looks.length + 1).padStart(2, '0')}`)
  // Grab the studio frame once, as the dialog opens (before it covers anything).
  const [preview] = useState<string | null>(() => api.current?.capture(480, 640) ?? null)

  useEffect(() => { ref.current?.showModal() }, [])

  const submit = (e: FormEvent, open: boolean) => {
    e.preventDefault()
    saveLook(name, preview ?? undefined)
    onClose()
    if (open) go({ page: 'looks' })
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="save-title">
      <form onSubmit={e => submit(e, false)}>
        <h3 id="save-title">Save to lookbook</h3>
        <div className="save-body">
          <div className="save-preview">{preview ? <img src={preview} alt="Studio frame saved with the look" /> : <span className="muted">The studio frame couldn't be captured. The look will still be saved, without a picture.</span>}</div>
          <label className="text-field">
            <span>Look name</span>
            <input autoFocus value={name} maxLength={60} onChange={e => setName(e.target.value)} required />
          </label>
        </div>
        <p className="hint">Saves the outfit with its colours and sizes, your body settings, pose and lighting. Stored in this browser only.</p>
        <div className="dialog-actions">
          <button type="button" className="btn sm" onClick={onClose}>Cancel</button>
          <button type="button" className="btn sm" onClick={e => submit(e, true)}>Save and open lookbook</button>
          <button type="submit" className="btn sm primary">Save look</button>
        </div>
      </form>
    </dialog>
  )
}
