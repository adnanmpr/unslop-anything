import { clean } from '../content/pricing.mjs'

function Pair({ scene }: { scene: 'home' | 'detail' }) {
  const home = scene === 'home'
  const name = home ? 'Dispatch dashboard' : 'Shipment details'
  return (
    <fieldset className="relay-pair" id={`relay-${scene}`}>
      <legend className="sr-only">{name}</legend>
      {['Before', 'After'].map((side) => (
        <label key={side}>
          <input type="radio" className="sr-only" name={`relay-${scene}`} defaultChecked={side === 'After'} />
          {side}
        </label>
      ))}
      {['before', 'after'].map((side) => {
        const path = `/img/relay/${scene}-${side}`
        const alt = side === 'before'
          ? home ? 'Welcome banner, four counters and charts push shipments below the fold' : 'Shipment 1080 with a route line and contact below it'
          : 'Borough Coffee is 47 minutes late. Maya’s call link sits beside the delivery details.'
        return (
          <div key={side}>
            <a href={`${path}.jpg`} className="hidden sm:block">
              <img className="shot" src={`${path}.jpg`} alt={alt} width="1280" height="800" loading="lazy" />
            </a>
            <a href={`${path}-mobile.jpg`} className="block sm:hidden">
              <img className="shot" src={`${path}-mobile.jpg`} alt={alt} width="390" height="844" loading="lazy" />
            </a>
          </div>
        )
      })}
    </fieldset>
  )
}

export default function Relay({ full = false, pricing = false }: { full?: boolean; pricing?: boolean }) {
  return (
    <section id="relay" className="border-y border-line">
      <div className="wrap section">
        <div className="relay-demo">
          <div>
            <p className="mb-3 font-bold">Deep Clean on Relay</p>
            <h2 className="title">Two late deliveries. Who do you call first?</h2>
            <p className="intro">Find the driver furthest behind and tap Call. Both dashboards use the same eight shipments.</p>
            <div className="relay-links">
              <a className="button" href="/relay/before/">Try before</a>
              <a className="button" href="/relay/after/">Try after</a>
            </div>
            <p className="mt-3 text-muted">Sample data. Calls are simulated.</p>
            <p className="mt-6 hidden md:block">The old dashboard makes you check each shipment’s ETA against its due time. The redesign puts the longest delay and the call button on the first screen.</p>
            <p className="mt-5"><a className="link tap" href="#relay-home">Compare full screenshots ↓</a></p>
          </div>
          <fieldset className="dispatch-steps">
            <legend className="sr-only">Compare the same task on two phones</legend>
            {['Find the delay', 'Contact the driver'].map((task, i) => (
              <label key={task}>
                <input className="sr-only" type="radio" name="dispatch-step" defaultChecked={i === 0} />
                {task}
              </label>
            ))}
            {['home', 'detail'].map((scene, index) => (
              <div key={scene}>
                {['before', 'after'].map(side => (
                  <figure key={side}>
                    <figcaption>{side === 'before' ? 'Before' : 'After'}</figcaption>
                    <a href={`/img/relay/${scene}-${side}-mobile.jpg`}>
                      <img loading="lazy" width="390" height="844" src={`/img/relay/${scene}-${side}-mobile.jpg`}
                        alt={side === 'before' ? (index ? 'Route above the driver details' : 'Charts above the list of deliveries') : '47 minutes late and Call Maya together'} />
                    </a>
                  </figure>
                ))}
                <p>{index ? 'You can call Maya without scrolling past the route.' : 'The first row now shows which shipment needs help.'}</p>
              </div>
            ))}
          </fieldset>
        </div>
        <Pair scene="home" />
        <p className="mt-4 text-muted">We built Relay for this demo. The original shows two charts before the first shipment. After Deep Clean, “47 min late” and “Call Maya” appear together. The route is illustrative.</p>
        {full ? (
          <div id="report" className="mt-12">
            <h2 className="title">One run, three directions</h2>
            <p className="intro">We chose Control room to put the urgent call first. Manifest fits more rows on screen. Route cards give each delivery its own space.</p>
            <div className="mt-6 grid gap-5 sm:grid-cols-3">
              {['Control room', 'Manifest', 'Route cards'].map((name, i) => (
                <a key={name} className="link" href={`/img/relay/${'abc'[i]}.jpg`}>{name}<img loading="lazy" className="shot mt-3" src={`/img/relay/${'abc'[i]}.jpg`} width="1920" height="1200" alt={name + ' dashboard preview'} /></a>
              ))}
            </div>
            <h2 className="title mt-12">The same change inside shipment #1080</h2>
            <p className="intro">You used to work out the delay from two timestamps. Now both screens say “47 min late” and show the same call action.</p>
            <Pair scene="detail" />
            <h3 className="mt-8 text-2xl font-bold">From the run report</h3>
            <p className="mt-3 max-w-3xl">The static scanner flagged 16 items before and zero after. We checked search, filters, shipment details, back navigation and the phone link in Chrome at 390px and 1280px. No call was placed. This sample uses local data.</p>
            <a className="link tap mt-4" href="/docs/deep-clean/">How a run works</a>
          </div>
        ) : <a className="link tap mt-3" href="/examples/#report">See the three looks and shipment details</a>}
        {!pricing && <p><a className="link tap" href="/pricing/#deep-clean">Get {clean.runs} Deep Clean runs for ${clean.pack.price}</a></p>}
      </div>
    </section>
  )
}
