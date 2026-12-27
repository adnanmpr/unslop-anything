import type { NavItem } from '../../lib/nav'

export default function Pager({ items, path }: { items: NavItem[]; path: string }) {
  const at = items.findIndex((item) => item.path === path)
  if (at < 0) return null
  const cell = (item: NavItem | undefined, label: string, side: string) =>
    item && (
      <a href={item.path} rel={label === 'Next' ? 'next' : 'prev'} className={`pager-link ${side}`}>
        <span className="text-sm text-muted">{label}</span>
        <span className="font-semibold">{item.title}</span>
      </a>
    )
  return (
    <nav aria-label="Previous and next page" className="mt-14 grid gap-4 border-t border-line pt-8 sm:grid-cols-2">
      {cell(items[at - 1], 'Previous', '')}
      {cell(items[at + 1], 'Next', 'sm:col-start-2 sm:text-end')}
    </nav>
  )
}
