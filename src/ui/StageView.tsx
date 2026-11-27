import { Component, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useStore } from '../store'
import { Stage, type Focus, type StageApi, type View } from '../three/Stage'
import { LIGHTS, LIGHT_ORDER } from '../three/presets'
import type { Lighting, Outfit, Pose } from '../types'
import { downloadDataUrl } from './download'

const POSES: { id: Pose; label: string }[] = [
  { id: 'relaxed', label: 'Relaxed' }, { id: 'apose', label: 'A-pose' }, { id: 'walk', label: 'Walk' }, { id: 'hips', label: 'Hands on hips' },
]
const VIEWS: { id: View; label: string }[] = [{ id: 'front', label: 'Front' }, { id: 'side', label: 'Side' }, { id: 'back', label: 'Back' }]
const FOCI: { id: Focus; label: string }[] = [{ id: 'full', label: 'Full body' }, { id: 'face', label: 'Face' }, { id: 'upper', label: 'Upper body' }, { id: 'lower', label: 'Lower body' }, { id: 'bottom', label: 'Legs' }, { id: 'feet', label: 'Feet' }]

/** Shows a message instead of a blank box when WebGL can't start or the scene throws. */
class StageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e: unknown) { console.error('3D stage failed', e) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="stage-error" role="alert">
        <b>The 3D studio couldn't start.</b>
        <span>Your browser may have WebGL turned off or hardware acceleration disabled. The rest of the store still works.</span>
        <button className="btn sm" onClick={() => this.setState({ failed: false })}>Try again</button>
      </div>
    )
  }
}

/** The 3D stage plus its overlay controls (pose, light, views, framing, capture). */
export function StageView({ outfit, focus, onFocus, footer, minimal, apiRef, lighting: fixedLight }: {
  outfit: Outfit
  /** Fixed lighting (the shop hero always shoots in the white studio); otherwise the visitor's choice. */
  lighting?: Lighting
  focus?: Focus
  onFocus?: (f: Focus) => void
  footer?: ReactNode
  minimal?: boolean
  apiRef?: RefObject<StageApi | null>
}) {
  const { body, pose, lighting: chosen, turntable, setPose, setLighting, setTurntable, notify } = useStore()
  const lighting = fixedLight ?? chosen
  const ownApi = useRef<StageApi | null>(null)
  const api = apiRef ?? ownApi
  const wrap = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  const dark = LIGHTS[lighting].dark

  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === wrap.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else wrap.current?.requestFullscreen?.().catch(() => notify('Full screen is not available here'))
  }
  const capture = () => {
    const url = api.current?.capture(1200, 1600, 'image/png')
    if (!url) { notify('Could not capture the studio in this browser'); return }
    downloadDataUrl(url, `forma-studio-${new Date().toISOString().slice(0, 10)}.png`)
    notify('Studio image downloaded')
  }

  return (
    <div ref={wrap} className={`stage-wrap${dark ? ' dark' : ''}${full ? ' is-full' : ''}`}>
      <StageBoundary>
        <Stage className="stage" body={body} pose={pose} lighting={lighting} outfit={outfit} turntable={turntable || !!minimal} focus={focus} apiRef={api} />
      </StageBoundary>
      {!minimal && (
        <>
          <div className="stage-bar top">
            <div className="seg" role="group" aria-label="Pose">
              {POSES.map(p => <button key={p.id} aria-pressed={pose === p.id} onClick={() => setPose(p.id)}>{p.label}</button>)}
            </div>
            <div className="seg" role="group" aria-label="Lighting">
              {LIGHT_ORDER.map(l => <button key={l} aria-pressed={lighting === l} title={LIGHTS[l].hint} onClick={() => setLighting(l)}>{LIGHTS[l].label}</button>)}
            </div>
          </div>
          <div className="stage-bar bottom">
            <div className="toolbar" role="toolbar" aria-label="Camera">
              {VIEWS.map(v => <button key={v.id} onClick={() => api.current?.view(v.id)}>{v.label}</button>)}
              <button onClick={() => api.current?.reset()} title="Back to the starting angle">Reset</button>
              <span className="sep" aria-hidden />
              {onFocus && FOCI.map(f => <button key={f.id} aria-pressed={focus === f.id} onClick={() => onFocus(f.id)}>{f.label}</button>)}
              {onFocus && <span className="sep" aria-hidden />}
              <button aria-pressed={turntable} onClick={() => setTurntable(!turntable)}>Turntable</button>
              <button aria-pressed={full} onClick={toggleFull}>{full ? 'Exit full screen' : 'Full screen'}</button>
              <button onClick={capture} title="Download the current view as a PNG">Capture</button>
            </div>
            {footer}
          </div>
          <p className="stage-hint"><b>360°</b> · drag to turn · scroll to zoom</p>
        </>
      )}
    </div>
  )
}
