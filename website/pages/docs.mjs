import { readFileSync } from 'node:fs'
import { banner } from '../lib/layout.mjs'
import { markdown } from '../lib/text.mjs'
import { origin, released, repo, updated, version } from '../lib/site.mjs'

const order = ['start', 'install', 'first-visit', 'commands', 'score', 'chart', 'styles', 'scan', 'ci', 'hook', 'record', 'limits', 'agents']

const docs = order.map((file) => {
  const source = readFileSync(new URL(`../content/docs/${file}.md`, import.meta.url), 'utf8')
    .replaceAll('{{released}}', released.length)
    .replaceAll('{{version}}', version)
  const [head, ...rest] = source.split('\n---\n')
  const meta = Object.fromEntries(head.split('\n').map((line) => /^(\w+): (.*)$/.exec(line).slice(1)))
  return { ...meta, file, ...markdown(rest.join('\n---\n')) }
})

const side = (current) => {
  const groups = Map.groupBy(docs, (doc) => doc.group)
  return `<details class="side" data-agent="skip"><summary>All docs pages</summary><nav aria-label="Docs">${[...groups].map(([group, list]) => `<h2>${group}</h2><ul>${list.map((doc) => `<li><a href="${doc.path}"${doc === current ? ' aria-current="page"' : ''}>${doc.nav}</a>${doc === current && doc.headings.length > 2 ? `<ul>${doc.headings.map((h) => `<li><a href="#${h.id}">${h.text}</a></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`).join('')}</nav></details><script src="/assets/side.js"></script>`
}

export default docs.map((doc, i) => {
  const next = docs[i + 1]
  return {
    path: doc.path,
    title: doc.file === 'start' ? 'Unslop Anything docs: start here' : `${doc.title} | Unslop Anything docs`,
    heading: doc.title,
    description: doc.description,
    kind: 'docs',
    jsonld: [
      { '@type': 'TechArticle', '@id': `${origin}${doc.path}#article`, headline: doc.title, description: doc.description, dateModified: updated, author: { '@id': `${origin}/#maker` }, isPartOf: { '@id': `${origin}/#site` } },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Docs', item: `${origin}/docs/` }, ...(doc.file === 'start' ? [] : [{ '@type': 'ListItem', position: 2, name: doc.title, item: origin + doc.path }])] },
    ],
    main: `${banner(doc.title, doc.description)}
<div class="wrap docs">
${side(doc)}
<article class="prose">
${doc.html}
<p class="after" data-agent="skip">${next ? `<a class="next" href="${next.path}">Next: ${next.nav}</a>` : ''}<a href="${repo}/edit/main/website/content/docs/${doc.file}.md">Edit this page on GitHub</a></p>
</article>
</div>`,
  }
})
