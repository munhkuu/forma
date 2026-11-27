// Headless smoke test of the production build (dist/): the shop, a product page, the fitting room with every
// garment removed on both bodies (every camera view), the lookbook and the demo checkout. Fails on console errors,
// on any input field in the checkout, and on an outfit that isn't empty after removing everything. Screenshots go
// to smoke-out/ (or SMOKE_OUT) to be looked at.
//
//   npm run build && npm run smoke            (CHROME=/path/to/chrome to pick the browser)
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const OUT = process.env.SMOKE_OUT ?? 'smoke-out'
const PORT = 4179
const URL = `http://localhost:${PORT}/`
const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome'
mkdirSync(OUT, { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
const failures = []
const fail = msg => { failures.push(msg); console.error('FAIL', msg) }

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(URL)).ok) return } catch { /* not up yet */ }
    await sleep(500)
  }
  throw new Error('vite preview did not start')
}

/** Waits until the 3D stage has an avatar and has had time to draw it (software GL is slow). */
async function settle(page, ms = 4000) {
  // software GL blocks the page's main thread while it dresses the avatar: wait generously, and for the canvas to
  // exist rather than for a visibility check that needs the page to answer
  await page.waitForSelector('.stage canvas', { state: 'attached', timeout: 300_000 })
  await page.waitForFunction(() => !document.querySelector('.stage-loading'), null, { timeout: 300_000, polling: 1000 })
  await sleep(ms)
}

async function main() {
  await waitForServer()
  // a fresh browser per page: with software GL, a second page in the same browser could hang for minutes
  const launch = () => chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
  })
  const shot = async (page, name) => { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name) }
  const newPage = async (width, height, state) => {
    const browser = await launch()
    const ctx = await browser.newContext({ viewport: { width, height } })
    if (state) await ctx.addInitScript(s => localStorage.setItem('forma-store-v2', s), JSON.stringify({ state, version: 3 }))
    const page = await ctx.newPage()
    page.on('console', m => { if (m.type() === 'error' && !/Failed to fetch|WebGL|GPU stall/.test(m.text())) fail('console: ' + m.text()) })
    page.on('pageerror', e => fail('page error: ' + e.message))
    return page
  }

  // the shop and a product page
  {
    const page = await newPage(1400, 900)
    await page.goto(URL)
    await page.waitForSelector('.demo-banner')
    if (!/nothing is sold/i.test(await page.textContent('.demo-banner'))) fail('demo banner text')
    await sleep(3000)
    await shot(page, 'shop')
    await page.goto(URL + '#/product/essential-tee')
    await settle(page)
    await shot(page, 'product')
    await page.context().browser().close()
  }

  // the fitting room, both bodies, everything removed; URL switches that used to strip the avatar are ignored
  for (const sex of ['female', 'male']) {
    for (const width of [1400, 360]) {
      const page = await newPage(width, width > 400 ? 900 : 780, { body: { sex, height: sex === 'male' ? 180 : 168 } })
      await page.goto(URL + '?hide=under_bra,under_briefs,body&xray&bare&nude&nomn&morph=nipples:1#/fitting-room')
      await settle(page)
      for (let i = 0; i < 12; i++) {
        const btn = page.locator('.outfit-panel button.link', { hasText: 'Remove' }).first()
        if (!(await btn.count())) break
        await btn.click()
        await sleep(300)
      }
      const outfit = await page.evaluate(() => JSON.parse(localStorage.getItem('forma-store-v2') ?? '{}').state?.outfit)
      if (outfit && Object.keys(outfit).length) fail(`${sex}: outfit not empty after removing everything: ${JSON.stringify(outfit)}`)
      await page.evaluate(() => scrollTo(0, 0))
      await settle(page)
      const tag = `${sex}-${width}`
      await shot(page, `fitting-${tag}-removed`)
      if (width > 400) {
        for (const view of ['Upper body', 'Lower body']) {
          await page.locator('.toolbar button', { hasText: view }).click()
          await sleep(2500)
          await shot(page, `fitting-${tag}-${view.replace(' ', '-').toLowerCase()}`)
        }
        await page.locator('.toolbar button', { hasText: 'Full body' }).click()
        await page.locator('.toolbar button', { hasText: 'Back' }).click()
        await sleep(2500)
        await shot(page, `fitting-${tag}-back`)
      }
      await page.context().browser().close()
    }
  }

  // the lookbook and the demo checkout (no input fields at all)
  {
    const cart = [{ key: 'essential-tee|Chalk|M', productId: 'essential-tee', color: 'Chalk', size: 'M', qty: 1 }]
    const page = await newPage(1400, 900, { cart })
    await page.goto(URL + '#/lookbook')
    await sleep(2000)
    await shot(page, 'lookbook')
    await page.goto(URL + '#/checkout')
    await page.waitForSelector('.checkout-form')
    const inputs = await page.locator('.checkout input, .checkout select, .checkout textarea').count()
    if (inputs) fail(`checkout has ${inputs} input fields`)
    if (!/nothing is sold/i.test(await page.textContent('.checkout'))) fail('checkout demo notice')
    await shot(page, 'checkout')
    await page.locator('.checkout-form button[type=submit]').click()
    await page.waitForSelector('.done')
    await shot(page, 'checkout-done')
    await page.context().browser().close()
  }
}

try {
  await main()
} catch (e) {
  fail(String(e?.stack ?? e))
} finally {
  server.kill()
}
if (failures.length) { console.error(`${failures.length} failure(s)`); process.exit(1) }
console.log('smoke test passed')
