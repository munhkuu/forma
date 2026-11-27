import { useStore, DEFAULT_BODY } from '../store'
import type { BodyParams, Finish, HairStyle } from '../types'
import { useMeasures } from './hooks'

const SKIN = ['#f3d6c2', '#e9b99a', '#c99a7b', '#a8754f', '#7a4d33', '#4e3123']
const FINISH: { id: Finish; label: string; hint: string }[] = [
  { id: 'skin', label: 'Skin', hint: 'Natural skin finish' },
  { id: 'matte', label: 'Matte', hint: 'Chalk-white store mannequin' },
  { id: 'gloss', label: 'Gloss', hint: 'Lacquered mannequin' },
]
const MANNEQUIN: Record<Exclude<Finish, 'skin'>, string> = { matte: '#e9e6e1', gloss: '#1e1e20' }
const HAIR: { id: HairStyle; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'buzz', label: 'Buzz' }, { id: 'short', label: 'Short' },
  { id: 'bob', label: 'Bob' }, { id: 'long', label: 'Long' }, { id: 'bun', label: 'Bun' },
]
const HAIR_COLORS = ['#141010', '#2b1d14', '#5a3a22', '#7a3520', '#c9a06a', '#e2dccd', '#9a9894']

const SLIDERS: { key: keyof BodyParams; label: string; low: string; high: string }[] = [
  { key: 'weight', label: 'Build', low: 'Slim', high: 'Full' },
  { key: 'shoulders', label: 'Shoulders', low: 'Narrow', high: 'Broad' },
  { key: 'chest', label: 'Chest', low: 'Smaller', high: 'Fuller' },
  { key: 'waist', label: 'Waist', low: 'Smaller', high: 'Larger' },
  { key: 'hips', label: 'Hips', low: 'Narrow', high: 'Wide' },
]

export function BodyPanel() {
  const body = useStore(s => s.body)
  const setBody = useStore(s => s.setBody)
  const setSex = useStore(s => s.setSex)
  const resetBody = useStore(s => s.resetBody)
  const m = useMeasures()
  const def = DEFAULT_BODY[body.sex]
  const proportionsChanged = body.height !== def.height || SLIDERS.some(s => body[s.key] !== def[s.key])
  const resetProportions = () => setBody(Object.fromEntries([['height', def.height], ...SLIDERS.map(s => [s.key, def[s.key]])]))
  const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`

  return (
    <div className="body-panel">
      <div className="panel-head">
        <h3>Your body</h3>
        <button className="link" onClick={resetBody}>Reset all</button>
      </div>

      <div className="seg full" role="group" aria-label="Base body">
        {(['female', 'male'] as const).map(s => (
          <button key={s} aria-pressed={body.sex === s} onClick={() => setSex(s)}>{s === 'female' ? 'Female base' : 'Male base'}</button>
        ))}
      </div>

      {body.sex === 'female' && (
        <div className="seg full" role="group" aria-label="Look" style={{ marginTop: 8 }}>
          <button aria-pressed={(body.look ?? 'classic') === 'classic'} onClick={() => setBody({ look: 'classic' })}>Classic</button>
          {/* the East Asian look comes with long black hair and a fair skin tone; both can be changed afterwards */}
          <button aria-pressed={body.look === 'asian'} onClick={() => setBody({ look: 'asian', hair: 'long', hairColor: '#141010', skin: '#e9b99a' })}>East Asian</button>
        </div>
      )}

      <details className="section" open>
        <summary>
          <span>Proportions</span>
          {proportionsChanged && <button className="link" onClick={e => { e.preventDefault(); resetProportions() }}>Reset</button>}
        </summary>
        <div className="section-body">
          <label className="slider">
            <span className="slider-top"><span>Height</span><output htmlFor="height">{Math.round(body.height)} cm</output></span>
            <input id="height" type="range" min={150} max={200} step={1} value={body.height}
              aria-valuetext={`${Math.round(body.height)} centimetres`}
              onChange={e => setBody({ height: +e.target.value })} onDoubleClick={() => setBody({ height: def.height })} />
            <span className="slider-ends"><span>150 cm</span><span>200 cm</span></span>
          </label>
          {SLIDERS.map(s => {
            const v = body[s.key] as number
            return (
              <label className="slider" key={s.key}>
                <span className="slider-top"><span>{s.label}</span><output htmlFor={s.key}>{v === 0 ? 'Average' : signed(v)}</output></span>
                <input id={s.key} type="range" min={-1} max={1} step={0.02} value={v}
                  aria-valuetext={v === 0 ? 'Average' : `${signed(v)}, towards ${v < 0 ? s.low : s.high}`.toLowerCase()}
                  onChange={e => setBody({ [s.key]: +e.target.value })} onDoubleClick={() => setBody({ [s.key]: def[s.key] })} />
                <span className="slider-ends"><span>{s.low}</span><span className="mid" aria-hidden>·</span><span>{s.high}</span></span>
              </label>
            )
          })}
          <p className="hint">Double-click a slider to set it back to average.</p>
        </div>
      </details>

      <details className="section" open>
        <summary><span>Appearance</span></summary>
        <div className="section-body">
          <div className="field-row">
            <span className="field-name">Finish</span>
            <div className="seg small" role="group" aria-label="Finish">
              {FINISH.map(f => (
                <button key={f.id} title={f.hint} aria-pressed={body.finish === f.id}
                  onClick={() => setBody(f.id === 'skin' ? { finish: 'skin', skin: SKIN[2] } : { finish: f.id, skin: MANNEQUIN[f.id] })}>{f.label}</button>
              ))}
            </div>
          </div>
          {body.finish === 'skin' && (
            <div className="field-row">
              <span className="field-name">Skin tone</span>
              <div className="swatches" role="group" aria-label="Skin tone">
                {SKIN.map((c, i) => (
                  <button key={c} className="swatch sm" style={{ background: c }} aria-pressed={body.skin === c} aria-label={`Skin tone ${i + 1} of ${SKIN.length}`} onClick={() => setBody({ skin: c })} />
                ))}
              </div>
            </div>
          )}
          <div className="field-row">
            <span className="field-name">Hair</span>
            <div className="chips" role="group" aria-label="Hair style">
              {HAIR.map(h => (
                <button key={h.id} className="chip" aria-pressed={body.hair === h.id} onClick={() => setBody({ hair: h.id })}>{h.label}</button>
              ))}
            </div>
          </div>
          {body.hair !== 'none' && (
            <div className="field-row">
              <span className="field-name">Hair colour</span>
              <div className="swatches" role="group" aria-label="Hair colour">
                {HAIR_COLORS.map((c, i) => (
                  <button key={c} className="swatch sm" style={{ background: c }} aria-pressed={body.hairColor === c} aria-label={`Hair colour ${i + 1} of ${HAIR_COLORS.length}`} onClick={() => setBody({ hairColor: c })} />
                ))}
              </div>
            </div>
          )}
        </div>
      </details>

      <details className="section" open>
        <summary><span>Measurements</span></summary>
        <div className="section-body">
          <dl className="measures">
            <div><dt>Height</dt><dd>{m.height}</dd></div>
            <div><dt>Chest</dt><dd>{m.chest}</dd></div>
            <div><dt>Waist</dt><dd>{m.waist}</dd></div>
            <div><dt>Hips</dt><dd>{m.hips}</dd></div>
          </dl>
          <p className="hint">Tape measurements in cm, read from the avatar. Sizes are recommended from chest and hips.</p>
        </div>
      </details>
    </div>
  )
}
