import type { Heading } from './Toc'

export default function Contents({ headings }: { headings: Heading[] }) {
  if (headings.length < 3) return null
  return (
    <details className="toc-inline group" data-agent="skip">
      <summary>On this page</summary>
      <ul className="toc">
        {headings.map(({ id, text }) => <li key={id}><a href={`#${id}`}>{text}</a></li>)}
      </ul>
    </details>
  )
}
