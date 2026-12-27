import data from 'virtual:site-data'
import Contents from '../components/docs/Contents'
import { studyHeadings } from '../lib/headings'
import { NAME, REPO } from '../lib/site'

const { complaints, fixable, research } = data
const { corpus, fourStar, platforms } = research
const number = (n: number) => n.toLocaleString('en')
const exact = (n: number) => `${(n * 100).toFixed(1)}%`
const total = number(corpus.totals.corpus)
const four = (store: 'apple' | 'play') => exact(fourStar[store].estimates.missing_feature.four.share)

const Head = ({ id }: { id: string }) => <h2 id={id}>{studyHeadings.find((heading) => heading.id === id)?.text}</h2>
const Cell = ({ store, id }: { store: 'apple' | 'play'; id: string }) => {
  const { share, ci: [low, high] } = platforms[store].estimates[id].reference
  return (
    <td>
      <strong className="tabular-nums">{exact(share)}</strong>
      <span className="sr-only">, </span><span className="block text-sm whitespace-nowrap text-muted">{Math.round(low * 100)}% to {Math.round(high * 100)}%</span>
    </td>
  )
}

export default function Study() {
  return (
    <>
      <h1>What people complain about</h1>
      <p className="lead">{total} reviews of {number(corpus.platforms.apple.apps + corpus.platforms.play.apps)} apps from the App Store and Google Play. What the low-rated ones say, how it was measured and where it is weak.</p>
      <Contents headings={studyHeadings} />
      <Head id="complaints" />
      <p>These are the numbers from 1,200 reviews with three stars or fewer, 600 from each store, drawn at random and labeled one by one by Claude.</p>
      <table>
        <caption>The share of low-rated reviews that mention each complaint, and the 95% interval under it. One review can mention several, so the columns add up to more than 100%.</caption>
        <thead><tr><th scope="col">Complaint</th><th scope="col">App Store</th><th scope="col">Google Play</th></tr></thead>
        <tbody>
          {complaints.map(({ id, name, more }) => (
            <tr key={id}>
              <th scope="row"><span className="block font-semibold">{name}<span className="sr-only">.</span></span>{' '}<span className="text-sm font-normal text-muted">{more}</span></th>
              <Cell store="apple" id={id} />
              <Cell store="play" id={id} />
            </tr>
          ))}
        </tbody>
      </table>
      <p>Five of these are things a design pass can fix: interruptions, things people can’t find, moved buttons, AI in the way and screens that don’t fit. About a quarter of the reviews mention at least one of them, {fixable.apple}% on the App Store and {fixable.play}% on Google Play.</p>
      <p>That is why {NAME} looks at the task first and at the gradient second. “Purple gradient” came up once in all {total} reviews, from someone who asked for it back.</p>
      <Head id="four-stars" />
      <p>Claude also labeled 150 four-star reviews from each store. On the App Store, the most common wish there is a feature the app doesn’t have ({four('apple')}). On Google Play it is {four('play')}, behind things that are broken.</p>
      <Head id="method" />
      <ul>
        <li>The apps come from the free charts of 21 categories: {number(corpus.platforms.apple.apps)} apps on the App Store and {number(corpus.platforms.play.apps)} on Google Play.</li>
        <li>The reviews come from 20 countries where people mostly write in English, and from the 24 months before we collected them. No reviewer names were stored.</li>
        <li>The 1,500 sampled reviews were labeled against written definitions of fifteen complaints: what a review says, without guessing the cause.</li>
        <li>A simple rule program then labeled all of the reviews. Its mistakes were measured against the sample, and its numbers are published next to it.</li>
      </ul>
      <Head id="limits" />
      <ul>
        <li>No person checked the labels, and each review was labeled once.</li>
        <li>People who leave one star are not a random group of users.</li>
        <li>Only apps from the top charts are in it. Your app may get other complaints.</li>
        <li>Google Play shows fewer old reviews of busy apps, so compare the two stores with care.</li>
      </ul>
      <Head id="data" />
      <p>The <a href={`${REPO}/blob/main/research/README.md`}>full method</a>, <a href={`${REPO}/blob/main/research/results/summary.md`}>all results</a> and the <a href={`${REPO}/tree/main/research`}>code that collected the reviews</a> are on GitHub. The review texts are not published.</p>
    </>
  )
}
