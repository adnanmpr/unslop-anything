import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { pages as rulePages, families } from '../content/rules.mjs'

const require = createRequire(import.meta.url)
export const detector = require('../../skills/unslop-anything/scripts/detect.js')
export const version = require('../../package.json').version

export const name = 'Unslop Anything'
export const origin = 'https://unslop-anything.dev'
export const repo = 'https://github.com/erkamyaman/unslop-anything'
export const updated = '2026-12-26'
export const numbers = JSON.parse(readFileSync(new URL('../content/numbers.json', import.meta.url), 'utf8'))

export const rules = detector.rules.map((rule) => {
  const page = rulePages[rule.id]
  if (!page) throw new Error(`content/rules.mjs has no page for ${rule.id}`)
  return { ...rule, ...page, path: `/rules/${rule.id}/`, unreleased: page.after === version }
})
for (const id of Object.keys(rulePages)) if (!rules.some((r) => r.id === id)) throw new Error(`content/rules.mjs describes ${id}, which is not a rule`)

export const released = rules.filter((r) => !r.unreleased)
export const byFamily = Object.entries(families).map(([id, family]) => ({ id, ...family, rules: rules.filter((r) => r.family === id) }))
export const ruleById = Object.fromEntries(rules.map((r) => [r.id, r]))

export const research = JSON.parse(readFileSync(new URL('../../research/results/summary.json', import.meta.url), 'utf8'))
export const share = (store, theme) => Math.round(research.platforms[store].estimates[theme].reference.share * 100)
