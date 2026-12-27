import { defineHead } from 'void'
import { check, clean } from '../content/pricing.mjs'

export const head = defineHead(() => ({
  title: 'Pricing',
  meta: [{ name: 'description', content: `The skill is free. A Deep Clean of your whole app costs $${clean.pack.price} for ${clean.runs} runs or $${clean.monthly.price} a month, and an hour with the person who made it costs $${check.now}.` }],
}))
