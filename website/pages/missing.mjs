import { banner } from '../lib/layout.mjs'
import { name } from '../lib/site.mjs'

export default {
  path: '/404/',
  title: `Page not found | ${name}`,
  description: 'There is no page at this address.',
  index: false,
  main: `${banner('This page isn’t here.', 'The address is old, or has a typo in it.')}
<div class="wrap docs"><article class="prose">
<p>These are:</p>
<ul>
<li><a href="/">The home page</a></li>
<li><a href="/docs/">The docs</a></li>
<li><a href="/rules/">The rules</a></li>
<li><a href="/examples/">Before and after</a></li>
</ul>
</article></div>`,
}
