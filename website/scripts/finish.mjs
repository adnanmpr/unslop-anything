import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { files } from './agents.mjs'
import { fill, rules, siteData } from './site-data.mjs'
import { decode, toMarkdown } from './text.mjs'
import { docsNav, mainNav } from '../content/nav.mjs'
import { origin, search } from '../worker/site.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const dist = join(root, 'dist/client')
const updated = /UPDATED = '([^']+)'/.exec(readFileSync(join(root, 'lib/site.ts'), 'utf8'))[1]
const write = (path, data) => {
  mkdirSync(dirname(join(dist, path)), { recursive: true })
  writeFileSync(join(dist, path), data)
}
const levels = { critical: 'Critical', noticeable: 'Noticeable', minor: 'Minor' }
const { families } = siteData()
const fence = (code, file) => `\`\`\`${file.split('.').pop()}\n${code}\n\`\`\``
const absolute = (text) => text.replace(/\]\(([/#][^)]*)\)/g, (_, link) => `](${origin}${link})`)

rmSync(join(dist, '.vite'), { recursive: true, force: true })

const copy = readFileSync(join(root, 'lib/copy.js'), 'utf8')
const copyPath = `/assets/copy-${createHash('sha256').update(copy).digest('hex').slice(0, 8)}.js`
write(copyPath, copy)

const ruleText = (rule) => `# ${rule.title}

${rule.why}

- Level: ${levels[rule.severity]}
- Group: ${families.find(({ id }) => id === rule.family).name}
- Checked in: ${rule.where}
- Files: ${rule.files}
- Rule: \`${rule.id}\`${rule.unreleased ? '\n- Comes with the next release' : ''}

## How to fix it

${rule.fix}

What it flags:

${fence(rule.bad, rule.file)}

What it accepts:

${fence(rule.good, rule.file)}

## What the scanner says

> ${rule.message}

## Keep it on purpose

Put this comment on the same line or the line above:

${fence(rule.silence, 'x.text')}

To allow it in the whole project, add \`${rule.id}\` to [the config file](${origin}/docs/scan/#silence-a-rule-or-a-folder).`

function textOf(path, html, heading, description) {
  const rule = rules.find((item) => item.path === path)
  if (rule) return ruleText(rule)
  const source = join(root, 'pages', path === '/docs/' ? 'docs/index.md' : `${path.slice(1, -1)}.md`)
  if (existsSync(source)) return absolute(`# ${heading}\n\n${description}\n\n${fill(readFileSync(source, 'utf8')).replace(/^---[\s\S]*?\n---\n+/, '').replace(/^<div.*<\/div>$/gm, (block) => toMarkdown(block, origin)).trim()}`)
  return toMarkdown(/<main[^>]*>([\s\S]*)<\/main>/.exec(html)[1], origin)
}

const joined = (text) => text.replace(/-+(?:&[^;]+;|[^\s-])/g, '<span class="keep">$&</span>')
const wrapped = (html) => html.replace(/<pre[^>]*><code>[\s\S]*?<\/code>/g, (block) => block.replace(/(?:\s*<span class="line"><\/span>)*\s*<\/code>$/, '</code>').replace(/<span class="line">(.*?)<\/span>(?=\n|<\/code>)/g, (_, rest) => {
  const text = rest.replace(/<[^>]+>/g, '')
  const spaces = /^ */.exec(text)[0].length
  return `<span class="line"${spaces ? ` style="--in:${spaces}"` : ''}>${text.replace(/\S+/g, (word) => `<span class="word">${joined(word.replace(/\/(?=[^/])/g, '/<wbr>'))}</span>`)}</span>`
})).replace(/<code>([^<\n]+)<\/code>/g, (_, text) => {
  return `<code${decode(text).length <= 24 ? ' class="short"' : ''}>${joined(text)}</code>`
})

const labelled = (html) => html.replace(/<table>(?:(?!<\/table>|scope="row")[\s\S])*<\/table>/g, (table) => {
  const heads = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(([, text]) => text.replace(/<[^>]+>/g, ''))
  return table.replace('<table>', '<table class="stacks">').replace(/<tr>[\s\S]*?<\/tr>/g, (row) => {
    let at = 0
    return row.replace(/<td\b/g, () => (at++ && heads.length > 2 ? `<td data-label="${heads[at - 1]}"` : '<td'))
  })
})

const documents = readdirSync(dist, { recursive: true }).filter((file) => file.endsWith('.html')).sort()
const pages = documents.map((file) => {
  let html = readFileSync(join(dist, file), 'utf8').replace(/<script>window\.__voidMdCopy[\s\S]*?<\/script>/g, '')
  html = labelled(wrapped(html))
  if (html.includes('class="copy"')) html = html.replace('</body>', `<script type="module" src="${copyPath}"></script></body>`)
  const inline = /<script(?![^>]*(?:src=|type="application\/))[^>]*>/.exec(html)
  if (inline) throw new Error(`${file} has a script in the page: ${html.slice(inline.index, inline.index + 120)}`)
  writeFileSync(join(dist, file), html)
  if (file === '404.html') return { path: '/404/', html }
  const path = `/${file.slice(0, -'index.html'.length)}`
  const plain = (match) => decode((match?.[1] ?? '').replace(/<a class="header-anchor[\s\S]*?<\/a>|<[^>]+>/g, '')).trim()
  const title = plain(/<title>([\s\S]*?)<\/title>/.exec(html))
  const heading = plain(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html))
  const description = plain(/<meta name="description" content="([^"]*)"/.exec(html))
  if (!title || !heading || !description) throw new Error(`${file} needs a title, a heading and a description`)
  const kind = path.startsWith('/docs/') ? 'docs' : /^\/rules\/./.test(path) ? 'rule' : 'page'
  return { path, kind, title, heading, description, html, text: textOf(path, html, heading, description) }
})
const order = ['/', '/docs/', '/docs/install/', '/docs/first-visit/', '/docs/commands/', '/docs/score/', '/docs/chart/', '/docs/styles/', '/docs/scan/', '/docs/ci/', '/docs/hook/', '/docs/record/', '/docs/limits/', '/docs/agents/', '/rules/', ...rules.map(({ path }) => path)]
const place = ({ path }) => (order.includes(path) ? order.indexOf(path) : order.length)
const shown = pages.filter(({ text }) => text).sort((a, b) => place(a) - place(b))
const listed = shown.filter(({ html }) => !html.includes('<meta name="robots" content="noindex"'))

for (const page of shown) {
  write(join(page.path, 'index.md'), `---\ntitle: ${JSON.stringify(page.heading)}\ndescription: ${JSON.stringify(page.description)}\nurl: ${origin}${page.path}\nagent:\n  instructions: ${JSON.stringify(search.instructions)}\n  endpoint: ${JSON.stringify(search.endpoint)}\n  method: ${search.method}\n---\n\n${page.text}\n`)
}

const data = rules.map((rule) => ({
  id: rule.id, title: rule.title, family: rule.family, severity: rule.severity, url: origin + rule.path, why: rule.why, message: rule.message, fix: rule.fix,
  file: rule.file, flagged: rule.bad, better: rule.good, silence: rule.silence, unreleased: rule.unreleased,
}))
for (const [path, content] of Object.entries(files(listed, data, updated))) write(path, content)

const words = (text) => text.replace(/```[\s\S]*?```/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*`|]|---+/g, ' ').replace(/\s+/g, ' ').trim()
const names = new Map([{ title: 'Home', path: '/' }, ...mainNav, ...docsNav.flatMap(({ items }) => items)].map(({ title, path }) => [path, title]))
write('search-index.json', JSON.stringify(listed.map(({ path, heading, description, html, text }) => ({
  path, title: names.get(path) ?? heading, description,
  headings: path.startsWith('/rules/') && path !== '/rules/' ? [] : [...html.matchAll(/<h2 id="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/g)].map(([, id, inner]) => ({ id, text: decode(inner.replace(/<a class="header-anchor[\s\S]*?<\/a>|<[^>]+>/g, '')).trim() })),
  body: words(text).slice(0, 6000),
}))))

rmSync(join(root, '.cloudflare'), { recursive: true, force: true })
const deploy = join(root, '.wrangler/deploy')
mkdirSync(deploy, { recursive: true })
writeFileSync(join(deploy, 'config.json'), `${JSON.stringify({ configPath: '../../worker/wrangler.jsonc' })}\n`)

const broken = []
const idsOf = Object.fromEntries(pages.map(({ path, html }) => [path, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]))]))
for (const page of pages) {
  for (const [, link] of page.html.replace(/<script type="application[\s\S]*?<\/script>/g, '').matchAll(/\s(?:href|src|srcset|srcSet)="([^"]+)"/g)) {
    for (const part of decode(link).split(/,\s+/)) {
      const url = new URL(part.trim().split(' ')[0], origin + page.path)
      if (url.origin !== origin || url.pathname === '/mcp') continue
      const file = join(dist, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '')
      if (url.pathname !== page.path && !existsSync(file)) broken.push(`${page.path} links to ${url.pathname}, which does not exist`)
      else if (url.hash && !idsOf[url.pathname]?.has(url.hash.slice(1))) broken.push(`${page.path} links to ${url.pathname}${url.hash}, which has no such heading`)
    }
  }
}
for (const key of ['title', 'heading', 'description']) {
  const seen = new Map()
  for (const page of shown) {
    if (seen.has(page[key])) broken.push(`${page.path} and ${seen.get(page[key])} share a ${key}`)
    seen.set(page[key], page.path)
  }
}
if (broken.length) {
  console.error([...new Set(broken)].join('\n'))
  process.exit(1)
}
console.log(`${shown.length} pages, ${listed.length} in the sitemap`)
