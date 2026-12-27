import data from 'virtual:site-data'
import { docsNav, type NavItem } from '../../lib/nav'
import { EDIT, REPO } from '../../lib/site'
import Contents from './Contents'
import Pager from './Pager'
import { DocsSidebar, RulesSidebar } from './Sidebar'
import type { Heading } from './Toc'

interface Props {
  path: string
  headings: Heading[]
  toc: React.ReactNode
  source?: string
  title?: string
  lead?: string
  children: React.ReactNode
}

const ruleItems: NavItem[] = data.families.flatMap((family) => family.rules.map(({ title, path }) => ({ title, path })))
const docItems = docsNav.flatMap((group) => group.items)

function crumbs(path: string): NavItem[] {
  if (path === '/start/') return [{ title: 'Pricing', path: '/pricing/' }]
  const family = data.families.find((group) => group.rules.some((rule) => rule.path === path))
  if (family) return [{ title: 'Rules', path: '/rules/' }, { title: family.name, path: `/rules/#${family.id}` }]
  const group = docsNav.find((item) => item.items.some((page) => page.path === path))
  return [{ title: 'Docs', path: '/docs/' }, ...(group ? [{ title: group.title, path: '' }] : [])]
}

export default function Shell({ path, headings, toc, source, title, lead, children }: Props) {
  const rule = /^\/rules\/./.test(path)
  const help = source ? { href: `${EDIT}/${source}`, text: 'Edit this page' } : rule ? { href: `${REPO}/issues/new/choose`, text: 'Report a wrong finding' } : null
  return (
    <div className="wrap flex">
      <aside className="hidden w-60 shrink-0 border-e border-line lg:block">{rule ? <RulesSidebar path={path} /> : <DocsSidebar path={path} />}</aside>
      <div className="min-w-0 flex-1 pt-8 pb-20 lg:ps-12 xl:pe-12">
        <div className="max-w-[46rem]">
          {path !== '/docs/' && (
            <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted">
              <ol className="flex flex-wrap gap-x-2">
                {crumbs(path).map((item) => (
                  <li key={item.title} className="crumb">{item.path ? <a href={item.path} className="quiet-link">{item.title}</a> : item.title}</li>
                ))}
              </ol>
            </nav>
          )}
          <main id="main-content" tabIndex={-1} className="void-md">
            {title && <h1>{title}</h1>}
            {lead && <p className="lead">{lead}</p>}
            {title && <Contents headings={headings} />}
            {children}
            {help && <p className="mt-8! xl:hidden" data-agent="skip"><a href={help.href} className="quiet-link tap">{help.text}</a></p>}
          </main>
          <Pager items={rule ? ruleItems : docItems} path={path} />
        </div>
      </div>
      <aside aria-label="On this page" className="hidden w-52 shrink-0 xl:block">
        <div className="sticky top-16 max-h-[calc(100dvh-4rem)] overflow-y-auto pt-8 pb-8">
          {headings.length > 0 && (
            <div className="toc-aside">
              <p className="mb-3 text-sm font-semibold">On this page</p>
              {toc}
            </div>
          )}
          {help && <p className="mt-6 text-sm"><a href={help.href} className="quiet-link">{help.text}</a></p>}
        </div>
      </aside>
    </div>
  )
}
