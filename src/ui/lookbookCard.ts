import { lookItems, outfitTotal, SLOT_LABEL, type SavedLook } from '../data/looks'
import { SHOE_SIZES } from '../data/sizing'
import { money } from './hooks'

// The exported lookbook card: drawn on a 2D canvas from the look's saved studio frame and its outfit,
// so the download is a real PNG and doesn't depend on a live 3D scene.

const W = 1200, H = 1600
const PORCELAIN = '#f2f0eb', INK = '#17171b', STONE = '#b8aa96', MUTED = '#6f6c66', LINE = '#d9d5cc'
const SERIF = 'Italiana, Didot, Georgia, serif'
const SANS = '"Manrope Variable", Manrope, system-ui, sans-serif'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('preview image could not be decoded'))
    img.src = src
  })
}

function spaced(ctx: CanvasRenderingContext2D, px: number) {
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`
}

/** Splits text into lines no wider than `max`. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = []
  let cur = ''
  for (const word of text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word
    if (ctx.measureText(next).width > max && cur) { lines.push(cur); cur = word } else cur = next
  }
  if (cur) lines.push(cur)
  return lines
}

export async function renderLookbookCard(look: SavedLook): Promise<Blob> {
  await Promise.all([
    document.fonts.load(`64px ${SERIF}`),
    document.fonts.load(`600 24px ${SANS}`),
    document.fonts.load(`400 20px ${SANS}`),
  ]).catch(() => undefined)

  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2D canvas is not available')

  ctx.fillStyle = PORCELAIN
  ctx.fillRect(0, 0, W, H)

  // Masthead
  ctx.fillStyle = INK
  ctx.textBaseline = 'alphabetic'
  ctx.font = `64px ${SERIF}`
  spaced(ctx, 18)
  ctx.fillText('FORMA', 80, 132)
  ctx.font = `600 15px ${SANS}`
  spaced(ctx, 3.5)
  ctx.textAlign = 'right'
  ctx.fillStyle = MUTED
  ctx.fillText('LOOKBOOK  ·  FORM / AUTUMN 01', W - 80, 126)
  ctx.textAlign = 'left'
  ctx.fillStyle = INK
  ctx.fillRect(80, 168, W - 160, 1.5)

  // Studio frame (3:4)
  const ix = 80, iy = 208, iw = 720, ih = 960
  if (look.preview) {
    try {
      const img = await loadImage(look.preview)
      ctx.drawImage(img, ix, iy, iw, ih)
    } catch {
      look = { ...look, preview: undefined }
    }
  }
  if (!look.preview) {
    ctx.fillStyle = '#e4e0d7'
    ctx.fillRect(ix, iy, iw, ih)
    ctx.fillStyle = MUTED
    ctx.font = `400 20px ${SANS}`
    spaced(ctx, 0)
    ctx.textAlign = 'center'
    ctx.fillText('No studio frame was saved with this look', ix + iw / 2, iy + ih / 2)
    ctx.textAlign = 'left'
  }
  ctx.strokeStyle = LINE
  ctx.lineWidth = 1
  ctx.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1)

  // Right column: title and pieces
  const rx = 850, rw = W - 80 - rx
  let y = iy + 18
  ctx.fillStyle = MUTED
  ctx.font = `600 13px ${SANS}`
  spaced(ctx, 3)
  ctx.fillText('THE LOOK', rx, y)
  y += 58
  ctx.fillStyle = INK
  spaced(ctx, 0)
  ctx.font = `${look.name.length > 14 ? 44 : 50}px ${SERIF}`
  for (const line of wrap(ctx, look.name, rw).slice(0, 3)) { ctx.fillText(line, rx, y); y += 54 }
  ctx.fillStyle = MUTED
  ctx.font = `400 17px ${SANS}`
  ctx.fillText(new Date(look.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), rx, y)
  y += 44
  ctx.fillStyle = STONE
  ctx.fillRect(rx, y, 40, 2)
  y += 46

  const items = lookItems(look.outfit)
  for (const it of items) {
    ctx.fillStyle = MUTED
    ctx.font = `600 12px ${SANS}`
    spaced(ctx, 2.6)
    ctx.fillText(SLOT_LABEL[it.slot].toUpperCase(), rx, y)
    spaced(ctx, 0)
    y += 30
    ctx.fillStyle = INK
    // Shrink long names until they fit beside the price rather than cutting words off.
    let size = 22
    do ctx.font = `600 ${size}px ${SANS}`; while (ctx.measureText(it.p.name).width > rw - 84 && --size > 15)
    ctx.fillText(it.p.name, rx, y, rw - 84)
    ctx.textAlign = 'right'
    ctx.font = `500 20px ${SANS}`
    ctx.fillText(money(it.p.price), rx + rw, y)
    ctx.textAlign = 'left'
    y += 28
    // swatch + colour + size
    ctx.beginPath()
    ctx.arc(rx + 7, y - 6, 7, 0, Math.PI * 2)
    ctx.fillStyle = it.color.hex
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'
    ctx.stroke()
    ctx.fillStyle = MUTED
    ctx.font = `400 17px ${SANS}`
    ctx.fillText(`${it.color.name}  ·  ${it.p.measure === 'none' ? SHOE_SIZES[it.w.size] : `Size ${it.w.size}`}`, rx + 24, y)
    y += 46
  }
  if (!items.length) {
    ctx.fillStyle = MUTED
    ctx.font = `400 18px ${SANS}`
    ctx.fillText('No pieces in this look.', rx, y)
  }

  // Footer
  const fy = iy + ih + 64
  ctx.fillStyle = INK
  ctx.fillRect(80, fy, W - 160, 1.5)
  ctx.font = `600 13px ${SANS}`
  spaced(ctx, 3)
  ctx.fillStyle = MUTED
  ctx.fillText(`${items.length} ${items.length === 1 ? 'PIECE' : 'PIECES'}`, 80, fy + 52)
  ctx.textAlign = 'right'
  ctx.fillText('TOTAL', W - 80, fy + 52)
  ctx.textAlign = 'left'
  spaced(ctx, 0)
  ctx.fillStyle = INK
  ctx.font = `40px ${SERIF}`
  ctx.fillText('Your style. Your proportions. Your world.', 80, fy + 120)
  ctx.textAlign = 'right'
  ctx.font = `600 40px ${SANS}`
  ctx.fillText(money(outfitTotal(look.outfit)), W - 80, fy + 118)
  ctx.textAlign = 'left'
  ctx.fillStyle = MUTED
  ctx.font = `400 15px ${SANS}`
  ctx.fillText('Rendered in the FORMA 3D studio. A demo store: nothing here is for sale.', 80, H - 72)

  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('PNG encoding failed'))), 'image/png'))
}
