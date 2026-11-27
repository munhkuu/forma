import { useStore } from '../store'
import { useMeasures } from './hooks'

export function Header() {
  const route = useStore(s => s.route)
  const go = useStore(s => s.go)
  const count = useStore(s => s.cart.reduce((n, c) => n + c.qty, 0))
  const setCartOpen = useStore(s => s.setCartOpen)
  const looks = useStore(s => s.looks.length)
  const m = useMeasures()

  const nav = (
    <>
      <button className={route.page === 'shop' || route.page === 'product' ? 'active' : ''} aria-current={route.page === 'shop' ? 'page' : undefined} onClick={() => go({ page: 'shop' })}>Shop</button>
      <button className={route.page === 'fitting' ? 'active' : ''} aria-current={route.page === 'fitting' ? 'page' : undefined} onClick={() => go({ page: 'fitting' })}>Fitting room</button>
      <button className={route.page === 'looks' ? 'active' : ''} aria-current={route.page === 'looks' ? 'page' : undefined} onClick={() => go({ page: 'looks' })}>Lookbook{looks ? <span className="count-sm">{looks}</span> : null}</button>
    </>
  )

  return (
    <header className="header">
      <button className="logo" onClick={() => go({ page: 'shop' })} aria-label="FORMA home">FORMA</button>
      <nav className="nav" aria-label="Main">{nav}</nav>
      <div className="header-right">
        <button className="body-chip" onClick={() => go({ page: 'fitting' })} title="Your avatar's measurements" aria-label={`Your avatar: ${m.height} cm, chest ${m.chest}, waist ${m.waist}, hips ${m.hips}. Open fitting room`}>
          {m.height} cm · {m.chest}/{m.waist}/{m.hips}
        </button>
        <button className="bag" onClick={() => setCartOpen(true)}>
          Bag <span className="count" aria-label={`${count} items`}>{count}</span>
        </button>
      </div>
      <nav className="nav-mobile" aria-label="Main">{nav}</nav>
    </header>
  )
}
