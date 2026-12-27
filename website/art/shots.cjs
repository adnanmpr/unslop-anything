const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright-core')

const examples = join(__dirname, '..', '..', 'docs', 'examples', 'opus-5.5')
const wide = { width: 1440, height: 900 }
const shots = [
  ['zones', '', { width: 412, height: 915 }, 2],
  ['plant', '', { width: 390, height: 844 }, 2],
  ['dockline', '', wide, 1],
  ['bakery', '', wide, 1],
  ['dockline', '-phone', wide, 3, { before: { x: 706, y: 142, width: 330, height: 364 }, after: { x: 721, y: 142, width: 330, height: 364 } }],
  ['bakery', '-phone', { width: 390, height: 616 }, 2.5],
]

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  for (const [id, name, viewport, deviceScaleFactor, clip] of shots) {
    for (const kind of ['before', 'after']) {
      const page = await browser.newPage({ viewport, deviceScaleFactor, colorScheme: 'light', reducedMotion: 'reduce' })
      await page.clock.setFixedTime(new Date('2026-12-11T10:42:00'))
      await page.goto(pathToFileURL(join(examples, id, 'run1', `${kind}.html`)).href)
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(__dirname, 'out', `${id}-${kind}${name}.png`), clip: clip?.[kind] })
      await page.close()
    }
  }
  await browser.close()
})()
