import type { Props } from '../pages/rules/[id].server'
import './rule-example.css'

function Screen({ id, text }: { id: string; text: string }) {
  const [first, ...lines] = text.split('\n')
  return (
    <div className="rx-stage" aria-hidden="true">
      <div className="rx-sample" dir={id === 'rtl-physical' ? 'rtl' : undefined} lang={id === 'rtl-physical' ? 'ar' : undefined}>
        {id === 'icon-tile' && <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 17h14l-2-4V9a5 5 0 0 0-10 0v4ZM10 20q2 2 4 0" /></svg>}
        {id === 'default-lucide' && text === 'Delivery by noon' && <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 17H2V5h13v12H8m7-9h4l3 5v4h-2m-5 0h1"/><circle cx="6" cy="17" r="2"/><circle cx="18" cy="17" r="2"/></svg>}
        {id === 'focus-removed' ? <>Cancel <span>Save</span></> :
          id === 'accent-word' && text === 'Bread, reimagined' ? <>Bread, <span>reimagined</span></> :
          id === 'hover-scale' ? text.split('\n').map(line => <span key={line}>{line}</span>) :
          id === 'token-sprawl' ? text.split(/ +/).map((size, i) => <span key={i} style={{borderRadius: size + 'px'}}>{size}</span>) :
          <>{first}{lines.map((line) => <span key={line}>{line}</span>)}</>}
      </div>
    </div>
  )
}

export default function RuleExample({ example, rule }: Pick<Props, 'example' | 'rule'>) {
  return (
    <fieldset id="example" className="rule-example" data-rule={rule.id}>
      <legend>{example.context}</legend>
      <input type="radio" name="example" id="rx-before" defaultChecked aria-controls="rx-problem" aria-describedby="rx-problem-note" />
      <label htmlFor="rx-before">Before</label>
      <input type="radio" name="example" id="rx-after" aria-controls="rx-fix" aria-describedby="rx-fix-note" />
      <label htmlFor="rx-after">After</label>
      {(['before', 'after'] as const).map((key) => {
        const { text, note } = example[key]
        const id = key === 'before' ? 'rx-problem' : 'rx-fix'
        return (
          <div key={id} id={id} className="rx-panel">
            <Screen id={rule.id} text={text} />
            <div id={id + '-note'} className="rx-note">
              {text && <span className="rx-reader">{text}. </span>}{note}
            </div>
          </div>
        )
      })}
      <a href={'/rules/#' + example.term}>{example.termName}</a>
      <details>
        <summary>Compare code in {example.file}</summary>
        {(['bad', 'good'] as const).map((key) => (
          <div key={key}>
            <strong>{key === 'bad' ? 'Before' : 'After'}</strong>
            <div className="language-text">
              <button type="button" title={'Copy ' + (key === 'bad' ? 'before' : 'after') + ' code'} className="copy" />
              <pre tabIndex={0}><code>{example[key].split('\n').flatMap((line, i) => [
                i ? '\n' : null, <span className="line" key={i}>{line}</span>,
              ])}</code></pre>
            </div>
          </div>
        ))}
      </details>
    </fieldset>
  )
}
