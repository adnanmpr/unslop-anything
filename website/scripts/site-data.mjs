import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { pages as rulePages, families } from '../content/rules.mjs'
import { patients, themes } from '../content/data.mjs'
import { clean } from '../content/pricing.mjs'

const require = createRequire(import.meta.url)
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

export const detector = require('../../skills/unslop-anything/scripts/detect.js')
export const version = require('../../package.json').version
export const numbers = JSON.parse(read('../content/numbers.json'))
export const research = JSON.parse(read('../../research/results/summary.json'))

const stackNames = { swift: 'Swift', kotlin: 'Kotlin', dart: 'Dart', js: 'JavaScript and TypeScript', web: 'HTML, Vue, Svelte, Astro and server templates', xml: 'Android XML', css: 'CSS', localized: 'translation files' }
const comments = {
  '.html': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.vue': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.svelte': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.astro': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.xml': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.css': (id) => `/* unslop-anything-ignore ${id} */`,
  '.tsx': (id) => `{/* unslop-anything-ignore ${id} */}`,
}
const listed = new Intl.ListFormat('en')

export const rules = detector.rules.map((rule) => {
  const page = rulePages[rule.id]
  if (!page) throw new Error(`content/rules.mjs has no page for ${rule.id}`)
  return {
    ...rule,
    ...page,
    path: `/rules/${rule.id}/`,
    unreleased: page.after === version,
    where: rule.platforms ? (rule.platforms.includes('universal') ? 'Phone apps, and projects that ship to phone and web' : 'Phone apps') : 'Websites and phone apps',
    files: rule.stacks ? listed.format(rule.stacks.map((stack) => stackNames[stack])) : 'every file type it reads',
    silence: (comments[extname(page.file)] ?? ((id) => `// unslop-anything-ignore ${id}`))(rule.id),
  }
})
for (const id of Object.keys(rulePages)) if (!rules.some((rule) => rule.id === id)) throw new Error(`content/rules.mjs describes ${id}, which is not a rule`)

export const released = rules.filter((rule) => !rule.unreleased)
export const byFamily = Object.entries(families).map(([id, family]) => ({ id, ...family, rules: rules.filter((rule) => rule.family === id) }))

const share = (store, theme) => Math.round(research.platforms[store].estimates[theme].reference.share * 100)
const title = Object.fromEntries(rules.map((rule) => [rule.id, rule.title]))

const findings = (id, kind) => {
  const source = read(`../content/patients/${id}.${kind}.html`)
  const counts = new Map()
  for (const { rule } of detector.scanSource(source, `${id}.html`, { kind: 'web' })) counts.set(rule, (counts.get(rule) ?? 0) + 1)
  return [...counts].map(([rule, count]) => ({ rule, title: title[rule], count }))
}

export const siteData = () => ({
  version,
  numbers,
  released: released.length,
  families: byFamily.map(({ rules: list, ...family }) => ({
    ...family,
    rules: list.map(({ id, title, why, fix, message, severity, path, unreleased, where, files, silence }) => ({ id, title, why, fix, message, severity, path, unreleased, where, files, silence })),
  })),
  screens: patients.map((patient) => ({ ...patient, before: findings(patient.id, 'before'), after: findings(patient.id, 'after') })),
  complaints: themes.map(([id, name, more, home]) => ({ id, name, more, home: !!home, apple: share('apple', id), play: share('play', id) })),
  fixable: { apple: share('apple', 'design_addressable'), play: share('play', 'design_addressable') },
  research: { corpus: research.corpus, platforms: research.platforms, fourStar: research.fourStar, generatedAt: research.generatedAt },
})

export function siteDataPlugin() {
  const id = 'virtual:site-data'
  return {
    name: 'site-data',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load: (key) => (key === `\0${id}` ? `export default ${JSON.stringify(siteData())}` : undefined),
  }
}

const soon = clean.pack.buy ? '' : '> Deep Clean is [not on sale yet](/pricing/#deep-clean), so there are no keys for it.'

export const fill = (text) => text.replaceAll('{{released}}', String(released.length)).replaceAll('{{version}}', version).replaceAll('{{soon}}', soon)

export function placeholders() {
  return {
    name: 'doc-placeholders',
    enforce: 'pre',
    transform: (code, id) => (id.split('?')[0].endsWith('.md') ? { code: fill(code), map: null } : undefined),
  }
}
