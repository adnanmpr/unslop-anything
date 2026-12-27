import Relay from '../components/Relay'
import { check, clean } from '../content/pricing.mjs'
import Banner from '../components/Banner'
import Html, { inline } from '../components/Html'
import Questions from '../components/Questions'
import CopyCommand from '../components/site/CopyCommand' with { island: 'load' }
import { CheckIcon } from '../components/site/icons'

const { runs, pack, monthly, yearly } = clean
const ends = new Date(check.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const saved = monthly.price * 12 - yearly.price

function Launch({ offer }: { offer: typeof pack }) {
  return (
    <>
      {offer === pack && <span aria-hidden="true" className="festive"><i /><i /><i /></span>}
      <span className="launch-price">
        {offer === pack && <span aria-hidden="true" className="spruce"><i /><i /><i /></span>}
        <s><span className="sr-only">Planned price </span>${offer.planned}</s>
        <span>${offer.price}{offer === monthly && <span className="per">/mo</span>}</span>
        <small>{offer === pack ? 'Christmas offer' : 'Launch offer'}. Planned price ${offer.planned}{offer === monthly ? '/mo' : ''}.</small>
      </span>
    </>
  )
}

const Buy = ({ link, children }: { link: string | null; children: React.ReactNode }) =>
  link ? <a href={link} className="button">{children}</a> : <p className="button soon">Opens soon</p>

const HowTo = () => <> <a href="/pricing/#run" className="whitespace-nowrap underline underline-offset-2">How to run it</a></>

const Points = ({ items }: { items: string[] }) => (
  <ul className="mt-6 space-y-3 border-t border-line pt-6">
    {items.map((item) => (
      <li key={item} className="flex gap-3"><span className="mt-0.5 shrink-0"><CheckIcon /></span>{item}</li>
    ))}
  </ul>
)

const steps = [
  { title: 'Copy your key', text: 'Polar, the shop that sells it for us, shows it right after you pay. The email from Polar leads you back to it.' },
  { title: 'Install it', text: 'Put your key where it says YOUR-KEY. This adds Deep Clean to the agents on your computer and tells you how many runs you have.', command: 'npx unslop-deep-clean@latest YOUR-KEY' },
  { title: 'Start it in the folder of your app', text: 'Open your coding agent there and type `/deep-clean`. In Codex, type `$deep-clean`.' },
  { title: 'Pick a look', text: 'You get three looks of your main screen. When you have picked one, it cleans every screen and ends with a report.' },
]

const questions: [string, string][] = [
  ['Three runs or a plan?', 'For one app, three runs are enough: one for the big clean and two for later. A plan is for people with several apps, or with an app that changes every week.'],
  ['What do I need for a Deep Clean?', 'A coding agent such as Claude Code, Codex or Cursor, your project on your computer, Node 20 or newer, and Chrome for the pictures. The work uses your agent’s tokens, and a whole app takes many more of them than one screen. My test app, a web app with 13 screens, took between 45 minutes and an hour with Claude Code on Opus 5.5. On a plan, that counts toward your limits. Paid by the token, it would have been about $30.'],
  ['What if I like none of the three looks?', 'Ask for three others. A run counts when you pick a look, not before.'],
  ['And if it stops halfway?', 'Go on where it stopped, for 30 days. That does not use another run.'],
  ['Does my code leave my computer?', 'Not to us. Our server gets your key and a run number, and sends back the instructions. Your agent reads your code under its own terms, as it always does.'],
  ['Which apps does it work on?', 'Websites and web apps, and phone apps. My finished test is a web app. I have not finished one on a phone app yet. For a phone app you need the simulator or emulator on your computer.'],
  ['How do I stop a plan?', 'In your account at Polar, the shop that sells it for us. The plan then works until the end of the time you paid for, and you can still finish a run you started.'],
  ['How do I book the hour?', 'Pay on GitHub Sponsors, you need a GitHub account for that. The next page and the email from GitHub have the link to my calendar. Book at least a day ahead, so I can look at your app before we talk.'],
]

export default function Pricing() {
  return (
    <>
      <Banner title="One screen or the whole app?" lead="Fix individual screens for free. Deep Clean carries one design across your app using your coding agent." className="pb-28 sm:pb-32" />
      <div className="wrap -mt-28 sm:-mt-32">
        <div className="offers">
          <section id="skill" className="offer">
            <h2>Free skill</h2>
            <p className="price">$0</p>
            <p className="mt-3 text-muted">Free, with an MIT license</p>
            <p className="mt-5">It reviews and treats the screens you name, in the coding agent you already use.</p>
            <div className="mt-6">
              <CopyCommand text="npx unslop-anything" />
              <p className="mt-3 text-sm text-muted">Adds the skill to the agents on your computer.</p>
            </div>
            <Points items={['The scanner with all of its rules', 'Four styles, the hook and the GitHub action', 'Nobody asks for your email', 'What is free today stays free']} />
          </section>

          <section id="deep-clean" className="offer">
            <h2>Deep Clean, {runs} runs</h2>
            <p className="price"><Launch offer={pack} /></p>
            <p className="mt-3 text-muted">One payment. No subscription.</p>
            <p className="mt-5">Pick from three looks. Apply one across your app and get a before-and-after report.</p>
            <div className="mt-6">
              <Buy link={pack.buy}>Get {runs} runs for ${pack.price}</Buy>
              <p className="mt-3 text-sm text-muted">Use them when you like. They don’t expire.<HowTo /></p>
            </div>
            <Points items={['Preview looks before using a run', 'Check loading, empty and error states', 'Check for missing links and controls', 'Resume interrupted work for 30 days']} />
          </section>

          <section id="plan" className="offer group">
            <h2>Deep Clean Unlimited</h2>
            <div className="price">
              <p className="group-has-[#yearly:checked]:hidden"><Launch offer={monthly} /></p>
              <p className="hidden group-has-[#yearly:checked]:block">${yearly.price} <span className="per">a year</span></p>
            </div>
            <fieldset data-agent="skip" className="period mt-3">
              <legend className="sr-only">How you pay</legend>
              <label><input type="radio" name="period" id="monthly" value="monthly" defaultChecked className="sr-only" />Monthly</label>
              <label><input type="radio" name="period" id="yearly" value="yearly" className="sr-only" />Yearly</label>
            </fieldset>
            <p className="mt-5">Check every release across all your projects. One license per developer.</p>
            <div className="mt-6">
              <div className="group-has-[#yearly:checked]:hidden">
                <Buy link={monthly.buy}>Start for ${monthly.price} a month</Buy>
                <p className="mt-3 text-sm text-muted">Stop any time. It works until the month is over.<HowTo /></p>
              </div>
              <div className="hidden group-has-[#yearly:checked]:block">
                <Buy link={yearly.buy}>Start for ${yearly.price} a year</Buy>
                <p className="mt-3 text-sm text-muted">${saved} less than twelve single months.<HowTo /></p>
              </div>
            </div>
            <Points items={['Everything in the three-run pack', 'As many runs and projects as you like', 'Run it again after every release', 'Cancel in Polar anytime']} />
          </section>

        </div>
        <p className="my-8 text-center">Your agent’s usage costs are separate. <a className="link" href="/examples/#report">Read a report excerpt</a>. Already bought it? <a className="link" href="/start/">Set it up</a></p>
      </div>
      <Relay pricing />
      <section id="check" className="wrap flex flex-wrap items-center justify-between gap-6 py-12">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold">Want Erkam to review your app?</h2>
          <p className="mt-3">I spend half an hour with your app, then we talk for 30 minutes in English or Turkish. You get a written list of fixes. Mondays and Wednesdays, 16:00–18:00 UTC.</p>
          <p className="mt-2 text-muted">Pay on GitHub and pick a time. ${check.now} through {ends} {new Date(check.until).getUTCFullYear()}, then ${check.later}.</p>
        </div>
        <a className="button" href={check.buy}>Book a review for ${check.now}</a>
      </section>
      <section id="run" className="border-b border-line">
        <div className="wrap section grid grid-cols-1 gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div>
            <h2 className="title">Then you run it.</h2>
            <p className="intro">You need a coding agent such as Claude Code, Codex or Cursor, Node 20 or newer, and Chrome for the pictures.</p>
          </div>
          <div>
            <ol className="space-y-8">
              {steps.map(({ title, text, command }, i) => (
                <li key={title} className="flex gap-4">
                  <span aria-hidden className="step">{i + 1}</span>
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold">{title}</h3>
                    <Html html={inline(text)} className="max-w-[40rem] text-muted [&_code]:font-semibold [&_code]:whitespace-nowrap [&_code]:text-fg" />
                    {command && <div className="long mt-4"><CopyCommand text={command} /></div>}
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-8">Something does not work? <a href="/start/" className="font-semibold underline underline-offset-4">The setup page</a> explains every message.</p>
          </div>
        </div>
      </section>
      <section className="wrap section grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <h2 className="title">Before you pay.</h2>
        <Questions items={questions} />
      </section>
    </>
  )
}
