import pages from '@void/md/pages'
import data from 'virtual:site-data'
import type { Heading } from '../components/docs/Toc'

const h = (id: string, text: string): Heading => ({ id, text, depth: 2 })

export const studyHeadings = [
  h('complaints', 'What low-rated reviews say'),
  h('four-stars', 'What people miss in an app they like'),
  h('method', 'How it was done'),
  h('limits', 'Where it is weak'),
  h('data', 'Check it yourself'),
]
export const ruleHeadings = [h('fix', 'How to fix it'), h('message', 'What the scanner says'), h('keep', 'Keep it on purpose')]

export function headingsOf(path: string): Heading[] {
  if (path === '/study/') return studyHeadings
  if (path === '/rules/') return data.families.map((family) => h(family.id, family.name))
  if (path.startsWith('/rules/')) return ruleHeadings
  const page = pages.find((item) => `${item.path.replace(/\/$/, '')}/` === path)
  return (page?.headings ?? []).filter(({ depth }) => depth === 2).map(({ slug, text, depth }) => ({ id: slug, text, depth }))
}
