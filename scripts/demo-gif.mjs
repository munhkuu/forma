// Records docs/demo.gif from the production build: the fitting room from the front, side and back in a few clothed looks.
//   npm run build && node scripts/demo-gif.mjs        (needs Chrome and ffmpeg)
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const PORT = 4180
const URL = `http://localhost:${PORT}/#/fitting-room`
const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome'
const w = (productId, color, size = 'M') => ({ productId, color, size })
const LOOKS = [
  { body: { sex: 'female', height: 168 }, outfit: { top: w('essential-tee', 'Chalk', 'S'), bottom: w('straight-jean', 'Indigo', 'S'), shoes: w('court-sneaker', 'White / Green') } },
  { body: { sex: 'female', height: 168, hair: 'bob' }, outfit: { dress: w('satin-slip', 'Champagne'), shoes: w('chelsea-boot', 'Black') } },
  { body: { sex: 'male', height: 180, hair: 'short' }, outfit: { top: w('cloud-hoodie', 'Heather Grey'), bottom: w('wide-trouser', 'Charcoal'), shoes: w('court-sneaker', 'White / Green') } },
  { body: { sex: 'female', height: 168, hair: 'bun' }, outfit: { top: w('merino-crew', 'Oat'), bottom: w('pleated-skirt', 'Black'), shoes: w('chelsea-boot', 'Black') } },
]

const tmp = mkdtempSync(join(tmpdir(), 'forma-gif-'))
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break } catch { /* not up */ } await sleep(500) }
  let n = 0
  for (const look of LOOKS) {
    // a fresh browser per look (software GL: a second page in one browser could hang)
    const browser = await chromium.launch({
      executablePath: CHROME,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
    })
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
    await ctx.addInitScript(s => localStorage.setItem('forma-store-v2', s), JSON.stringify({ state: { ...look, pose: 'relaxed', lighting: 'softbox' }, version: 3 }))
    const page = await ctx.newPage()
    await page.goto(URL)
    await page.waitForSelector('.stage canvas', { state: 'attached', timeout: 300_000 })
    await page.waitForFunction(() => !document.querySelector('.stage-loading'), null, { timeout: 300_000, polling: 1000 })
    await sleep(3000)
    // front, side and back (software GL draws too few frames for a smooth turntable)
    const stage = page.locator('.stage-wrap').first()
    for (const view of ['Front', 'Side', 'Back']) {
      await page.locator('.toolbar button', { hasText: new RegExp(`^${view}$`) }).click()
      await sleep(3500)
      await stage.screenshot({ path: join(tmp, `f${String(n++).padStart(4, '0')}.png`) })
    }
    await browser.close()
    console.log('recorded', look.outfit)
  }
  mkdirSync('docs', { recursive: true })
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1.2', '-i', join(tmp, 'f%04d.png'),
    '-vf', 'scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',
    '-loop', '0', 'docs/demo.gif'], { stdio: 'inherit' })
  console.log('wrote docs/demo.gif')
} finally {
  server.kill()
  if (!process.env.KEEP_FRAMES) rmSync(tmp, { recursive: true, force: true })
  else console.log('frames in', tmp)
}
