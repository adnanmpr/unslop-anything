import { clean } from '../content/pricing.mjs'
import Relay from '../components/Relay'
import data from 'virtual:site-data'
import { questions, samples } from '../content/data.mjs'
import Complaints from '../components/home/Complaints'
import Screens from '../components/home/Screens' with { island: 'load' }
import { Shot } from '../components/Pair'
import Questions from '../components/Questions'
import CopyCommand from '../components/site/CopyCommand' with { island: 'load' }
import { AGENTS, NPM, REPO } from '../lib/site'
import { upcoming } from '../lib/upcoming'

const { families, numbers, released, screens } = data
const thousands = (n: number) => (Math.floor(n / 1000) * 1000).toLocaleString('en')
const next = families.flatMap((family) => family.rules.filter((rule) => rule.unreleased).map((rule) => rule.id))

const steps = [
  ['You ask', 'Say it in your own words, or type the command. Without a screen it takes your main one.'],
  ['It looks at the running app', 'If your agent can open it, the skill walks the main task as a newcomer, as someone in a hurry and with a screen reader on.'],
  ['You get a report', 'A score out of 24, findings with file and line, and a list of what it could not check.'],
  ['You approve the direction', 'A heavy case starts with five lines on what the screen should become. It waits for your answer before the first edit.'],
  ['It fixes and compares', 'Shared parts first, screens second. Then it checks that every link, field and handler is still there.'],
]

const report: [string, string[]][] = [
  ['Verdict', ['When the topic list fails to load, the screen offers an empty dropdown and a faded Start button and says nothing, under a gradient banner announcing a learning journey.']],
  ['Score', ['10 of 24']],
  ['Critical', ['A failed load is shown as an empty list.', 'Start is disabled and nothing says why.']],
  ['Noticeable', ['Two stacked gradient banners take about 250px before any content.']],
  ['Ask first', ['The folder you are in is not in the address, so the Back button leaves the page.']],
  ['Not checked', ['Performance was not profiled.']],
]

const quoted = ['oops-error', 'buzzword-copy', 'reassurance-note']
const examples = (family: (typeof families)[number]) => {
  const all = family.rules.filter((rule) => !rule.unreleased)
  const shown = all.filter((rule) => samples.includes(rule.id)).map(({ id, title }) => (quoted.includes(id) ? `“${title}”` : title[0].toLowerCase() + title.slice(1)))
  const rest = all.length - shown.length
  const text = rest ? `${shown.join(', ')} and ${rest} more` : shown.join(', ').replace(/, ([^,]*)$/, ' and $1')
  return `${text[0].toUpperCase()}${text.slice(1)}.`
}

const Install = () => (
  <>
    <CopyCommand text="npx unslop-anything" />
    <p className="mt-4 max-w-[31rem] text-lg font-medium">
      It adds the skill to the agents on your computer. Then ask yours: <strong><span className="whitespace-nowrap">/unslop-anything</span> review my app</strong>. A review edits nothing.
    </p>
  </>
)

