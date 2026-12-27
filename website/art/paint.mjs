import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const out = new URL('./out/', import.meta.url)
mkdirSync(out, { recursive: true })

const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const filters = (relief) => `<filter id="relief" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.4 0.16" numOctaves="2" seed="5" result="t"/><feDiffuseLighting in="t" lighting-color="#fff" surfaceScale="${relief}" result="l"><feDistantLight azimuth="235" elevation="58"/></feDiffuseLighting><feComposite in="SourceGraphic" in2="l" operator="arithmetic" k1="1.2" k2="0" k3="0" k4="0"/></filter><filter id="wobble" x="-1%" y="-1%" width="102%" height="102%"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="7"/></filter>`

function field({ w, h, seed, ground, colors, swirls, relief, busy }) {
  const r = random(seed)
  const flow = (x, y) => {
    let vx = 1
    let vy = 0.3 * Math.sin(x / 210 + y / 160) + 0.16 * Math.sin(x / 90 - y / 120)
    for (const s of swirls) {
      const dx = x - s.x
      const dy = y - s.y
      const d = Math.hypot(dx, dy) || 1
      const k = s.pull * Math.exp(-((Math.max(0, d - s.r) / s.fade) ** 2))
      vx = vx * (1 - k) - (dy / d) * k
      vy = vy * (1 - k) + (dx / d) * k
    }
    const n = Math.hypot(vx, vy) || 1
    return [vx / n, vy / n]
  }
  const starts = []
  for (let y = -30; y < h + 30; y += 18.6) for (let x = -60; x < w + 30; x += 57) starts.push([x + r() * 60, y + (r() - 0.5) * 27])
  starts.sort(() => r() - 0.5)
  const strokes = starts.map(([x0, y0]) => {
    let x = x0
    let y = y0
    const points = [[x, y]]
    for (let i = 0, n = 4 + Math.round(r() * 6); i < n; i++) {
      const [a, b] = flow(x, y)
      x += a * 11
      y += b * 11
      points.push([x, y])
    }
    let d = `M${points[0].map((v) => v.toFixed(1))}`
    for (let i = 1; i < points.length - 1; i++) {
      const [px, py] = points[i]
      d += `Q${px.toFixed(1)},${py.toFixed(1)} ${((px + points[i + 1][0]) / 2).toFixed(1)},${((py + points[i + 1][1]) / 2).toFixed(1)}`
    }
    const list = r() < busy(x0, y0) ? colors.loud : colors.quiet
    return `<path d="${d}" stroke="${list[Math.floor(r() * list.length)]}" stroke-width="${(10 + r() * 6).toFixed(1)}"/>`
  })
  const rect = `<rect width="${w}" height="${h}" fill="${ground}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>${filters(relief)}</defs>${rect}<g filter="url(#relief)"><g filter="url(#wobble)" fill="none" stroke-linecap="round">${rect}${strokes.join('')}</g></g></svg>`
}

const day = {
  seed: 7, ground: '#EDB53D', relief: 1.1,
  colors: {
    loud: ['#F7D272', '#F2BE48', '#EDB237', '#D09324', '#E4A82C', '#F7D272', '#DB9F2A'],
    quiet: ['#F3C250', '#F0BA43', '#EDB237', '#F2BE48', '#EAAE36', '#F4C75B'],
  },
}
const paint = (name, options) => writeFileSync(new URL(`${name}.svg`, out), field(options))

const wide = { w: 2880, h: 900, busy: (x) => (x < 1200 ? Math.max(0.05, Math.min(1, (640 - x) / 500)) : Math.min(1, (x - 1200) / 380 + 0.05)) }
const face = { x: 1775, y: 600, r: 430, fade: 260, pull: 0.96 }
paint('day', { ...wide, ...day, swirls: [face] })

const tall = { w: 800, h: 1500, busy: (x, y) => Math.max(0.04, Math.min(1, (y - 1080) / 90)) }
const head = { x: 400, y: 1330, r: 330, fade: 190, pull: 0.96 }
paint('day-phone', { ...tall, ...day, swirls: [head] })

const logo = readFileSync(new URL('../../docs/logo.svg', import.meta.url), 'utf8')
const body = logo.indexOf('</defs>') + 7
let n = 0
const room = logo.slice(0, body).replace('<filter id="relief" x="0" y="0" width="100%" height="100%">', '<filter id="relief" x="-4%" y="-4%" width="108%" height="108%">')
writeFileSync(new URL('man.svg', out), room + logo.slice(body).replace(/<(?!\/)(\w+)[^>]*?(\/?)>/g, (tag, name, closed) => {
  n++
  if (name === 'g') return tag
  return n === 1 || n === 457 || (n >= 4 && n <= 82 && closed) || /d="M(372|603|765|790),/.test(tag) ? '' : tag
}))
