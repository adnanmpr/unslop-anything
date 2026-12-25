import { banner } from '../lib/layout.mjs'
import { name, origin, repo, research, share } from '../lib/site.mjs'
import { themes } from '../content/data.mjs'

const { corpus, fourStar, platforms } = research
const number = (n) => n.toLocaleString('en')
const percent = (n) => `${Math.round(n * 100)}%`
const exact = (n) => `${(n * 100).toFixed(1)}%`
const cell = (store, id, label) => {
  const { share, ci: [low, high] } = platforms[store].estimates[id].reference
  return `<td data-label="${label}">${exact(share)} <span>${percent(low)} to ${percent(high)}</span></td>`
}
const four = (store) => exact(fourStar[store].estimates.missing_feature.four.share)
const apps = corpus.platforms.apple.apps + corpus.platforms.play.apps
const total = number(corpus.totals.corpus)

const table = `<table class="themes"><caption>The share of low-rated reviews that mention each complaint. The range next to it is the 95% interval. One review can mention several, so the columns add up to more than 100%.</caption>
<thead><tr><th scope="col">Complaint</th><th scope="col">App Store</th><th scope="col">Google Play</th></tr></thead>
<tbody>${themes.map(([id, title, more]) => `<tr><th scope="row"><strong>${title}</strong> <span>${more}</span></th>${cell('apple', id, 'App Store')}${cell('play', id, 'Google Play')}</tr>`).join('')}</tbody></table>`

const description = `A study of ${total} reviews of ${number(apps)} apps: what low-rated App Store and Google Play reviews complain about, how it was measured and where it is weak.`

export default [{
  path: '/study/',
  title: `What app reviews complain about | ${name}`,
  heading: 'What people complain about',
  description,
  kind: 'page',
  jsonld: [{
    '@type': 'Dataset', '@id': `${origin}/study/#data`, name: 'What low-rated app reviews complain about', description,
    url: `${origin}/study/`, creator: { '@id': `${origin}/#maker` }, datePublished: research.generatedAt.slice(0, 10), license: 'https://opensource.org/license/mit', isAccessibleForFree: true,
    distribution: { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${repo}/blob/main/research/results/summary.json` },
  }],
  main: `${banner('What people complain about', `${total} reviews of ${number(apps)} apps from the App Store and Google Play. What the low-rated ones say, how it was measured and where it is weak.`)}
<div class="wrap docs study">
<article class="prose">
<h2 id="complaints">What low-rated reviews say</h2>
<p>These are the numbers from 1,200 reviews with three stars or fewer, 600 from each store, drawn at random and labeled one by one by Claude.</p>
${table}
<p>Five of these are things a design pass can fix: interruptions, things people can’t find, moved buttons, AI in the way and screens that don’t fit. About a quarter of the reviews mention at least one of them, ${share('apple', 'design_addressable')}% on the App Store and ${share('play', 'design_addressable')}% on Google Play.</p>
<p>That is why ${name} looks at the task first and at the gradient second. “Purple gradient” came up once in all ${total} reviews, from someone who asked for it back.</p>

<h2 id="four-stars">What people miss in an app they like</h2>
<p>Claude also labeled 150 four-star reviews from each store. On the App Store, the most common wish there is a feature the app doesn’t have (${four('apple')}). On Google Play it is ${four('play')}, behind things that are broken.</p>

<h2 id="method">How it was done</h2>
<ul>
<li>The apps come from the free charts of 21 categories: ${number(corpus.platforms.apple.apps)} apps on the App Store and ${number(corpus.platforms.play.apps)} on Google Play.</li>
<li>The reviews come from 20 countries where people mostly write in English, and from the 24 months before we collected them. No reviewer names were stored.</li>
<li>The 1,500 sampled reviews were labeled against written definitions of fifteen complaints: what a review says, without guessing the cause.</li>
<li>A simple rule program then labeled all of the reviews. Its mistakes were measured against the sample, and its numbers are published next to it.</li>
</ul>

<h2 id="limits">Where it is weak</h2>
<ul>
<li>No person checked the labels, and each review was labeled once.</li>
<li>People who leave one star are not a random group of users.</li>
<li>Only apps from the top charts are in it. Your app may get other complaints.</li>
<li>Google Play shows fewer old reviews of busy apps, so compare the two stores with care.</li>
</ul>

<h2 id="data">Check it yourself</h2>
<p>The <a href="${repo}/blob/main/research/README.md">full method</a>, <a href="${repo}/blob/main/research/results/summary.md">all results</a> and the <a href="${repo}/tree/main/research">code that collected the reviews</a> are on GitHub. The review texts are not published.</p>
</article>
</div>`,
}]