export default function Home() {
  return (
    <>
      <section className="painting">
        <div className="wrap grid items-end lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-x-6">
          <div className="pt-7 pb-10 sm:pt-10 lg:pb-16">
            <a className="christmas-offer" href="/pricing/#deep-clean">
              <span aria-hidden="true" className="festive"><i /><i /><i /></span>
              <span aria-hidden="true" className="spruce"><i /><i /><i /></span>
              <span>Deep Clean Christmas offer</span>
              <strong>{clean.runs} runs for ${clean.pack.price}</strong>
            </a>
            <h1 className="display">
              <span className="block">Your app looks</span> <span className="block">AI&#8209;generated.</span> <span className="block">Van Gogh noticed.</span>
            </h1>
            <p className="mt-6 mb-8 max-w-[34rem] text-lg font-medium sm:text-xl">
              Unslop Anything is a skill for your coding agent. It reviews your screens, scores them out of 24 and fixes what gives them away.
            </p>
            <Install />
            <p className="mt-6 max-w-[34rem] text-base font-medium">
              Free and MIT licensed. More than <a href={`${REPO}/stargazers`} className="underline underline-offset-2">{thousands(numbers.stars)} stars on GitHub</a> and about{' '}
              <a href={NPM} className="underline underline-offset-2">{(Math.round(numbers.downloads / 1000) * 1000).toLocaleString('en')} npm downloads a month</a>. Works in {AGENTS}.
            </p>
          </div>
          <picture data-agent="skip" className="mx-auto w-full max-w-[21rem] sm:max-w-[26rem] lg:max-w-none">
            <source type="image/avif" srcSet="/img/man-600.avif 600w, /img/man-1100.avif 1100w" sizes="(max-width: 1023px) 420px, 560px" />
            <img src="/img/man-600.webp" width="600" height="584" alt="Van Gogh in a straw hat, frowning at a phone with a purple gradient on its screen" fetchPriority="high" className="block h-auto w-full" />
          </picture>
        </div>
      </section>

      <Relay />
      <section className="wrap section">
        <h2 className="title">Try the free skill on one screen.</h2>
        <p className="intro">Pick a sample screen to see the original, the fix and the rules that changed.</p>
        <div className="mt-8"><Screens screens={screens} next={next} /></div>
      </section>

      <section className="border-t border-line">
        <div className="wrap section grid gap-x-16 gap-y-12 lg:grid-cols-2">
          <div>
            <h2 className="title">You decide what changes.</h2>
            <ol className="mt-8 space-y-6">
              {steps.map(([title, text], i) => (
                <li key={title} className="flex gap-4">
                  <span aria-hidden className="step">{i + 1}</span>
                  <div>
                    <h3 className="text-lg font-semibold">{title}</h3>
                    <p className="text-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="self-start rounded-2xl border border-fg p-6 sm:p-8">
            <h3 className="text-xl font-bold">What a report says</h3>
            <dl className="report">
              {report.map(([term, lines]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  {lines.map((line) => <dd key={line}>{line}</dd>)}
                </div>
              ))}
            </dl>
            <p className="mt-5 text-sm text-muted">
              Shortened from the report on QuizHub, an open-source quiz app. <a href={`${REPO}/blob/main/docs/examples/quizhub/report.md`} className="link">Read all of it</a>
            </p>
          </div>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="wrap section grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div>
            {/* unslop-anything-ignore accent-word */}
            <h2 className="title">Nobody complains about <span className="text-purple">purple</span>.</h2>
            <p className="intro">We searched 5,008,684 App Store and Google Play reviews. “Purple gradient” came up once, from someone who wanted it back.</p>
            <p className="intro">People leave over a button that does nothing, a popup in the middle of a task and an error that doesn’t say what failed. So the review starts there, and gets to your gradient second.</p>
            <p className="mt-4"><a href="/study/" className="link tap">Read the study and its limits</a></p>
          </div>
          <Complaints />
        </div>
      </section>

      <section className="border-t border-line">
        <div className="wrap section grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div>
            <h2 className="title">A real app, treated.</h2>
            <p className="intro">QuizHub is an open-source quiz app. We ran the skill on its setup screen and changed nothing by hand.</p>
            <dl className="mt-8 grid grid-cols-2 gap-6">
              <div><dt className="text-muted">Score out of 24</dt><dd className="mt-1 text-3xl font-bold">10 to 18</dd></div>
              <div><dt className="text-muted">Scanner findings</dt><dd className="mt-1 text-3xl font-bold">39 to 0</dd></div>
            </dl>
            <p className="mt-8">When the topic list failed to load, the screen used to show an empty menu and a dead button. Now it says so and offers Try again.</p>
            <p className="mt-4 text-sm text-muted">The app’s database was blocked during the run, so both pictures show the same sample data.</p>
            <p className="mt-4"><a href="/examples/" className="link tap">See more before and after</a></p>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:gap-8">
            <Shot label="Before" src="/img/quizhub-before-top.avif" width={750} height={1120} alt="The top of QuizHub before: two gradient banners, one above the other, that say Configure Your Quiz and Quizzes by QuizHub Team" />
            <Shot label="After" src="/img/quizhub-after-top.avif" width={750} height={1120} alt="The top of QuizHub after: a plain Start a quiz title, a search field and three folders of tests as rows" />
          </div>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="wrap section">
          <h2 className="title">{released} things it finds.</h2>
          <p className="intro">The scanner looks for these before your agent looks at anything. Each has a page with the reason, the fix and a way to switch it off.{upcoming && upcoming.note}</p>
          <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {families.map((family) => (
              <li key={family.id} className="row border-t-2 border-fg pt-4">
                <h3 className="text-lg font-semibold"><a href={`/rules/#${family.id}`} className="row-link hover:underline">{family.name}</a></h3>
                <p className="mt-1 text-muted">{examples(family)}</p>
              </li>
            ))}
          </ul>
          <p className="mt-8"><a href="/rules/" className="link tap">Compare all {released} rules</a> · <a href="/rules/#vocabulary" className="link tap">Design vocabulary</a></p>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="wrap section grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <h2 className="title">Before you run it.</h2>
          <Questions items={questions} />
        </div>
      </section>

      <section className="painting">
        <div className="wrap py-16 sm:py-20">
          <h2 className="title mb-8">Let him look at yours.</h2>
          <Install />
        </div>
      </section>
    </>
  )
}
