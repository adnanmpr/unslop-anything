import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { plain } from '../../lib/plain'
import { CloseIcon, SearchIcon } from './icons'

interface Entry {
  path: string
  title: string
  description: string
  headings: { id: string; text: string }[]
  body: string
}
interface Hit {
  path: string
  title: string
  page: string
  text: string
  score: number
}

let index: Promise<Entry[]> | undefined
function load() {
  index ??= fetch('/search-index.json').then(async (response) => {
    if (!response.ok) throw new Error('No search index')
    return (await response.json()) as Entry[]
  })
  index.catch(() => (index = undefined))
  return index
}

function search(entries: Entry[], query: string): Hit[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const hits: Hit[] = []
  for (const entry of entries) {
    const title = plain(entry.title)
    const body = plain(entry.body)
    const about = plain(entry.description)
    if (!words.every((word) => title.includes(word) || about.includes(word) || body.includes(word))) continue
    let score = 0
    for (const word of words) {
      if (title.includes(word)) score += title.startsWith(word) ? 12 : 8
      if (about.includes(word)) score += 3
      score += Math.min(5, body.split(word).length - 1) / 2
    }
    hits.push({ path: entry.path, title: entry.title, page: '', text: entry.description, score })
    const heading = entry.headings.find(({ text }) => words.every((word) => plain(text).includes(word)))
    if (heading) hits.push({ path: `${entry.path}#${heading.id}`, title: heading.text, page: entry.title, text: '', score: score + 4 })
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 10)
}

export default function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const hits = useMemo(() => search(entries, query), [entries, query])

  useEffect(() => {
    if (!open) return
    const before = document.activeElement
    const overflow = document.body.style.overflow
    const modal = dialog.current
    let gone = false
    document.body.style.overflow = 'hidden'
    modal?.showModal()
    input.current?.focus()
    load().then(
      (found) => {
        if (gone) return
        setEntries(found)
        setState('ready')
      },
      () => !gone && setState('failed'),
    )
    return () => {
      gone = true
      modal?.close()
      document.body.style.overflow = overflow
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [open])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active, hits])

  if (!open) return null

  const note = state === 'failed' ? 'The search could not load. Check your connection and open it again.' : state === 'loading' ? 'Loading the pages' : query.trim() ? 'No page has all of these words.' : 'Type a word, such as “contrast” or “install”.'

  return createPortal(
    <dialog
      ref={dialog}
      aria-label="Search"
      onCancel={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="search"
    >
      <div>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 start-5 flex items-center"><SearchIcon /></span>
          <input
            ref={input}
            role="combobox"
            aria-label="Search the docs and the rules"
            aria-autocomplete="list"
            aria-controls="search-hits"
            aria-expanded={hits.length > 0}
            aria-activedescendant={hits[active] ? `hit-${active}` : undefined}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || !hits.length) return
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                setActive((now) => Math.min(Math.max(now + (event.key === 'ArrowDown' ? 1 : -1), 0), hits.length - 1))
              } else if (event.key === 'Enter') {
                event.preventDefault()
                dialog.current?.querySelector<HTMLAnchorElement>('[aria-selected="true"]')?.click()
              }
            }}
            autoComplete="off"
            spellCheck={false}
            className="search-input"
          />
          <button type="button" onClick={onClose} aria-label="Close the search" className="icon-button absolute end-2 top-1.5">
            <CloseIcon />
          </button>
        </div>
        {!hits.length && <p role="status" className="px-5 py-6 text-muted">{note}</p>}
        <ul id="search-hits" role="listbox" aria-label="Results" className="hits">
          {hits.map((hit, i) => (
            <li key={hit.path} role="none">
              <a id={`hit-${i}`} role="option" aria-selected={i === active} tabIndex={-1} href={hit.path} onClick={onClose} onMouseEnter={() => setActive(i)} className="hit">
                <span className="font-semibold">{hit.title}</span>
                {hit.page && <span className="text-muted">{` in ${hit.page}`}</span>}
                {hit.text && <span className="line-clamp-2 text-sm text-muted">{hit.text}</span>}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </dialog>,
    document.body,
  )
}
