import { Fragment, useEffect, useState } from 'react'

export default function CopyCommand({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), 2500)
    return () => clearTimeout(timer)
  }, [state])
  const copy = () => navigator.clipboard.writeText(text).then(() => setState('copied'), () => setState('failed'))
  return (
    <div className="command">
      <code>{text.split(' ').map((word, at) => <Fragment key={word}>{at > 0 && ' '}<span className="whitespace-nowrap">{word}</span></Fragment>)}</code>
      <button type="button" onClick={copy} aria-label={`Copy ${text}`}>
        {state === 'copied' ? 'Copied' : 'Copy'}
      </button>
      <span role="status" className="sr-only">
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy. Select the command and copy it.' : ''}
      </span>
    </div>
  )
}
