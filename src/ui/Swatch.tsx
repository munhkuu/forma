import type { ProductColor } from '../data/products'
import { swatchBg } from './hooks'

/** A colour button; the selected one gets a ring plus a check mark, so it doesn't rely on colour alone. */
export function Swatch({ c, pressed, onClick, onHover, size }: {
  c: ProductColor
  pressed: boolean
  onClick: () => void
  onHover?: () => void
  size?: 'sm' | 'xs'
}) {
  return (
    <button className={`swatch${size ? ' ' + size : ''}`} style={{ background: swatchBg(c) }} aria-pressed={pressed}
      aria-label={c.name} title={c.name} onClick={onClick} onMouseEnter={onHover} />
  )
}
