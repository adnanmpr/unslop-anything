import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { files } from './lib/agents.mjs'
import { layout } from './lib/layout.mjs'
import { origin, rules } from './lib/site.mjs'
import { search } from './worker/site.mjs'
import { toMarkdown } from './lib/text.mjs'
import about from './pages/about.mjs'
import docs from './pages/docs.mjs'
import examples from './pages/examples.mjs'
import home from './pages/home.mjs'
import missing from './pages/missing.mjs'
import pricing from './pages/pricing.mjs'
import privacy from './pages/privacy.mjs'
import rulePages, { facts } from './pages/rules.mjs'
import study from './pages/study.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const dist = join(here, 'dist')
const write = (path, data) => {
  mkdirSync(dirname(join(dist, path)), { recursive: true })
  writeFileSync(join(dist, path), data)
}

rmSync(dist, { recursive: true, force: true })
cpSync(join(here, 'public'), dist, { recursive: true })
cpSync(join(here, 'assets'), join(dist, 'assets'), { recursive: true })

const detector = readFileSync(join(here, '../skills/unslop-anything/scripts/detect.js'), 'utf8').replace(/^#!.*\n/, '')
write('assets/scan.js', readFileSync(join(here, 'lib/scan-shim.js'), 'utf8').replace('/* detector */', () => detector))

const pages = [...home, ...docs, ...rulePages, ...examples, ...study, ...pricing, ...about, ...privacy].map((page) => ({ ...page, html: layout(page), text: toMarkdown(page.main, origin) }))
for (const page of pages) {
  write(join(page.path, 'index.html'), page.html)
  write(join(page.path, 'index.md'), `---\ntitle: ${JSON.stringify(page.heading)}\ndescription: ${JSON.stringify(page.description)}\nurl: ${origin}${page.path}\nagent:\n  instructions: ${JSON.stringify(search.instructions)}\n  endpoint: ${JSON.stringify(search.endpoint)}\n  method: ${search.method}\n---\n\n${page.text}\n`)
}
write('404.html', layout(missing))

const data = rules.map((rule) => ({
  id: rule.id, title: rule.title, family: rule.family, severity: rule.severity, url: origin + rule.path, why: rule.why, message: rule.message, fix: rule.fix,
  file: rule.file, flagged: rule.bad, better: rule.good, silence: facts(rule).silence, unreleased: rule.unreleased,
}))
for (const [path, content] of Object.entries(files(pages, data))) write(path, content)

const broken = []
const ids = new Map()
const idsOf = (file) => {
  if (!ids.has(file)) ids.set(file, new Set([...readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])))
  return ids.get(file)
}
for (const page of [...pages, { ...missing, html: layout(missing) }]) {
  for (const [, link] of page.html.replace(/<script type="application[\s\S]*?<\/script>/g, '').matchAll(/\s(?:href|src|srcset)="([^"]+)"/g)) {
    for (const part of link.split(/,\s+/)) {
      const url = new URL(part.trim().split(' ')[0], origin + page.path)
      if (url.origin !== origin || [missing.path, '/mcp'].includes(url.pathname)) continue
      const file = join(dist, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '')
      if (!existsSync(file)) broken.push(`${page.path} links to ${url.pathname}, which does not exist`)
      else if (url.hash && !idsOf(file).has(url.hash.slice(1))) broken.push(`${page.path} links to ${url.pathname}${url.hash}, which has no such heading`)
    }
  }
}
for (const key of ['title', 'description']) {
  const seen = new Map()
  for (const page of pages) {
    if (seen.has(page[key])) broken.push(`${page.path} and ${seen.get(page[key])} share a ${key}`)
    seen.set(page[key], page.path)
  }
}
if (broken.length) {
  console.error([...new Set(broken)].join('\n'))
  process.exit(1)
}
console.log(`${pages.length} pages`)
