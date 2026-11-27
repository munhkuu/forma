import { useState } from 'react'
import { useStore } from '../store'
import { lookItems, outfitTotal, SLOT_LABEL, type SavedLook } from '../data/looks'
import { SHOE_SIZES } from '../data/sizing'
import { LIGHTS } from '../three/presets'
import { renderLookbookCard } from './lookbookCard'
import { downloadBlob, slug } from './download'
import { money, swatchBg } from './hooks'

const date = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function LooksPage() {
  const { looks, compare, go } = useStore()
  const picked = compare.map(id => looks.find(l => l.id === id)).filter((l): l is SavedLook => !!l)

  return (
    <div className="looks">
      <header className="looks-head">
        <div>
          <p className="eyebrow">Lookbook studio</p>
          <h1 className="page-title">Your looks</h1>
          <p className="lede">Outfits saved from the fitting room, with the body, pose and light they were styled in. Pick two to compare, or export one as an editorial card.</p>
        </div>
        <button className="btn primary" onClick={() => go({ page: 'fitting' })}>Style a new look</button>
      </header>

      {!looks.length ? (
        <div className="looks-empty">
          <h2>No saved looks yet</h2>
          <p className="muted">Dress the avatar in the fitting room, then press <b>Save look</b>. It will appear here with a studio frame.</p>
          <button className="btn" onClick={() => go({ page: 'fitting' })}>Open the fitting room</button>
        </div>
      ) : (
        <>
          {picked.length > 0 && <Compare looks={picked} />}
          <p className="looks-count muted">{looks.length} saved · {compare.length}/2 selected to compare</p>
          <ul className="look-grid">
            {looks.map(l => <LookCard key={l.id} look={l} selected={compare.includes(l.id)} />)}
          </ul>
        </>
      )}
    </div>
  )
}

function LookCard({ look, selected }: { look: SavedLook; selected: boolean }) {
  const { renameLook, deleteLook, restoreLook, toggleCompare, notify } = useStore()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(look.name)
  const [confirm, setConfirm] = useState(false)
  const [exporting, setExporting] = useState(false)
  const items = lookItems(look.outfit)

  const exportCard = async () => {
    setExporting(true)
    try {
      downloadBlob(await renderLookbookCard(look), `forma-${slug(look.name)}.png`)
      notify(`Lookbook card for "${look.name}" downloaded`)
    } catch (e) {
      console.error(e)
      notify('Could not create the lookbook image in this browser')
    } finally {
      setExporting(false)
    }
  }

  return (
    <li className={`look-card${selected ? ' selected' : ''}`}>
      <div className="look-img">
        {look.preview ? <img src={look.preview} alt={`Studio frame of ${look.name}`} /> : <span className="muted">No studio frame</span>}
        <label className="look-pick">
          <input type="checkbox" checked={selected} onChange={() => toggleCompare(look.id)} />
          <span>{selected ? 'Comparing' : 'Compare'}</span>
        </label>
      </div>
      <div className="look-body">
        {editing ? (
          <form className="rename" onSubmit={e => { e.preventDefault(); renameLook(look.id, name); setEditing(false) }}>
            <input aria-label="Look name" autoFocus value={name} maxLength={60} onChange={e => setName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') { setName(look.name); setEditing(false) } }} />
            <button className="link" type="submit">Save</button>
          </form>
        ) : (
          <div className="look-title">
            <h3>{look.name}</h3>
            <button className="link" onClick={() => setEditing(true)} aria-label={`Rename ${look.name}`}>Rename</button>
          </div>
        )}
        <p className="muted small">{date(look.createdAt)} · {LIGHTS[look.lighting].label} · {items.length} {items.length === 1 ? 'piece' : 'pieces'} · <b className="price">{money(outfitTotal(look.outfit))}</b></p>
        <div className="look-swatches" aria-label="Colours in this look">
          {items.map(i => <span key={i.slot} className="swatch xs" style={{ background: swatchBg(i.color) }} title={`${i.p.name}, ${i.color.name}`} />)}
        </div>
        <div className="look-actions">
          <button className="btn sm primary" onClick={() => restoreLook(look.id)}>Restore in studio</button>
          <button className="btn sm" onClick={exportCard} disabled={exporting}>{exporting ? 'Exporting…' : 'Export card'}</button>
          {confirm ? (
            <span className="confirm">
              Delete?
              <button className="link danger" onClick={() => deleteLook(look.id)}>Yes, delete</button>
              <button className="link" onClick={() => setConfirm(false)}>Keep</button>
            </span>
          ) : <button className="link" onClick={() => setConfirm(true)}>Delete</button>}
        </div>
      </div>
    </li>
  )
}

function Compare({ looks }: { looks: SavedLook[] }) {
  const { restoreLook, toggleCompare } = useStore()
  const totals = looks.map(l => outfitTotal(l.outfit))
  return (
    <section className="compare" aria-label="Compare looks">
      <div className="compare-head">
        <h2>Compare</h2>
        {looks.length < 2 && <p className="muted">Select one more look below to compare side by side.</p>}
        {looks.length === 2 && <p className="muted">Difference: <b>{money(Math.abs(totals[0] - totals[1]))}</b></p>}
      </div>
      <div className="compare-cols">
        {looks.map((l, i) => {
          const items = lookItems(l.outfit)
          return (
            <article key={l.id} className="compare-col">
              <div className="compare-img">{l.preview ? <img src={l.preview} alt={`Studio frame of ${l.name}`} /> : <span className="muted">No studio frame</span>}</div>
              <div className="compare-info">
                <h3>{l.name}</h3>
                <ul className="compare-items">
                  {items.map(it => (
                    <li key={it.slot}>
                      <span className="swatch xs" style={{ background: swatchBg(it.color) }} aria-hidden />
                      <span><small className="muted">{SLOT_LABEL[it.slot]}</small><b>{it.p.name}</b><span className="muted">{it.color.name} · {it.p.measure === 'none' ? SHOE_SIZES[it.w.size] : it.w.size}</span></span>
                      <span className="price">{money(it.p.price)}</span>
                    </li>
                  ))}
                </ul>
                <div className="row total"><span>{items.length} pieces</span><b className="price">{money(totals[i])}</b></div>
                <div className="look-actions">
                  <button className="btn sm" onClick={() => restoreLook(l.id)}>Open in studio</button>
                  <button className="link" onClick={() => toggleCompare(l.id)}>Remove from comparison</button>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
