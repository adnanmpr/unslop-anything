import { banner } from '../lib/layout.mjs'
import { name, repo } from '../lib/site.mjs'
import { builds } from '../content/data.mjs'
import { runTable } from './home.mjs'

const source = `${repo}/blob/main/docs/examples`
const figure = (src, width, height, caption, alt) => `<figure><figcaption>${caption}</figcaption><img src="/img/${src}" width="${width}" height="${height}" loading="lazy" alt="${alt}"></figure>`

const build = (b) => `<section class="build" id="${b.id}">
<div><h3>${b.name}, ${b.what}</h3><p>${b.changed}</p>
<ul class="links">${b.runs.map((_, i) => `<li>Run ${i + 1}: <a href="${source}/opus-5.5/${b.id}/run${i + 1}/before.html">before</a>, <a href="${source}/opus-5.5/${b.id}/run${i + 1}/after.html">after</a>, <a href="${source}/opus-5.5/${b.id}/run${i + 1}/report.md">report</a></li>`).join('')}</ul></div>
<div class="pair ${b.kind}">${figure(`${b.id}-before.avif`, ...b.size, 'Before', b.before)}${figure(`${b.id}-after.avif`, ...b.size, 'After', b.after)}</div>
</section>`

export default [{
  path: '/examples/',
  title: `Before and after | ${name}`,
  heading: 'Before and after',
  description: 'A real open-source app and twelve screens by Claude Opus 5.5, before and after a treatment, with every report.',
  kind: 'page',
  main: `${banner('Before and after', 'One real app and twelve generated screens. Nothing was changed by hand, and every report is on GitHub.')}
<div class="wrap examples">
<section id="quizhub">
<div class="two">
<div class="prose">
<h2>QuizHub, a real app</h2>
<p><a href="https://github.com/ramkrishnajha5/QuizHub">QuizHub</a> is an open-source quiz app by ramkrishnajha5, built with React and Tailwind. We typed “treat the quiz setup screen” and let the skill work.</p>
<ul>
<li>The score went from 10 to 18 of 24.</li>
<li>The scanner’s findings on this screen went from 39 to 0. Six patterns stayed on purpose, each with a comment that says why.</li>
<li>A failed load used to show an empty menu and a dead button. Now the screen says what failed and offers Try again.</li>
<li>Two banners, a summary box and a feature card are gone. The tests people come for start near the top.</li>
</ul>
<h2>What it left for the owner</h2>
<p>Three changes would alter how data loads, so it only described them. The biggest: when the question service is down, the team’s own tests disappear as well, because both loads share one <code>Promise.all</code>.</p>
<p>The app’s database and question service were blocked during the run. The folders, tests and topics in both pictures are the same sample data.</p>
<p><a href="${source}/quizhub/report.md">Read the report</a> or <a href="${source}/quizhub/treatment.diff">see the code change</a></p>
</div>
<div class="pair">
${figure('quizhub-before.avif', 750, 3967, 'Before', 'The whole QuizHub setup screen before: two gradient banners, folder cards with emoji tiles, a topic menu, number tiles, a summary box, a gradient Start button and a features card')}
${figure('quizhub-after.avif', 750, 2457, 'After', 'The whole QuizHub setup screen after: a plain title, tests in a simple list, a labeled topic menu and length choice, one Start button and a short note')}
</div>
</div>
</section>
<section id="twelve">
<div class="two">
<div class="prose">
<h2>Twelve screens by Claude Opus 5.5</h2>
<p>We asked for four apps, three times each, from plain briefs without a word about style. Then we ran a treatment on all twelve.</p>
<p>In one Fernly run the Add button sat on top of a plant’s Water button. In one Dockline run nothing below 1200 px could be scrolled to, so at 200% zoom the Call and Text buttons were cut off. Across the runs it fixed pale text, small touch targets, missing focus rings and buttons without a name.</p>
<p class="small">The scores are the skill’s own rating. No browser or phone simulator ran during these treatments, so they were worked out from the code.</p>
</div>
${runTable}
</div>
<p class="small shots">The pictures show the first run of each app.</p>
${builds.map(build).join('\n')}
</section>
</div>`,
}]
