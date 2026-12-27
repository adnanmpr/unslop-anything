import data from 'virtual:site-data'
import Contents from '../../components/docs/Contents'
import RuleFilter from '../../components/RuleFilter' with { island: 'load' }
import { plain } from '../../lib/plain'
import { upcoming } from '../../lib/upcoming'

export default function Rules() {
  return (
    <>
      <h1>{data.released} rules{upcoming && upcoming.title}</h1>
      <p className="lead">Every pattern the scanner finds in code. Each has a reason, a fix and a way to keep it on purpose.</p>
      <Contents headings={data.families.map(({ id, name }) => ({ id, text: name, depth: 2 }))} />
      <RuleFilter />
      {data.families.map((family) => (
        <section key={family.id} data-group={family.id}>
          <h2 id={family.id}>{family.name}</h2>
          <p>{family.about}</p>
          <ul className="rule-list">
            {family.rules.map((rule) => (
              <li key={rule.id} data-find={plain(`${rule.id} ${rule.title} ${rule.message} ${rule.why}`)}>
                <a href={rule.path} className="row-link">{rule.title}</a>
                {rule.unreleased && <span className="tag">Next release</span>}
                <p>{rule.why}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}
