const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright-core')

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  for (const [name, width, height, scale] of [['day', 2880, 900, 1], ['night', 2880, 900, 1], ['day-phone', 800, 1500, 1.25], ['night-phone', 800, 1500, 1.25], ['man', 1024, 1024, 1.2]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${readFileSync(join(__dirname, 'out', `${name}.svg`), 'utf8')}`)
    await page.screenshot({ path: join(__dirname, 'out', `${name}.png`), omitBackground: true })
    await page.close()
  }
  const data = (path, type) => `data:${type};base64,${readFileSync(join(__dirname, path)).toString('base64')}`
  const card = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await card.setContent(`<style>
@font-face { font-family: Archivo; src: url(${data('../public/fonts/archivo.woff2', 'font/woff2')}); font-weight: 100 900; }
body { margin: 0; width: 1200px; height: 630px; position: relative; overflow: hidden; font-family: Archivo; color: #14285f; background: url(${data('out/day.png', 'image/png')}) -1080px -270px; }
h1 { position: absolute; left: 64px; top: 150px; margin: 0; font-size: 84px; line-height: .99; font-weight: 900; letter-spacing: -.022em; filter: url(#paint); }
p { position: absolute; left: 64px; bottom: 56px; margin: 0; font-size: 30px; font-weight: 700; }
img { position: absolute; right: -44px; bottom: -8px; height: 612px; }
</style>${/<svg class="filters"[\s\S]*?<\/svg>/.exec(readFileSync(join(__dirname, '../lib/layout.mjs'), 'utf8'))[0]}
<h1>Your app<br>looks AI&#8209;<br>generated.</h1><p>unslop-anything.dev</p><img src="${data('out/man.png', 'image/png')}">`)
  await card.evaluate(() => document.fonts.ready)
  await card.screenshot({ path: join(__dirname, 'out', 'card.png') })
  await browser.close()
})()
