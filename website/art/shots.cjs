const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright-core')

const examples = join(__dirname, '..', '..', 'docs', 'examples', 'opus-5.5')

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  for (const [id, width, height, scale] of [['zones', 412, 915, 2], ['plant', 390, 844, 2], ['dockline', 1440, 900, 1], ['bakery', 1440, 900, 1]]) {
    for (const kind of ['before', 'after']) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: 'light', reducedMotion: 'reduce' })
      await page.clock.setFixedTime(new Date('2026-12-11T10:42:00'))
      await page.goto(pathToFileURL(join(examples, id, 'run1', `${kind}.html`)).href)
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(__dirname, 'out', `${id}-${kind}.png`) })
      await page.close()
    }
  }
  await browser.close()
})()
