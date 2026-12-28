import { defineHandler, defineHead } from 'void'
import data, { type Rule } from 'virtual:site-data'
import { pages } from '../../content/rules.mjs'
import { exampleFor } from '../../content/rule-examples.mjs'

const examples: Record<string, { bad: string; good: string; file: string }> = pages
type Frame = { text: string; note: string }
interface Preview {
  term: string
  termName: string
  context: string
  before: Frame
  after: Frame
  file: string
  bad: string
  good: string
}

function preview(id: string): Preview {
  const { bad, good, file } = examples[id]
  return { ...exampleFor(id), bad, good, file }
}

const rules = data.families.flatMap((family) => family.rules.map((rule) => ({ rule, group: { id: family.id, name: family.name } })))

export interface Props {
  example: Preview
  rule: Rule
  group: { id: string; name: string }
  version: string
}

export const getPrerenderPaths = async () => rules.map(({ rule }) => ({ id: rule.id }))

export const loader = defineHandler<Props>((c) => ({ ...rules.find(({ rule }) => rule.id === c.req.param('id'))!, example: preview(c.req.param('id')!), version: data.version }))

export const head = defineHead<Props>((_, { rule }) => ({ title: `${rule.title} (${rule.id})`, meta: [{ name: 'description', content: rule.why }] }))
