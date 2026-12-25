import { banner, command } from '../lib/layout.mjs'
import { name, origin } from '../lib/site.mjs'
import { check, clean, launchEnds } from '../content/pricing.mjs'

const day = (date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const ends = day(new Date(launchEnds))

const price = ({ now, later }) => `<p class="price"><span class="sr">Launch price: </span>$${now} <span class="sr">, later: </span><s>$${later}</s></p>
<p class="until">Launch price until ${ends}</p>`
const button = (offer, label) => (offer.buy ? `<a class="buy" href="${offer.buy}">${label}</a>` : '<p class="soon">Opens soon</p>')
const offer = ({ id, title, cost, text, list, action }) => `<section class="offer" id="${id}">
<div>${cost}</div>
<div><h2>${title}</h2><p class="what">${text}</p><ul>${list.map((item) => `<li>${item}</li>`).join('')}</ul></div>
<div class="act">${action}</div>
</section>`

const offers = [
  {
    id: 'skill', title: 'The skill', cost: '<p class="price">$0</p>',
    text: 'It reviews and treats the screens you name. The scanner, the four styles, the hook and the GitHub action come with it.',
    list: ['MIT license, and nobody asks for your email', 'What is free today stays free'],
    action: command('npx unslop-anything', 'the install command'),
  },
  {
    id: 'deep-clean', title: 'Deep Clean', cost: price(clean),
    text: 'Your whole app in one run instead of a screen or two. Your own coding agent does the work, on your computer.',
    list: [
      'Three looks of your main screen first. You pick one, then it starts',
      'Every screen, with what people see while it loads, when it is empty, when it fails and when they are offline',
      'A check that every link, field, button and page is still there',
      'A report with before and after pictures of every screen',
    ],
    action: `${button(clean, `Buy ${clean.runs} runs for $${clean.now}`)}<p class="small">Three runs. You pay once and use them when you like.</p>`,
  },
  {
    id: 'check', title: 'I look at your app', cost: price(check),
    text: 'I’m Erkam, I made this. I spend an hour on your website, web app or phone app.',
    list: [
      'Half an hour alone with your app, then half an hour on a call with you',
      'A short list in writing: what looks AI-made, what slows people down, what to fix first',
      'The call is in English or Turkish, on a Monday or Wednesday between 16:00 and 18:00 UTC',
    ],
    action: `${button(check, `Book an hour for $${check.now}`)}<p class="small">You pay on GitHub, then you pick a time for the call.</p>`,
  },
]

const questions = [
  ['What do I need for a Deep Clean?', 'A coding agent such as Claude Code, Codex or Cursor, your project on your computer, Node 20 or newer, and Chrome for the pictures. The work uses your agent’s tokens, and a whole app takes many more of them than one screen. My test app, a web app with 13 screens, took just under an hour with Claude Code on Opus 5.5. On a plan, that counts toward your limits. Paid by the token, it would have been about $33.'],
  ['What if I like none of the three looks?', 'Ask for three others. A run counts when you pick a look, not before.'],
  ['And if it stops halfway?', 'Go on where it stopped, for 30 days. That does not use another run.'],
  ['Does my code leave my computer?', 'Not to us. Our server gets your key and a run number, and sends back the instructions. Your agent reads your code under its own terms, as it always does.'],
  ['Which apps does it work on?', 'Websites and web apps, and phone apps. My finished test is a web app. I am testing an iPhone app now, and I have not tried Android yet. For a phone app you need the simulator or emulator on your computer.'],
  ['How do I book the hour?', 'Pay on GitHub Sponsors, you need a GitHub account for that. The next page and the email from GitHub have the link to my calendar. Book at least a day ahead, so I can look at your app before we talk.'],
  ['Why are two prices crossed out?', `They are the prices after the launch. Once ${ends} has passed, a Deep Clean pack costs $${clean.later} and an hour with me $${check.later}.`],
]

export default [{
  path: '/pricing/',
  title: `Pricing | ${name}`,
  heading: 'Pricing',
  description: `The skill is free. A Deep Clean of your whole app costs $${clean.now} for ${clean.runs} runs, and an hour with the person who made it costs $${check.now}.`,
  kind: 'page',
  jsonld: [{ '@type': 'WebPage', '@id': `${origin}/pricing/#page`, url: `${origin}/pricing/`, name: `Pricing | ${name}` }],
  main: `${banner('The skill is free.', 'Two things cost money: a run over your whole app, and an hour of my time.')}
<div class="wrap offers">
${offers.map(offer).join('\n')}
</div>
<section class="part"><div class="wrap">
<h2>Before you pay</h2>
<div class="asks">${questions.map(([title, text]) => `<div><h3>${title}</h3><p>${text}</p></div>`).join('')}</div>
</div></section>`,
}]
