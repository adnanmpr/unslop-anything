import { readFileSync } from 'node:fs'
import { command } from '../lib/layout.mjs'
import { esc } from '../lib/text.mjs'
import { byFamily, detector, name, numbers, origin, released, repo, ruleById, share, version } from '../lib/site.mjs'
import { agents, builds, patients, questions, samples, themes } from '../content/data.mjs'

const thousand = (n) => (Math.floor(n / 1000) * 1000).toLocaleString('en')
const about = (n) => (Math.round(n / 1000) * 1000).toLocaleString('en')

const screens = patients.map((patient) => {
  const version = (kind) => {
    const code = readFileSync(new URL(`../content/patients/${patient.id}.${kind}.html`, import.meta.url), 'utf8').trimEnd()
    return { code, found: detector.scanSource(code, `${patient.id}.html`, { kind: 'web' }).map((f) => [f.rule, f.line]) }
  }
  return { ...patient, before: version('before'), after: version('after') }
})
const lab = {
  screens,
  titles: Object.fromEntries(Object.values(ruleById).map((r) => [r.id, r.title])),
  next: Object.values(ruleById).filter((r) => r.unreleased).map((r) => r.id),
}

const group = (found) => {
  const map = new Map()
  for (const [rule, line] of found) map.set(rule, [...(map.get(rule) ?? []), line])
  return [...map]
}
const first = screens[0]
const firstLines = first.before.code.split('\n')
const firstHits = new Set(first.before.found.map(([, line]) => line))

const install = `${command('npx unslop-anything', 'the install command')}
<p class="then">That adds the skill to the agents on your computer. Then type <code>/unslop-anything review my app</code> in yours. A review edits nothing.</p>`

const hero = `<section class="sky hero"><div class="wrap">
<h1 class="paint"><span>Your app looks</span> <span>AI&#8209;generated.</span> <span>Van Gogh noticed.</span></h1>
<p class="say">${name} is a skill for your coding agent. It reviews your screens, scores them out of 24 and fixes what gives them away. Every link, form and handler gets checked afterwards.</p>
${install}
<p class="trust">Free and MIT licensed. More than <a href="${repo}/stargazers">${thousand(numbers.stars)} stars on GitHub</a>, about <a href="https://www.npmjs.com/package/unslop-anything">${about(numbers.downloads)} npm downloads a month</a>. Works in ${agents}.</p>
<picture data-agent="skip"><source type="image/avif" srcset="/img/man-600.avif 600w, /img/man-1100.avif 1100w" sizes="(max-width: 1060px) 500px, 590px"><img class="man" src="/img/man-600.webp" width="600" height="584" alt="Van Gogh in a straw hat, frowning at a phone with a purple gradient on its screen" fetchpriority="high"></picture>
</div></section>`

const demo = `<section class="wall" id="lab"><div class="wrap">
<h2>You have seen this screen.</h2>
<p class="intro">A greeting, three numbers nobody measured, a button that says Get Started. Change the code and watch which findings go away, or let him treat it.</p>
<div class="lab" data-agent="skip">
<div class="pick" role="group" aria-label="Pick a screen" hidden>${screens.map((s, i) => `<button type="button" data-screen="${s.id}" aria-pressed="${i === 0}">${s.label}</button>`).join('')}<button type="button" data-screen="own" aria-pressed="false">Your own code</button></div>
<div class="tools" hidden>
<button type="button" class="quiet" id="undo" hidden>Undo my changes</button>
<label id="type" hidden>File type <select>${['tsx', 'vue', 'svelte', 'astro', 'html', 'css', 'swift', 'kt', 'dart', 'xml'].map((t) => `<option>${t}</option>`).join('')}</select></label>
<label id="platform" hidden>For <select><option value="web">the web</option><option value="mobile">a phone app</option><option value="universal">both</option></select></label>
<button type="button" class="main-action" id="treat">Treat it</button>
</div>
<div>
<div class="frame"><iframe title="The screen this code draws" sandbox="" srcdoc="${esc(first.before.code)}"></iframe></div>
<p class="plate"><span id="plate">${first.plate}</span>, made up for this page. <a id="source" href="${repo}/blob/main/website/content/patients/${first.id}.before.html">Its code</a></p>
</div>
<div>
<div class="editor"><div class="numbers" aria-hidden="true"><div>${firstLines.map((_, i) => `<span${firstHits.has(i + 1) ? ' class="hit"' : ''}>${i + 1}</span>`).join('')}</div></div><textarea aria-label="The code of the screen" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" readonly>${esc(first.before.code)}</textarea></div>
<p class="count" role="status">${first.before.found.length} findings</p>
<ul class="found">${group(first.before.found).map(([rule, lines]) => `<li><a href="/rules/${rule}/">${esc(ruleById[rule].title)}</a> <span>line ${lines.join(', ')}</span></li>`).join('')}</ul>
<p class="plate">This runs the scanner from GitHub in your browser, and nothing you type is sent anywhere. For a whole project, run <code>npx unslop-anything detect src</code>.</p>
</div>
</div>
</div>
<script type="application/json" id="lab-data">${JSON.stringify(lab).replace(/</g, '\\u003c')}</script>
</section>`

