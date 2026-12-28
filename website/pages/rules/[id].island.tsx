import RuleExample from '../../components/RuleExample'
import Html, { inline } from '../../components/Html'
import { ruleHeadings } from '../../lib/headings'
import type { Props } from './[id].server'

const levels = { critical: 'Critical', noticeable: 'Noticeable', minor: 'Minor' }
const [fix, message, keep] = ruleHeadings

export default function RulePage({ rule, group, version, example }: Props) {
  return (
    <>
      <h1>{rule.title}</h1>
      <p className="lead">{rule.why}</p>
      <RuleExample rule={rule} example={example} />
      <dl className="rule-facts">
        <div><dt>Level</dt><dd>{levels[rule.severity]}</dd></div>
        <div><dt>Group</dt><dd><a href={`/rules/#${group.id}`}>{group.name}</a></dd></div>
        <div><dt>Checked in</dt><dd>{rule.where}</dd></div>
        <div><dt>Files</dt><dd>{rule.files[0].toUpperCase() + rule.files.slice(1)}</dd></div>
      </dl>
      {rule.unreleased && <p className="note">This rule is not in version {version} yet. It comes with the next release.</p>}
      <h2 id={fix.id}>{fix.text}</h2>
      <Html html={inline(rule.fix)} />
      <h2 id={message.id}>{message.text}</h2>
      <blockquote><p>{rule.message}</p></blockquote>
      <h2 id={keep.id}>{keep.text}</h2>
      <p>Put this comment on the same line or the line above:</p>
      <div className="language-text">
        <button type="button" title="Copy the comment" className="copy" />
        <pre tabIndex={0}><code><span className="line">{rule.silence}</span></code></pre>
      </div>
      <p>To allow it in the whole project, add <code>{rule.id}</code> to <a href="/docs/scan/#silence-a-rule-or-a-folder">the config file</a>. Write the reason in <a href="/docs/chart/">the chart</a>, so the skill stops bringing it up too.</p>
    </>
  )
}
