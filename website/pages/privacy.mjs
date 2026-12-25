import { banner } from '../lib/layout.mjs'
import { name, updated } from '../lib/site.mjs'

const day = new Date(updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export default [{
  path: '/privacy/',
  title: `Privacy | ${name}`,
  heading: 'Privacy',
  description: 'This site has no accounts, no forms, no cookies and no analytics. What your browser keeps, what the host sees and who to ask.',
  kind: 'page',
  main: `${banner('Privacy', 'No accounts, no forms, no cookies and no analytics.')}
<div class="wrap docs">
<article class="prose">
<p>Last updated: ${day}</p>
<h2>In your browser</h2>
<p>If you press the Day or Night button, your browser saves the choice in local storage under the name <code>theme</code>. It stays on your device.</p>
<p>The playground on the home page scans code inside your browser. The code you type or paste is not sent to us or anyone else.</p>
<h2>On the server</h2>
<p>Cloudflare hosts this site. To deliver a page and to stop attacks, it processes your IP address, the address of the page and the details your browser sends with every request. <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare’s privacy policy</a> says how long it keeps them. We keep no logs of our own.</p>
<p>When an agent uses the search address or the MCP server, its words are used to find the answer and are not saved.</p>
<h2>The skill and the scanner</h2>
<p>Both run on your computer, and the scanner makes no network calls. Three others are involved when you use them:</p>
<ul>
<li>npm or GitHub sees a request when you install or update.</li>
<li>Your coding agent sends code to the company behind it, under that company’s terms.</li>
<li>GitHub runs the action if you add it to your repository.</li>
</ul>
<h2>Who is responsible</h2>
<p>Erkam Yaman, Istanbul, Türkiye. Write to <a href="mailto:hello@rustanything.ai">hello@rustanything.ai</a> with a question or to ask what we hold about you. You can also complain to your data protection authority.</p>
</article>
</div>`,
}]
