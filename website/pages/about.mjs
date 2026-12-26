import { banner } from '../lib/layout.mjs'
import { name, origin, repo } from '../lib/site.mjs'

export default [{
  path: '/about/',
  title: `Who makes ${name}`,
  heading: 'Who makes this',
  description: `${name} is made by Erkam Yaman in Istanbul with help from more than 130 contributors. How it is paid for and how to get in touch.`,
  kind: 'page',
  jsonld: [{ '@type': 'AboutPage', '@id': `${origin}/about/#page`, url: `${origin}/about/`, name: `Who makes ${name}`, about: { '@id': `${origin}/#maker` } }],
  main: `${banner('Who makes this', 'One maker in Istanbul, and more than 130 people whose changes are in it.')}
<div class="wrap docs">
<article class="prose">
<p>${name} is made by <a href="https://erkamyaman.dev/">Erkam Yaman</a>, a developer in Istanbul, Türkiye. It has been open source since 9 November 2026. <a href="${repo}/graphs/contributors">More than 130 other people</a> have changes in it.</p>
<h2 id="why">Why it exists</h2>
<p>Coding agents make screens that look alike. Changing the colors doesn’t fix that, and <a href="/study/">app reviews</a> complain about other things anyway. So the skill first checks whether people can do what they came for, and then looks at the gradient.</p>
<h2 id="money">How it is paid for</h2>
<p>The skill is free, with an MIT license. <a href="https://github.com/sponsors/erkamyaman">Sponsors</a> help to pay for the work. They get a logo and a link in <a href="${repo}#sponsors">the README</a>, and no say in what the skill recommends. There are also <a href="/pricing/">two paid extras</a>. Nothing that is free today will move into them.</p>
<h2 id="contact">Get in touch</h2>
<ul>
<li>A wrong finding, a bug or an idea: <a href="${repo}/issues/new/choose">open an issue</a>.</li>
<li>Something private, such as a security problem: write to <a href="mailto:hello@rustanything.ai">hello@rustanything.ai</a>.</li>
</ul>
<h2 id="more">Also made by Erkam</h2>
<ul>
<li><a href="https://rustanything.ai/">Rust Anything</a> moves code to Rust piece by piece and compares every piece with the original.</li>
<li><a href="https://github.com/erkamyaman/safe-anything">Safe Anything</a> looks for security problems in a project.</li>
<li><a href="https://github.com/erkamyaman/is-agent-ready">Is Agent Ready</a> checks whether a website works for AI agents.</li>
<li><a href="https://github.com/erkamyaman/blood-native">Blood Native</a> builds iPhone and Android apps in the Blood language. It is an early alpha.</li>
</ul>
</article>
</div>`,
}]
