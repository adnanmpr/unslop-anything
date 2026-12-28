import { vocabulary, exampleFor } from '../../content/rule-examples.mjs'
import data from 'virtual:site-data'
import Contents from '../../components/docs/Contents'
import RuleFilter from '../../components/RuleFilter' with { island: 'load' }
import { plain } from '../../lib/plain'
import { upcoming } from '../../lib/upcoming'

export default function Rules() {
  return (
    <>
      <h1>{data.released} rules{upcoming && upcoming.title}</h1>
      <p className="lead">Every pattern the scanner finds in code. Each has a reason, a fix and a way to keep it on purpose. Compare the examples or browse the <a href="#vocabulary">design vocabulary</a>.</p>
      <Contents headings={data.families.map(({ id, name }) => ({ id, text: name, depth: 2 }))} />
      <RuleFilter />
      {data.families.map((family) => (
        <section key={family.id} data-group={family.id}>
          <h2 id={family.id}>{family.name}</h2>
          <p>{family.about}</p>
          <ul className="rule-list">
            {family.rules.map((rule) => (
              <li key={rule.id} data-find={plain(`${rule.id} ${rule.title} ${rule.message} ${rule.why} ${exampleFor(rule.id).termName}`)}>
                <a href={rule.path} className="row-link">{rule.title}</a>
                {rule.unreleased && <span className="tag">Next release</span>}
                <p>{rule.why}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <h2 id="vocabulary">Design vocabulary</h2>
      <p>Use these terms in a design review. Follow a rule to compare the two screens and see the code.</p>
      <dl>
        {Object.entries(vocabulary).sort(([, a], [, b]) => a[0].localeCompare(b[0], 'en')).map(([id, [term, definition]]) => (
          <div key={id} id={id} className="mb-6">
            <dt><strong>{term}</strong></dt>
            <dd>{definition}</dd>
            <dd>{data.families.flatMap((family) => family.rules).filter((rule) => exampleFor(rule.id).term === id).map((rule, i) => (
              <span key={rule.id}>{i > 0 && ', '}<a href={rule.path + '#example'}>{rule.title}</a></span>
            ))}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
