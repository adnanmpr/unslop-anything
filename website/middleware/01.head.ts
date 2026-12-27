import { defineMiddleware } from 'void'
import { jsonld } from '../lib/jsonld'
import { NAME, ORIGIN } from '../lib/site'
import { search } from '../worker/site.mjs'

declare module 'void' {
  interface CloudContextVariables {
    shared: { path: string }
  }
}

const decode = (text: string) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(?:39|x27);/g, "'").replace(/&amp;/g, '&')
const encode = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const newTabs = (html: string) =>
  html.replace(/(<a href="mailto:[^"]+") target="_blank" rel="noreferrer"/g, '$1').replace(/<a ([^>]*href="https?:\/\/[^"]+"[^>]*)>([\s\S]*?)<\/a>/g, (link, attributes: string, text: string) => {
    if (attributes.includes(`href="${ORIGIN}/`) || text.includes('new tab')) return link
    const target = attributes.includes('target=') ? '' : ' target="_blank" rel="noopener"'
    return `<a ${attributes}${target}>${text}<span class="sr-only"> (opens in a new tab)</span></a>`
  })

export default defineMiddleware(async (c, next) => {
  const { path } = c.req
  const found = !path.startsWith('/404')
  const listed = found && path !== '/start/'
  c.set('shared', { path })
  c.set('headDefaults', {
    ...(path === '/' && { titleTemplate: '' }),
    meta: [
      { property: 'og:type', content: path === '/' ? 'website' : 'article' },
      ...(found
        ? [
            { property: 'og:url', content: ORIGIN + path },
            { name: 'agent:instructions', content: search.instructions },
            { name: 'agent:endpoint', content: search.endpoint },
            { name: 'agent:method', content: search.method },
          ]
        : []),
      ...(listed ? [] : [{ name: 'robots', content: 'noindex' }]),
    ],
    link: found
      ? [
          { rel: 'canonical', href: ORIGIN + path },
          { rel: 'alternate', type: 'text/markdown', href: `${path}index.md` },
          { rel: 'alternate', type: 'text/plain', href: '/llms.txt', title: 'All pages, for agents' },
          { rel: 'alternate', type: 'application/json', href: '/rules.json', title: 'All rules' },
        ]
      : [],
  })
  await next()

  const { res } = c
  if (!res.headers.get('content-type')?.includes('text/html')) return
  const html = await res.text()
  const end = html.indexOf('</head>')
  const head = html.slice(0, end)
  const title = decode(/<title>([\s\S]*?)<\/title>/.exec(head)?.[1] ?? NAME)
  const description = decode(/<meta name="description" content="([^"]*)"/.exec(head)?.[1] ?? '')
  const social = `<meta property="og:title" content="${encode(title)}"><meta property="og:description" content="${encode(description)}">`
  const data = found ? `<script type="application/ld+json">${JSON.stringify(jsonld(path, title.replace(` | ${NAME}`, ''), description)).replace(/</g, '\\u003c')}</script>` : ''
  const body = newTabs(html.slice(end)).replace(/<a class="header-anchor" href="#([^"]+)" aria-hidden="true">#<\/a>/g, '<a class="header-anchor" href="#$1" aria-labelledby="$1"></a>')
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  c.res = new Response(head + social + data + body, { status: res.status, headers })
})