const complaints = themes.filter(([, , , home]) => home).map(([id, title, more]) => [title, more, share('apple', id), share('play', id)])
const top = Math.max(...complaints.flatMap(([, , a, b]) => [a, b]))
const bar = (n, label) => `<td data-label="${label}"><span class="bar"><i style="width:${Math.round((n / top) * 100)}%"></i> ${n}%</span></td>`
const complaintTable = `<table class="bars"><caption>Seven of the fifteen things we counted in 1,200 low-rated reviews. One review can mention several.</caption>
<thead><tr><th scope="col">Complaint</th><th scope="col">App Store</th><th scope="col">Google Play</th></tr></thead>
<tbody>${complaints.map(([title, more, ios, play]) => `<tr><th scope="row"><strong>${title}</strong> <span>${more}</span></th>${bar(ios, 'App Store')}${bar(play, 'Google Play')}</tr>`).join('')}</tbody></table>`

const study = `<section class="part"><div class="wrap two">
<div>
<h2>Nobody complains about purple.</h2>
<p class="intro">We searched 5,008,684 App Store and Google Play reviews. “Purple gradient” came up once, from someone who wanted it back.</p>
<p class="intro">People leave over a button that does nothing, a popup in the middle of a task and an error that doesn’t say what failed. So the review starts there, and gets to your gradient second.</p>
<p class="intro"><a href="/study/">Read the study, its method and its limits</a></p>
</div>
${complaintTable}
</div></section>`

const steps = [
  ['You ask', 'Type <code>/unslop-anything treat checkout</code>, or say it in your own words. Without a screen it takes your main one.'],
  ['It looks at the running app', 'If your agent can open it, the skill walks the main task as a newcomer, as someone in a hurry and with a screen reader on. Then it runs the scanner.'],
  ['You get a report', 'A score out of 24, findings with file and line, and a list of what it could not check.'],
  ['You approve the direction', 'A heavy case starts with five lines on what the screen should become. It waits for your answer before the first edit.'],
  ['It fixes and compares', 'Shared parts first, screens second. Then it checks that every link, field and handler is still there.'],
]

const how = `<section class="part"><div class="wrap two">
<div>
<h2>You decide what changes.</h2>
<ol class="steps">${steps.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol>
</div>
<div class="paper">
<h3>What a report says</h3>
<dl>
<dt>Verdict</dt><dd>When the topic list fails to load, the screen offers an empty dropdown and a faded Start button and says nothing, under a gradient banner announcing a learning journey.</dd>
<dt>Score</dt><dd>10 of 24, intensive care</dd>
<dt>Critical</dt><dd><code>pages/QuizSetup.tsx:81</code> A failed load is shown as an empty list.</dd><dd><code>pages/QuizSetup.tsx:655</code> Start is disabled and nothing says why.</dd>
<dt>Noticeable</dt><dd><code>pages/QuizSetup.tsx:253</code> Two stacked gradient banners take about 250px before any content.</dd>
<dt>Ask first</dt><dd>The folder you are in is not in the address, so the Back button leaves the page.</dd>
<dt>Not checked</dt><dd>Performance was not profiled.</dd>
</dl>
<p class="small">Shortened from the report on QuizHub, an open-source quiz app. <a href="${repo}/blob/main/docs/examples/quizhub/report.md">Read all of it</a></p>
</div>
</div></section>`

const shot = (kind, alt) => `<figure><figcaption>${kind === 'before' ? 'Before' : 'After'}</figcaption><img src="/img/quizhub-${kind}-top.avif" width="750" height="1500" loading="lazy" alt="${alt}"></figure>`
const proof = `<section class="part"><div class="wrap two">
<div>
<h2>A real app, treated.</h2>
<p class="intro">QuizHub is an open-source quiz app. We ran the skill on its setup screen and changed nothing by hand.</p>
<ul class="facts">
<li>The score went from 10 to 18 of 24.</li>
<li>The scanner’s findings on this screen went from 39 to 0.</li>
<li>When the topic list failed to load, the screen used to show an empty menu and a dead button. Now it says so and offers Try again.</li>
</ul>
<p class="small">The app’s database was blocked during the run, so both pictures show the same sample data. <a href="/examples/#quizhub">See the whole screen</a></p>
</div>
<div class="pair">
${shot('before', 'QuizHub before: two gradient banners, sparkle icons, emoji folder tiles, a summary box and a gradient Start button')}
${shot('after', 'QuizHub after: a plain Start a quiz title, folders and tests as rows, labeled Topic and Length, and a Start 15-question quiz button')}
</div>
</div></section>`

