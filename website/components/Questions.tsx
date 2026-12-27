import Html from './Html'
import { ChevronIcon } from './site/icons'

export default function Questions({ items }: { items: [string, string][] }) {
  return (
    <div className="border-t border-line">
      {items.map(([question, answer]) => (
        <details key={question} className="group border-b border-line">
          <summary className="flex cursor-pointer items-center justify-between gap-6 py-5 text-lg font-semibold">
            <h3>{question}</h3>
            <span className="shrink-0 transition-transform group-open:rotate-180"><ChevronIcon /></span>
          </summary>
          <Html html={answer} className="max-w-[44rem] pb-6 text-muted" />
        </details>
      ))}
    </div>
  )
}
