import { esc } from './text.mjs'
import { name, origin, repo, updated } from './site.mjs'
import { search } from '../worker/site.mjs'

const nav = [
  ['/docs/', 'Docs'],
  ['/rules/', 'Rules'],
  ['/examples/', 'Examples'],
  ['/study/', 'Study'],
  ['/pricing/', 'Pricing'],
  [repo, 'GitHub'],
]

export const command = (text, label) => `<div class="cmd"><code>${esc(text)}</code><button type="button" data-copy="${esc(text)}" aria-label="Copy ${label}" hidden>Copy</button></div>`

export function layout({ path, title, description, main, type = 'article', jsonld = [], scripts = [], index = true }) {
  const url = origin + path
  const graph = [
    {
      '@type': 'WebSite', '@id': `${origin}/#site`, url: `${origin}/`, name, inLanguage: 'en',
      publisher: { '@id': `${origin}/#maker` },
    },
    { '@type': 'Person', '@id': `${origin}/#maker`, name: 'Erkam Yaman', url: 'https://erkamyaman.dev/', sameAs: ['https://github.com/erkamyaman'] },
    ...jsonld,
  ]
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${index ? `<link rel="canonical" href="${url}">
<link rel="alternate" type="text/markdown" href="${path}index.md">
<link rel="alternate" type="text/plain" href="/llms.txt" title="All pages, for agents">
<link rel="alternate" type="application/json" href="/rules.json" title="All rules">
<meta name="agent:instructions" content="${search.instructions}">
<meta name="agent:endpoint" content="${search.endpoint}">
<meta name="agent:method" content="${search.method}">` : '<meta name="robots" content="noindex">'}
<link rel="icon" href="/img/logo-48.png" sizes="48x48">
<link rel="icon" href="/img/logo-512.png" sizes="512x512">
<link rel="apple-touch-icon" href="/img/logo-180.png">
<link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
<script src="/assets/theme.js"></script>
<script src="/assets/site.js" defer></script>${scripts.map((s) => `\n<script src="${s}" defer></script>`).join('')}
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${name}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${index ? `<meta property="og:url" content="${url}">
` : ''}<meta property="og:image" content="${origin}/img/card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Van Gogh in a straw hat frowning at a phone with a purple screen, next to the words: Your app looks AI-generated.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:creator" content="@erkamyaman_ng">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<svg class="filters" width="0" height="0" aria-hidden="true"><filter id="paint" x="-2%" y="-5%" width="104%" height="110%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".5 .16" numOctaves="3" seed="5" result="t"/><feDiffuseLighting in="t" lighting-color="#fff" surfaceScale="1.7" result="l"><feDistantLight azimuth="235" elevation="58"/></feDiffuseLighting><feComposite in="d" in2="l" operator="arithmetic" k1="1.3"/></filter></svg>
<header class="top"><div class="wrap">
<a class="brand" href="/"><img src="/img/logo-96.png" width="44" height="44" alt=""><span>${name}</span></a>
<nav aria-label="Main">${nav.map(([href, label]) => `<a href="${href}"${path === href ? ' aria-current="page"' : path.startsWith(href) ? ' aria-current="true"' : ''}>${label}</a>`).join('')}</nav>
<button type="button" class="theme" hidden>Night</button>
</div></header>
<main id="main">
${main}
</main>
<footer class="foot"><div class="wrap">
<div class="foot-in">
<p class="for">Dedicated to Vincent van Gogh, who was not seen, had to be seen, and saw an awful lot more than human eyes could possibly bear. Rest under the starry, starry night.</p>
<nav aria-label="Footer"><ul>
<li><a href="/docs/install/">Install</a></li>
<li><a href="/docs/commands/">Commands</a></li>
<li><a href="/docs/scan/">The scanner</a></li>
<li><a href="/docs/limits/">What it can’t do</a></li>
</ul><ul>
<li><a href="${repo}/releases">Releases</a></li>
<li><a href="${repo}/issues">Report a wrong finding</a></li>
<li><a href="https://github.com/sponsors/erkamyaman">Sponsor</a></li>
<li><a href="/docs/agents/">For agents</a></li>
</ul><ul>
<li><a href="/study/">The study</a></li>
<li><a href="/about/">Who makes this</a></li>
<li><a href="/privacy/">Privacy</a></li>
<li><a href="${repo}/blob/main/LICENSE">MIT license</a></li>
<li><a href="https://rustanything.ai/">Rust Anything</a></li>
</ul></nav>
</div>
<p class="small">Made in Türkiye by <a href="https://erkamyaman.dev/">Erkam Yaman</a>. There is no Unslop Anything coin or token. Anyone selling one has nothing to do with this project. Page updated <time datetime="${updated}">${new Date(updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</time>.</p>
</div></footer>
</body>
</html>
`
}

export const banner = (heading, lead = '') => `<section class="sky banner"><div class="wrap"><h1 class="paint">${heading}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</div></section>`
