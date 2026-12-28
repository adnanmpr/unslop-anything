import measured from '../content/measured.json'
import QuizRecovery from '../components/QuizRecovery'
import Relay from '../components/Relay'
import Fernly from '../components/Fernly'
import { builds } from '../content/data.mjs'
import Banner from '../components/Banner'
import { Shot } from '../components/Pair'
import { REPO } from '../lib/site'

const source = `${REPO}/blob/main/docs/examples`

const Arrow = () => (
  <>
    <span aria-hidden> → </span>
    <span className="sr-only"> to </span>
  </>
)

export default function Examples() {
  return (
    <>
      <Banner title="Before and after." lead="Deep Clean runs on Relay and Fernly, followed by free skill examples from QuizHub and twelve generated screens." />

      <nav aria-label="Jump to an example" className="wrap flex flex-wrap items-center gap-x-6 py-4">
        <a className="link tap" href="#relay">Find the late driver</a>
        <a className="link tap" href="#report">Compare three designs</a>
        <a className="link tap" href="#retry">Fix an empty picker</a>
        <a className="link tap" href="/rules/#vocabulary">Explore individual rules</a>
      </nav>
      <Relay full />
      <Fernly full />
      <section id="quizhub" className="wrap section grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="self-start lg:sticky lg:top-24">
          <h2 className="title">QuizHub, a real app.</h2>
          <p className="intro">
            <a href="https://github.com/ramkrishnajha5/QuizHub" className="link">QuizHub</a> is an open-source quiz app by ramkrishnajha5. We typed “treat the quiz setup screen” and let the skill work.
          </p>
          <ul className="facts">
            <li>The score went from 10 to 18 of 24.</li>
            <li>The scanner’s findings on this screen went from 39 to 0. Six patterns stayed on purpose, each with a comment that says why.</li>
            <li>A failed load used to show an empty menu and a dead button. Now the screen says what failed and offers Try again.</li>
            <li>Two banners, a summary box and a feature card are gone. The tests people come for start near the top.</li>
          </ul>
          <h3 className="mt-8 text-lg font-bold">What it left for the owner</h3>
          <p className="mt-2 text-muted">Three changes would alter how data loads, so it only described them. The app’s database and question service were blocked during the run, so both pictures show the same sample data.</p>
          <p className="mt-4 flex flex-wrap gap-x-6">
            <a href={`${source}/quizhub/report.md`} className="link tap">Read the report</a>
            <a href="/img/quizhub-before.avif" className="link tap">Whole screen before</a>
            <a href="/img/quizhub-after.avif" className="link tap">Whole screen after</a>
          </p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4 sm:gap-8">
          <Shot label="Before" src="/img/quizhub-before-top.avif" width={750} height={1120} alt="The top of the QuizHub setup screen before: two gradient banners, one above the other, with a search field in the second one" />
          <Shot label="After" src="/img/quizhub-after-top.avif" width={750} height={1120} alt="The top of the QuizHub setup screen after: a plain title, a search field and the tests in a simple list" />
        </div>
      </section>

      <QuizRecovery />

      <section id="twelve" className="border-t border-line">
        <div className="wrap section">
          <h2 className="title">Twelve screens by Claude Opus 5.5.</h2>
          <p className="intro">We asked for four apps, three times each, from plain briefs without a word about style. Not one purple gradient came back. Then we treated all twelve.</p>
          <p className="intro">Most of what it fixed doesn’t show in a picture: an Add button on top of a Water button, buttons cut off at 200% zoom, text too pale to read, no focus ring.</p>
          <table className="scores mt-8" id="measurements">
            <caption>First run in Chrome. Open an app to compare the screenshots.</caption>
            <thead><tr><th scope="col">What we measured</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
            <tbody>
              {measured.map(({ id, name, label, before, after, unit }) => (
                <tr key={id}>
                  <th scope="row"><a className="link tap" href={`#${id}`}>{name}</a><span className="block font-normal text-muted">{label}</span></th>
                  <td className="tabular-nums">{before}{unit}</td>
                  <td className="tabular-nums font-bold">{after}{unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <a className="link tap" href={`${source}/opus-5.5/measure.cjs`}>Reproduce these measurements</a>
          <details className="mt-6">
            <summary className="cursor-pointer font-bold">Scanner scores for all twelve screens</summary>
          <table className="scores mt-10">
            <caption>Scores out of 24, before and after, and what the scanner found. The scores are the skill’s own rating, worked out from the code.</caption>
            <thead>
              <tr><th scope="col">First run</th><th scope="col">Second run</th><th scope="col">Third run</th></tr>
            </thead>
            {builds.map(({ id, name, what, runs }) => (
              <tbody key={id}>
                <tr><th scope="rowgroup" colSpan={3}>{name}, <span className="font-normal text-muted">{what}</span></th></tr>
                <tr>
                  {runs.map(([from, to, found, left], i) => (
                    <td key={i}>
                      <span className="block text-xl font-bold whitespace-nowrap tabular-nums">{from}<Arrow />{to}<span className="sr-only">, </span></span>
                      <span className="text-sm text-muted"><span className="block sm:inline">{found} {found === 1 ? 'finding' : 'findings'},</span> <span className="block sm:inline">then {left}</span></span>
                    </td>
                  ))}
                </tr>
              </tbody>
            ))}
          </table>
          </details>
        </div>
      </section>

      {builds.map(({ id, name, what, kind, changed, before, after, size: [width, height], phone: small, runs }) => {
        const phone = kind === 'mobile'
        const crop = (when: 'before' | 'after') => small && { src: `/img/${id}-${when}-phone.avif`, alt: small[when], width: small.size[0], height: small.size[1] }
        return (
          <section key={id} id={id} className="border-t border-line">
            <div className={`wrap section grid gap-x-16 gap-y-10 ${phone ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]' : ''}`}>
              <div className={phone ? 'self-start lg:sticky lg:top-24' : 'grid gap-x-8 gap-y-4 lg:grid-cols-2'}>
                <h2 className="text-2xl font-bold sm:text-3xl">{name}, {what}.</h2>
                <div className={phone ? 'mt-4' : ''}>
                  <p className="text-lg">{changed} The screenshots show the first run.</p>
                  <ul className="mt-4">
                    {runs.map((_, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-x-4 min-[24rem]:gap-x-5">
                        <span className="w-full min-[20rem]:w-[5.75rem]">{['First', 'Second', 'Third'][i]} run</span>{' '}
                        <a href={`${source}/opus-5.5/${id}/run${i + 1}/before.html`} className="link tap">before</a>{' '}
                        <a href={`${source}/opus-5.5/${id}/run${i + 1}/after.html`} className="link tap">after</a>{' '}
                        <a href={`${source}/opus-5.5/${id}/run${i + 1}/report.md`} className="link tap">report</a>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className={`grid gap-4 sm:gap-8 md:grid-cols-2`}>
                <Shot label="Before" src={`/img/${id}-before.avif`} width={width} height={height} alt={before} phone={crop('before')} />
                <Shot label="After" src={`/img/${id}-after.avif`} width={width} height={height} alt={after} phone={crop('after')} />
              </div>
            </div>
          </section>
        )
      })}
    </>
  )
}
