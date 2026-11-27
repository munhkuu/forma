import { useEffect } from 'react'
import { useStore, cartTotal } from '../store'
import { productById } from '../data/products'
import { SHOE_SIZES } from '../data/sizing'
import { useThumb } from '../three/thumbs'
import { money } from './hooks'
import type { CartItem } from '../store'

export function CartDrawer() {
  const { cart, cartOpen, setCartOpen, go } = useStore()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCartOpen(false) }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [setCartOpen])
  const total = cartTotal(cart)
  return (
    <div className={`drawer-root${cartOpen ? ' open' : ''}`} aria-hidden={!cartOpen} inert={!cartOpen}>
      <div className="scrim" onClick={() => setCartOpen(false)} />
      <aside className="drawer" role="dialog" aria-label="Shopping bag">
        <div className="panel-head">
          <h3>Your bag</h3>
          <button className="link" onClick={() => setCartOpen(false)}>Close</button>
        </div>
        {cart.length === 0 ? (
          <div className="empty">
            <p>Your bag is empty.</p>
            <p className="muted">Try something on in the fitting room, then add it here.</p>
            <button className="btn" onClick={() => go({ page: 'shop' })}>Browse the collection</button>
          </div>
        ) : (
          <>
            <ul className="lines">{cart.map(c => <Line key={c.key} c={c} />)}</ul>
            <div className="drawer-foot">
              <div className="row"><span>Subtotal</span><b>{money(total)}</b></div>
              <div className="row muted"><span>Shipping</span><span>{total >= 150 ? 'Free' : money(8)}</span></div>
              <button className="btn primary wide" onClick={() => go({ page: 'checkout' })}>Checkout</button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}

function Line({ c }: { c: CartItem }) {
  const { setQty, removeFromCart } = useStore()
  const p = productById(c.productId)!
  const url = useThumb(p, c.color)
  return (
    <li className="line">
      <div className="line-img">{url && <img src={url} alt="" />}</div>
      <div className="line-info">
        <b>{p.name}</b>
        <span className="muted">{c.color} · {p.measure === 'none' ? SHOE_SIZES[c.size] : `Size ${c.size}`}</span>
        <div className="qty">
          <button onClick={() => setQty(c.key, c.qty - 1)} aria-label="One fewer">−</button>
          <span>{c.qty}</span>
          <button onClick={() => setQty(c.key, c.qty + 1)} aria-label="One more">+</button>
          <button className="link" onClick={() => removeFromCart(c.key)}>Remove</button>
        </div>
      </div>
      <span className="line-price">{money(p.price * c.qty)}</span>
    </li>
  )
}
