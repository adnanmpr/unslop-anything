const { mkdirSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright-core')

const out = join(__dirname, 'out', 'screens')
mkdirSync(out, { recursive: true })

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  const page = await browser.newPage({ viewport: { width: 400, height: 576 }, deviceScaleFactor: 2, colorScheme: 'light', reducedMotion: 'reduce' })
  for (const id of ['zones', 'plants', 'bakery', 'form']) {
    for (const kind of ['before', 'after']) {
      await page.setContent(readFileSync(join(__dirname, '../content/patients', `${id}.${kind}.html`), 'utf8'))
      await page.screenshot({ path: join(out, `${id}-${kind}.png`) })
    }
  }
  await browser.close()
})()
