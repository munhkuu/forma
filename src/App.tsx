import { useEffect } from 'react'
import { useStore, hashToRoute, routeToHash } from './store'
import { Header } from './ui/Header'
import { ShopPage } from './ui/ShopPage'
import { ProductPage } from './ui/ProductPage'
import { FittingRoom } from './ui/FittingRoom'
import { LooksPage } from './ui/LooksPage'
import { Toaster } from './ui/Toaster'
import { CartDrawer } from './ui/CartDrawer'
import { Checkout, OrderDone } from './ui/Checkout'

export default function App() {
  const route = useStore(s => s.route)

  // Hash <-> route, so the back button and shared links work.
  useEffect(() => {
    const sync = () => {
      const next = hashToRoute(location.hash)
      const changed = next.page !== useStore.getState().route.page
      useStore.setState({ route: next })
      // Links and back/forward land at the top of a new page, like go() does.
      if (changed) window.scrollTo({ top: 0 })
    }
    sync()
    addEventListener('hashchange', sync)
    return () => removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    const h = routeToHash(route)
    const cur = location.hash || '#/'
    if (cur !== h) history.pushState(null, '', h)
  }, [route])

  return (
    <>
      <p className="demo-banner" role="note">Demo store, nothing is sold. No payments are taken.</p>
      <Header />
      <main id="main" className={`page-${route.page}`}>
        {route.page === 'shop' && <ShopPage category={route.category} />}
        {route.page === 'product' && <ProductPage key={route.id} id={route.id} />}
        {route.page === 'fitting' && <FittingRoom />}
        {route.page === 'looks' && <LooksPage />}
        {route.page === 'checkout' && <Checkout />}
        {route.page === 'done' && <OrderDone order={route.order} />}
      </main>
      <footer className="footer">
        <span className="logo small">FORMA</span>
        <span>A demo store. Nothing here is for sale and no payment is taken.</span>
      </footer>
      <CartDrawer />
      <Toaster />
    </>
  )
}
