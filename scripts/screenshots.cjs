/**
 * Plays the built app in a browser, checks the layout, and saves screenshots.
 * Needs Playwright with Chromium installed. Run: npm run build && npm run screenshots [folder]
 */
const { chromium } = require('playwright')
const { spawn } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const path = require('node:path')

const out = path.resolve(process.argv[2] ?? 'screenshots')
const PORT = 4183
const content = require('../src/generated/content.json')
const SIZES = {
  'ipad-landscape': { width: 1180, height: 820, touch: true },
  'ipad-small-landscape': { width: 1024, height: 768, touch: true },
  'ipad-portrait': { width: 820, height: 1180, touch: true },
  iphone: { width: 390, height: 844, touch: true, mobile: true },
  desktop: { width: 1440, height: 900 },
}
const problems = []

async function play(browser, name, size) {
  const landscape = size.width > size.height
  const page = await (await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 2, hasTouch: !!size.touch, isMobile: !!size.mobile })).newPage()
  const shot = (label) => page.waitForTimeout(230).then(() => page.screenshot({ path: `${out}/${name}-${label}.png` }))
  const say = (where, what) => problems.push(`${name} ${where}: ${what}`)
  page.on('pageerror', (e) => say('page', e.message))
  page.on('console', (m) => m.type() === 'error' && say('console', m.text()))
  await page.goto(`http://localhost:${PORT}/`)
  await shot('home')
  let scrolls = 0
  const seen = new Set()
  const sets = landscape ? 2 : 1
  for (let set = 0; set < sets; set++) {
    await page.locator('.hello .primary').click()
    for (let i = 0; i < 10; i++) {
      const id = await page.evaluate(async () => {
        const text = [document.querySelector('.panel h1').textContent, document.querySelector('.talk')?.textContent, [...document.querySelectorAll('.hole .card')].map((c) => c.getAttribute('aria-label')).join()].join('|')
        return text
      })
      seen.add(id)
      const where = `exercise ${set * 10 + i + 1}`
      const layout = () => page.evaluate(() => {
        const out = []
        const inside = (e) => { const r = e.getBoundingClientRect(); return r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 }
        for (const b of document.querySelectorAll('.option, .chip, footer button')) if (!inside(b)) out.push(`"${b.textContent}" is off screen`)
        for (const b of document.querySelectorAll('.option, .chip, footer button, .quiet')) if (b.getBoundingClientRect().height < 43.5) out.push(`"${b.textContent}" is too small to tap`)
        const boxes = [...document.querySelectorAll('.plate, .hole .card, .board .card, .pot, .bet')].map((e) => [e.className + ' ' + e.textContent, e.getBoundingClientRect(), e])
        for (let i = 0; i < boxes.length; i++) for (let j = 0; j < i; j++) {
          const [a, r, ea] = boxes[i], [b, s, eb] = boxes[j]
          if (ea.closest('.you') && eb.closest('.you')) continue
          const w = Math.min(r.right, s.right) - Math.max(r.left, s.left), h = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top)
          if (w > 2 && h > 2) out.push(`"${a}" overlaps "${b}"`)
        }
        if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways')
        return out
      })
      if (landscape) for (const p of await layout()) say(where, p)
      else for (const p of (await layout()).filter((x) => !x.includes('off screen'))) say(where, p)
      const board = await page.locator('.board').count()
      if (i === 1 && set === 0) await shot('question')
      if (board && !(await page.evaluate(() => window.__b))) { await page.evaluate(() => { window.__b = 1 }); await shot('board') }
      const n = await page.locator('.option').count()
      await page.locator('.option').nth(i % n).click()
      if (i % 2) await page.locator('.chip').nth(i % 3).click()
      if (i === 1 && set === 0) await shot('chosen')
      await page.locator('footer .primary').click()
      if (landscape) for (const p of await layout()) say(where + ' answer', p)
      const over = await page.evaluate(() => { const b = document.querySelector('.answer'); return b.scrollHeight - b.clientHeight })
      if (landscape && over > 1) { scrolls++; if (process.env.VERBOSE) console.log(name, where, 'text overflows by', over) }
      if (set === 0 && i < 4) await shot(`answer-${i + 1}`)
      if (i === 1 && set === 0) {
        await page.locator('.answer .term').first().click(); await shot('definition'); await page.keyboard.press('Escape')
        await page.locator('.extras .quiet').first().click(); await shot('confidence'); await page.locator('.pop-close').click()
        await page.getByText('I disagree').click(); await page.locator('textarea').fill('Test comment'); await shot('disagree')
        await page.getByText('Save comment').click(); await page.getByText('Saved to your list').waitFor()
      }
      await page.locator('footer .primary').click()
    }
    if (await page.locator('.lecture').count() === 0) say('set', 'no lecture after ten exercises')
    await shot(`lecture-${set + 1}`)
    await page.locator('.lecture-check .option').first().click()
    if (set === 0) { await page.locator('.lecture-check').scrollIntoViewIfNeeded(); await page.evaluate(() => scrollTo(0, 1e6)); await shot('lecture-check') }
    await page.getByText('Finish this set').click()
  }
  await page.reload()
  const tried = await page.locator('.unit-state').allTextContents()
  if (landscape && seen.size !== content.exercises.length) say('selection', `${seen.size} different exercises in two sets`)
  if (landscape && !tried.includes('5 of 5 tried')) say('storage', `progress was lost: ${tried.slice(0, 4)}`)
  await page.getByText('Settings').click()
  if (!(await page.getByText('1 saved').count())) say('settings', 'the disagreement was not kept')
  await shot('settings')
  await page.context().close()
  console.log(`${name}: ${sets * 10} exercises played, ${landscape ? `${scrolls} explanations need scrolling` : 'done'}`)
}

;(async () => {
  mkdirSync(out, { recursive: true })
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: path.join(__dirname, '..'), detached: true })
  try {
    await new Promise((ok, no) => { server.stdout.on('data', (d) => String(d).includes('localhost') && ok()); server.on('exit', () => no(new Error('The preview server stopped'))) })
    const browser = await chromium.launch()
    await Promise.all(Object.entries(SIZES).map(([n, s]) => play(browser, n, s).catch((e) => problems.push(`${n}: ${e.message}`))))
    await browser.close()
  } finally { process.kill(-server.pid) }
  if (problems.length) { console.error(`${problems.length} problem(s):\n${[...new Set(problems)].slice(0, 60).join('\n')}`); process.exitCode = 1 } else console.log('No layout problems')
})()
