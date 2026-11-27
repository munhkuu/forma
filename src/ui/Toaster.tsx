import { useEffect } from 'react'
import { useStore } from '../store'

/** One short status message at a time, announced to screen readers, gone after a few seconds. */
export function Toaster() {
  const toast = useStore(s => s.toast)
  useEffect(() => {
    if (!toast) return
    // Count down only once the toast has been painted: building the avatar can block the page
    // for seconds on slow machines, and the message would otherwise vanish unseen.
    let id = 0
    const raf = requestAnimationFrame(() => {
      id = window.setTimeout(() => {
        if (useStore.getState().toast?.id === toast.id) useStore.setState({ toast: null })
      }, 3800)
    })
    return () => { cancelAnimationFrame(raf); clearTimeout(id) }
  }, [toast])
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toast && (
        <div className="toast" key={toast.id}>
          <span>{toast.text}</span>
          <button className="link" onClick={() => useStore.setState({ toast: null })} aria-label="Dismiss">Close</button>
        </div>
      )}
    </div>
  )
}
