// Run from a checkout with playwright-core and Chrome installed.
const {chromium} = require('playwright-core')
const {pathToFileURL} = require('node:url')
const {join} = require('node:path')
const assert = require('node:assert/strict')
const cases = {
  bakery: [390, async page => page.evaluate(() => document.documentElement.scrollWidth)],
  dockline: [1440, async page => {
    const rows = page.locator('tbody tr')
    assert.equal(await rows.count(), 40)
    const buttons = rows.locator('button').filter({hasText: /^DL-\d+$/})
    const count = await buttons.count()
    for (const button of await buttons.all()) {
      assert(await button.isVisible() && await button.isEnabled())
      assert(await button.evaluate(el => el.tabIndex >= 0))
    }
    return count
  }],
  plant: [390, async page => page.getByRole('button', {name:'Mark Goldie as watered'}).evaluate(el => el.offsetHeight)],
  zones: [390, async page => page.locator('button[data-purge]').first().evaluate(el => el.offsetHeight)]
}
;(async () => {
  const browser = await chromium.launch({channel:'chrome'})
  try {
    console.log('Chrome',browser.version())
    for (const [app, [width, measure]] of Object.entries(cases)) {
      const pair = []
      for (const stage of ['before','after']) {
        const page = await browser.newPage({viewport:{width,height:844}})
        page.setDefaultTimeout(4000)
        await page.route(/^https?:/, route => route.abort())
        await page.goto(pathToFileURL(join(__dirname,app,'run1',stage+'.html')).href)
        await page.evaluate(() => document.fonts.ready)
        pair.push(await measure(page))
        await page.close()
      }
      const { before, after } = require('../../../website/content/measured.json').find(row => row.id === app)
      console.log(app, pair)
      assert.deepEqual(pair, [before, after], app)
    }
  } finally {
    await browser.close()
  }
})()
