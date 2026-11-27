import type { FormEvent } from 'react'
import { useStore, cartTotal } from '../store'
import { productById } from '../data/products'
import { SHOE_SIZES } from '../data/sizing'
import { money } from './hooks'

export function Checkout() {
  const { cart, go, clearCart } = useStore()
  const sub = cartTotal(cart)
  const ship = sub >= 150 || sub === 0 ? 0 : 8
  const tax = Math.round(sub * 0.08)

  // A demo: there are no contact, address or payment fields at all, so nothing personal can be typed in or sent.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const order = 'DEMO-' + Math.floor(100000 + Math.random() * 900000)
    clearCart()
    go({ page: 'done', order })
  }

  if (!cart.length) {
    return (
      <div className="checkout narrow">
        <h1 className="page-title">Checkout</h1>
        <p>Your bag is empty.</p>
        <button className="btn" onClick={() => go({ page: 'shop' })}>Back to the shop</button>
      </div>
    )
  }

  return (
    <div className="checkout">
      <form className="checkout-form" onSubmit={submit} aria-describedby="demo-checkout">
        <h1 className="page-title">Checkout</h1>
        <div className="demo-note" id="demo-checkout">
          <b>Demo store, nothing is sold.</b> This checkout has no payment, contact or address fields: no card is
          asked for, nothing is charged and nothing ships. Placing the order only empties your bag.
        </div>
        <button className="btn primary wide" type="submit">Place demo order · {money(sub + ship + tax)}</button>
      </form>

      <aside className="summary">
        <h3>Order summary</h3>
        <ul>
          {cart.map(c => {
            const p = productById(c.productId)!
            return (
              <li key={c.key}>
                <span>{p.name} <span className="muted">· {c.color} · {p.measure === 'none' ? SHOE_SIZES[c.size] : c.size}{c.qty > 1 ? ` × ${c.qty}` : ''}</span></span>
                <span>{money(p.price * c.qty)}</span>
              </li>
            )
          })}
        </ul>
        <div className="row"><span>Subtotal</span><span>{money(sub)}</span></div>
        <div className="row"><span>Shipping</span><span>{ship ? money(ship) : 'Free'}</span></div>
        <div className="row"><span>Tax (est.)</span><span>{money(tax)}</span></div>
        <div className="row total"><span>Total</span><span>{money(sub + ship + tax)}</span></div>
      </aside>
    </div>
  )
}

export function OrderDone({ order }: { order: string }) {
  const go = useStore(s => s.go)
  return (
    <div className="checkout narrow done">
      <p className="eyebrow">Order {order}</p>
      <h1 className="page-title">Thank you.</h1>
      <p>This was a demo order: nothing was charged and nothing will ship.</p>
      <div className="hero-actions">
        <button className="btn primary" onClick={() => go({ page: 'shop' })}>Keep shopping</button>
        <button className="btn" onClick={() => go({ page: 'fitting' })}>Back to the fitting room</button>
      </div>
    </div>
  )
}
