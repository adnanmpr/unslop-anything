import { defineHandler, defineHead } from 'void'
import data, { type Rule } from 'virtual:site-data'

const rules = data.families.flatMap((family) => family.rules.map((rule) => ({ rule, group: { id: family.id, name: family.name } })))

export interface Props {
  rule: Rule
  group: { id: string; name: string }
  version: string
}

export const getPrerenderPaths = async () => rules.map(({ rule }) => ({ id: rule.id }))

export const loader = defineHandler<Props>((c) => ({ ...rules.find(({ rule }) => rule.id === c.req.param('id'))!, version: data.version }))

export const head = defineHead<Props>((_, { rule }) => ({ title: `${rule.title} (${rule.id})`, meta: [{ name: 'description', content: rule.why }] }))
