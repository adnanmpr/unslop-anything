import type { Screen } from 'virtual:site-data'
import { useEffect, useState } from 'react'

const SIZE = { width: 400, height: 576 }
const file = (id: string, kind: 'before' | 'after') => `/img/screens/${id}-${kind}.avif`

export default function Screens({ screens, next }: { screens: Screen[]; next: string[] }) {
  const [id, setId] = useState(screens[0].id)
  const screen = screens.find((item) => item.id === id) ?? screens[0]
  const total = screen.before.reduce((sum, { count }) => sum + count, 0)

  useEffect(() => {
    for (const item of screens.slice(1)) for (const kind of ['before', 'after'] as const) new Image().src = file(item.id, kind)
  }, [screens])

  return (
    <div>
      <div role="group" aria-label="Pick a screen" className="grid gap-2 min-[20rem]:grid-cols-2 sm:flex">
        {screens.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === id} onClick={() => setId(item.id)} className="choice">
            {item.label}
          </button>
        ))}
      </div>
      <div className="mt-8 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] lg:gap-x-12">
        <figure className="min-w-0">
          <figcaption className="mb-3 font-semibold">Before</figcaption>
          <img key={`${id}-before`} src={file(id, 'before')} alt={`${screen.plate}, as an AI agent often draws it`} {...SIZE} className="shot" />
        </figure>
        <figure className="min-w-0">
          <figcaption className="mb-3 font-semibold">After</figcaption>
          <img key={`${id}-after`} src={file(id, 'after')} alt={`${screen.plate}, treated`} {...SIZE} className="shot" />
        </figure>
        <div className="sm:col-span-2 lg:col-span-1">
          <h3 className="mb-3 font-semibold">{total} findings before, none after</h3>
          <ul aria-live="polite" className="border-t border-line sm:grid sm:grid-cols-2 sm:gap-x-8 lg:block">
            {screen.before.map(({ rule, title, count }) => (
              <li key={rule} className="row flex min-h-11 items-center gap-x-3 border-b border-line py-2">
                <a href={`/rules/${rule}/`} className="finding row-link">{title}</a>
                {next.includes(rule) && <span className="tag">Next release</span>}
                {count > 1 && <span className="ms-auto shrink-0 text-sm text-muted">{count} times</span>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
