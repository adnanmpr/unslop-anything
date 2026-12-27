import data from 'virtual:site-data'
import { docsNav } from '../../lib/nav'
import { ChevronIcon } from '../site/icons'

const current = (path: string, here: string) => (path === here ? 'page' : undefined)

export function DocsSidebar({ path }: { path: string }) {
  return (
    <nav aria-label="Docs" className="sidebar">
      {docsNav.map((group) => (
        <div key={group.title} className="mb-5">
          <h2 className="side-title">{group.title}</h2>
          <ul>
            {group.items.map((item) => (
              <li key={item.path}>
                <a href={item.path} aria-current={current(item.path, path)} className="side-link">{item.title}</a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function RulesSidebar({ path }: { path: string }) {
  return (
    <nav aria-label="Rules" className="sidebar">
      <a href="/rules/" className="side-link mb-3 font-semibold">All rules</a>
      {data.families.map((family) => (
        <details key={family.id} open={family.rules.some((rule) => rule.path === path)} className="group mb-1">
          <summary className="side-link flex items-center justify-between font-semibold">
            {family.name}
            <span className="transition-transform group-open:rotate-180"><ChevronIcon /></span>
          </summary>
          <ul className="mb-3">
            {family.rules.map((rule) => (
              <li key={rule.id}>
                <a href={rule.path} aria-current={current(rule.path, path)} className="side-link">{rule.title}</a>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </nav>
  )
}
