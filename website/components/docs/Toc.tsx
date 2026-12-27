import { useEffect, useState } from 'react'

export interface Heading {
  id: string
  text: string
  depth: number
}

export default function Toc({ headings }: { headings: Heading[] }) {
  const [active, setActive] = useState('')
  useEffect(() => {
    const update = () => {
      const seen = headings.flatMap(({ id }) => {
        const box = document.getElementById(id)?.getClientRects()[0]
        return box ? [{ id, top: box.top }] : []
      })
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4
      setActive((atEnd ? seen : seen.filter(({ top }) => top < 120)).at(-1)?.id ?? '')
    }
    addEventListener('scroll', update, { passive: true })
    const size = new ResizeObserver(update)
    size.observe(document.body)
    return () => {
      removeEventListener('scroll', update)
      size.disconnect()
    }
  }, [headings])
  return (
    <ul className="toc">
      {headings.map(({ id, text, depth }) => (
        <li key={id} className={depth > 2 ? 'ps-3' : undefined}>
          <a href={`#${id}`} aria-current={active === id ? 'location' : undefined}>{text}</a>
        </li>
      ))}
    </ul>
  )
}