const at = (score) => ((score / 24) * 100).toFixed(1)
export const runTable = `<div class="scroll" tabindex="0"><table class="runs"><caption>Scores out of 24, and what scanner version 4.0.0 found</caption>
<thead><tr><th scope="col">App</th><th scope="col">Run</th><th scope="col">Score, before to after</th><th scope="col">Findings</th></tr></thead>
${builds.map((build) => `<tbody>${build.runs.map(([from, to, a, b], i) => `<tr>${i === 0 ? `<th scope="rowgroup" rowspan="3"><strong>${build.name}</strong> <span>${build.what}</span></th>` : ''}<td>${i + 1}</td><td><span class="track"><i style="left:${at(from)}%;width:${(at(to) - at(from)).toFixed(1)}%"></i><b style="right:${(100 - at(from) + 1.5).toFixed(1)}%">${from}</b><span class="sr"> to </span><b style="left:${(+at(to) + 1.5).toFixed(1)}%">${to}</b></span></td><td>${a} to ${b}</td></tr>`).join('')}</tbody>`).join('\n')}
</table></div>`

const twelve = `<section class="part"><div class="wrap two">
<div>
<h2>New models hide it better.</h2>
<p class="intro">We asked Claude Opus 5.5 for four apps, three times each, from plain briefs. Not one purple gradient came back. Then the skill treated all twelve.</p>
<p class="intro">Most of what it fixed doesn’t show in a screenshot: an Add button on top of a Water button, buttons cut off at 200% zoom, text too pale to read, no focus ring.</p>
<p class="small">The scores are the skill’s own rating, worked out from the code. <a href="/examples/#twelve">See every brief, before, after and report</a></p>
</div>
${runTable}
</div></section>`

const quoted = ['oops-error', 'buzzword-copy', 'reassurance-note']
const listed = byFamily.map((family) => {
  const all = family.rules.filter((r) => !r.unreleased)
  const shown = all.filter((r) => samples.includes(r.id)).map((r) => (quoted.includes(r.id) ? `“${r.title}”` : r.title[0].toLowerCase() + r.title.slice(1)))
  const rest = all.length - shown.length
  const text = rest ? `${shown.join(', ')} and ${rest} more` : shown.join(', ').replace(/, ([^,]*)$/, ' and $1')
  return { ...family, text: `${text[0].toUpperCase()}${text.slice(1)}.` }
})
const kinds = `<section class="part"><div class="wrap two">
<div>
<h2>${released.length} things it finds in code.</h2>
<p class="intro">Each rule has a page with the reason, a flagged example, a better one and the way to switch it off.</p>
<p class="intro"><a href="/rules/">See all ${released.length} rules</a></p>
</div>
<ul class="kinds">${listed.map((family) => `<li><h3><a href="/rules/#${family.id}">${family.name}</a></h3><p>${esc(family.text)}</p></li>`).join('')}</ul>
</div></section>`

const asks = `<section class="part"><div class="wrap">
<h2>Before you run it.</h2>
<div class="asks">${questions.map(([q, a]) => `<div><h3>${q}</h3><p>${a}</p></div>`).join('')}</div>
</div></section>`

const last = `<section class="last"><div class="wrap">
<h2>Let him look at yours.</h2>
<p class="say">A review takes one line. You get a score, a list with file and line, and an unchanged project.</p>
${install}
</div></section>`

export default [{
  path: '/',
  type: 'website',
  kind: 'page',
  heading: 'Your app looks AI-generated. Van Gogh noticed.',
  title: `${name}: find and fix the AI look of your app`,
  description: 'A free skill for Claude Code, Codex, Cursor and others. It reviews your screens, scores them out of 24 and fixes what makes an app look AI-generated.',
  scripts: ['/assets/lab.js'],
  main: [hero, demo, study, how, proof, twelve, kinds, asks, last].join('\n'),
  jsonld: [
    {
      '@type': 'SoftwareApplication', '@id': `${origin}/#app`, name, url: `${origin}/`, softwareVersion: version,
      applicationCategory: 'DeveloperApplication', operatingSystem: 'macOS, Linux, Windows', license: 'https://opensource.org/license/mit',
      author: { '@id': `${origin}/#maker` }, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, image: `${origin}/img/logo-512.png`,
      downloadUrl: 'https://www.npmjs.com/package/unslop-anything', sameAs: [repo, 'https://www.npmjs.com/package/unslop-anything'],
    },
    {
      '@type': 'FAQPage', '@id': `${origin}/#questions`,
      mainEntity: questions.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/<[^>]+>/g, '') } })),
    },
  ],
}]
