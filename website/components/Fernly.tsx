import { clean } from '../content/pricing.mjs'

const scenes = {
  list: ['Watering list', 'Room names cut off after the species', 'Full room names first, with larger Water buttons'],
  form: ['Add a plant', 'Clipped fields on the narrow phone', 'Both actions and field labels fit on the narrow phone'],
}

function Comparison({ scene }: { scene: keyof typeof scenes }) {
  const [title, before, after] = scenes[scene]
  return (
    <fieldset id={`compare-${scene}`} className="fern-pair">
      <legend className="sr-only">{title}</legend>
      {(['before', 'after'] as const).map((side) => (
        <label key={side}>
          <input className="sr-only" type="radio" name={`fern-${scene}`} defaultChecked={side === 'after'} />
          {side === 'before' ? 'Before' : 'After'}
        </label>
      ))}
      {[before, after].map((alt, i) => {
        const path = `/img/fernly/${scene}-${i ? 'after' : 'before'}.jpg`
        return <a key={path} href={path}><img className="shot" src={path} width={scene === 'list' ? 390 : 320} height={scene === 'list' ? 844 : 700} loading="lazy" alt={alt} /></a>
      })}
    </fieldset>
  )
}

export default function Fernly({ full = false, pricing = false }: { full?: boolean; pricing?: boolean }) {
  return (
    <section id="fernly" className="border-y border-line">
      <div className="wrap section fern-story">
        <div>
          <p className="mb-4 font-bold">Deep Clean on Fernly</p>
          <h2 className="title">Which room is Monty in?</h2>
          <p className="intro">Fernly used to cut off the room after the plant’s Latin name. Now you see “Living room” first. The Water buttons grew from 40 to 44 pixels tall.</p>
          <p className="mt-4 text-muted">One run on a sample web app. Same 12 plants, same day, same 390px viewport. Open either image at full size.</p>
          <p className="mt-6"><a className="link tap" href={full ? '/pricing/#deep-clean' : '/examples/#fernly-report'}>{full ? `Get ${clean.runs} runs for $${clean.pack.price}` : 'See three looks and a report excerpt'}</a></p>
          {!pricing && !full && <a className="link tap" href="/pricing/#deep-clean">Deep Clean pricing</a>}
        </div>
        <Comparison scene="list" />
      </div>
      {full && (
        <div id="fernly-report" className="wrap pb-16">
          <h2 className="title">Three directions for the same list</h2>
          <p className="intro">We picked Field notes for its readable rows and botanical illustration. Ledger fits more plants at once. Greenhouse gives each plant a card.</p>
          <div className="fern-looks">
            {['Field notes', 'Ledger', 'Greenhouse'].map((name, i) => (
              <a className="link" key={name} href={`/img/fernly/${'abc'[i]}.jpg`}>{name}<img className="shot mt-3" src={`/img/fernly/${'abc'[i]}.jpg`} width="780" height="1688" loading="lazy" alt={`Fernly in the ${name} style`} /></a>
            ))}
          </div>
          <div className="fern-story mt-12">
            <div>
              <h2 className="title">From the run report</h2>
              <p className="intro">On a 320px phone the original form loses its left edge. Now Cancel, Name and Room fit. Escape closes the form and returns focus to Add.</p>
              <p className="mt-5">We checked both screens at 320px and 390px in Chrome. We added a plant, canceled the form, logged watering and undid it. The scanner flagged three issues before and two after, including a layout animation and too many style values.</p>
              <p className="mt-4 text-muted">This local demo resets on reload. We removed four inactive tab buttons. We didn’t test a physical phone or a screen reader.</p>
              <a className="link tap mt-4" href="/docs/deep-clean/">How a run works</a>
            </div>
            <Comparison scene="form" />
          </div>
        </div>
      )}
    </section>
  )
}
