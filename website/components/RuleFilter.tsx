import { useEffect, useRef, useState } from 'react'
import { plain } from '../lib/plain'
import { CloseIcon } from './site/icons'

export default function RuleFilter() {
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    const words = plain(query).split(/\s+/).filter(Boolean)
    let shown = 0
    for (const group of document.querySelectorAll<HTMLElement>('[data-group]')) {
      let left = 0
      for (const item of group.querySelectorAll<HTMLElement>('[data-find]')) {
        item.hidden = !words.every((word) => item.dataset.find!.includes(word))
        if (!item.hidden) left++
      }
      group.hidden = !left
      for (const link of document.querySelectorAll(`.toc a[href="#${group.dataset.group}"]`)) link.parentElement!.hidden = !left
      shown += left
    }
    setCount(words.length ? shown : null)
  }, [query])
  const clear = () => {
    setQuery('')
    input.current?.focus()
  }
  return (
    <div className="filter" data-agent="skip">
      <label htmlFor="filter">Find a rule</label>
      <div className="filter-field">
        <input ref={input} id="filter" type="search" autoComplete="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} />
        {query && (
          <button type="button" onClick={clear} aria-label="Clear the field" className="icon-button">
            <CloseIcon />
          </button>
        )}
      </div>
      <p role="status">{count === null ? '' : count === 0 ? 'No rule matches. Try one word, such as “contrast”.' : `${count} ${count === 1 ? 'rule' : 'rules'}`}</p>
    </div>
  )
}
