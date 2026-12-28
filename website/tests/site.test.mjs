import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import worker, { prefersMarkdown } from '../worker/index.mjs'
import { origin, tools } from '../worker/site.mjs'
import { assets } from '../scripts/assets.mjs'
import { detector, released, rules, version } from '../scripts/site-data.mjs'
import { patients, samples } from '../content/data.mjs'
import { docsNav, mainNav } from '../content/nav.mjs'
import { clean } from '../content/pricing.mjs'

const dist = fileURLToPath(new URL('../dist/client/', import.meta.url))
const read = (path) => readFileSync(join(dist, path), 'utf8')
const plain = (html) => html.replace(/<!--[\s\S]*?-->|<[^>]+>/g, '')
const get = (path, headers = {}, more = {}) => worker.fetch(new Request(origin + path, { headers, ...more }), { ASSETS: assets })
const call = async (method, params, headers = {}) => {
  const response = await get('/mcp', { 'content-type': 'application/json', ...headers }, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  return response.json()
}

test('every rule finds its flagged example and accepts the better one', () => {
  for (const rule of rules) {
    const found = (code) => detector.scanSource(code, rule.file, { kind: rule.kind ?? 'web' }).filter((f) => f.rule === rule.id)
    assert.ok(found(rule.bad).length, `${rule.id} misses its flagged example`)
    assert.equal(found(rule.good).length, 0, `${rule.id} flags its better example`)
  }
})

test('the comment on a rule page silences the rule', () => {
  const data = JSON.parse(read('rules.json'))
  assert.equal(data.released, released.length)
  for (const rule of data.rules) {
    const kind = rules.find((r) => r.id === rule.id).kind ?? 'web'
    const lines = rule.flagged.split('\n')
    const hits = new Set(detector.scanSource(rule.flagged, rule.file, { kind }).filter((f) => f.rule === rule.id).map((f) => f.line))
    const code = lines.map((line, i) => (hits.has(i + 1) ? `${rule.silence}\n${line}` : line)).join('\n')
    assert.equal(detector.scanSource(code, rule.file, { kind }).filter((f) => f.rule === rule.id).length, 0, rule.id)
  }
})

test('the samples on the home page are released rules', () => {
  for (const id of samples) assert.ok(released.some((r) => r.id === id), id)
})

test('treated screens are clean and the others are not', () => {
  for (const { id } of patients) {
    const count = (kind) => detector.scanSource(readFileSync(new URL(`../content/patients/${id}.${kind}.html`, import.meta.url), 'utf8'), `${id}.html`, { kind: 'web' }).length
    assert.ok(count('before') > 0, id)
    assert.equal(count('after'), 0, id)
  }
})

test('the site passes its own scanner', () => {
  const output = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('../../skills/unslop-anything/scripts/detect.js', import.meta.url)), '--json', '--platform', 'web', 'pages', 'components', 'lib', 'middleware', 'worker', 'style.css', 'theme.css'], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' }))
  assert.deepEqual(output.findings, [])
})

test('a page answers as HTML, and as Markdown when asked', async () => {
  for (const path of ['/', '/docs/', '/docs/scan/', '/docs/styles/', '/rules/status-dot/', '/study/']) {
    const html = await get(path)
    assert.equal(html.status, 200)
    assert.match(html.headers.get('content-type'), /^text\/html/)
    assert.equal(html.headers.get('vary'), 'Accept')
    assert.match(html.headers.get('link'), /rel="alternate"; type="text\/markdown"/)
    const markdown = await get(path, { accept: 'text/markdown' })
    assert.match(markdown.headers.get('content-type'), /^text\/markdown/)
    const text = await markdown.text()
    assert.match(text, /^---\ntitle: /)
    assert.match(text, /\n# /)
    assert.doesNotMatch(text.replace(/```[\s\S]*?```|`[^`\n]+`/g, ''), /<\/?(div|p|span|a|section)\b/)
    assert.equal(await (await get(`${path}index.md`)).text(), text)
  }
})

test('the Markdown list of rules links to every rule', () => {
  const text = read('rules/index.md')
  for (const rule of rules) assert.ok(text.includes(`](${origin}${rule.path})`), rule.id)
})

test('a heading in a list item stays apart from its text in Markdown', () => {
  for (const path of ['index.md', 'rules/index.md']) assert.doesNotMatch(read(path), /^(?:-|\d+\.) #/m, path)
  assert.match(read('index.md'), /^1\. \*\*You ask\*\* /m)
})

test('scores and findings stay apart in Markdown', () => {
  const rows = read('examples/index.md').split('\n').filter((line) => / then \d+ \|/.test(line))
  assert.equal(rows.length, patients.length)
  for (const row of rows) assert.match(row, /^\|(?: \d+ to \d+, \d+ findings?, then \d+ \|){3}$/)
})

test('the Accept header is weighed', () => {
  assert.equal(prefersMarkdown('text/markdown'), true)
  assert.equal(prefersMarkdown('text/html, text/markdown;q=0.5'), false)
  assert.equal(prefersMarkdown('text/markdown;q=0.9, text/html;q=0.8'), true)
  assert.equal(prefersMarkdown('*/*'), false)
  assert.equal(prefersMarkdown(''), false)
})

test('a missing page answers 404 and is not indexed', async () => {
  const response = await get('/nothing-here/')
  assert.equal(response.status, 404)
  assert.match(await response.text(), /content="noindex"/)
  assert.doesNotMatch(read('index.html'), /noindex/)
})

test('the set-up page is open to buyers and listed nowhere', async () => {
  const page = await (await get('/start/')).text()
  assert.match(page, /content="noindex"/)
  assert.equal(page.includes('not on sale yet'), !clean.pack.buy)
  for (const part of ['href="/start/"', 'id="run"', 'npx unslop-deep-clean@latest YOUR-KEY']) assert.ok(read('pricing/index.html').includes(part), part)
  assert.match(await (await get('/start/', { accept: 'text/markdown' })).text(), /npx unslop-deep-clean@latest YOUR-KEY/)
  for (const file of ['sitemap.xml', 'llms.txt', 'search-index.json']) assert.ok(!read(file).includes('/start/'), file)
})

test('links to other sites open in a new tab', () => {
  for (const path of readdirSync(dist, { recursive: true }).filter((file) => file.endsWith('.html'))) {
    for (const [link, href] of read(path).matchAll(/<a [^>]*href="([^"]+)"[^>]*>/g)) {
      const outside = /^https?:/.test(href) && !href.startsWith(`${origin}/`)
      assert.equal(/ target="_blank" rel="(noopener|noreferrer)"/.test(link), outside, `${path}: ${link}`)
    }
  }
})

test('http and www lead to the one address', async () => {
  for (const start of ['http://unslop-anything.dev', 'https://www.unslop-anything.dev']) {
    const response = await worker.fetch(new Request(`${start}/pricing/?from=x`), { ASSETS: assets })
    assert.equal(response.status, 308)
    assert.equal(response.headers.get('location'), `${origin}/pricing/?from=x`)
  }
  assert.equal((await worker.fetch(new Request('http://localhost:4310/pricing/'), { ASSETS: assets })).status, 200)
})

test('pages are limited to reading', async () => {
  assert.equal((await get('/docs/', {}, { method: 'POST', body: 'x' })).status, 405)
  const head = await get('/docs/', {}, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
})

test('every answer carries the security headers', async () => {
  for (const path of ['/', '/llms.txt', '/nothing-here/', '/.well-known/search?q=hook']) {
    const { headers } = await get(path)
    assert.match(headers.get('content-security-policy'), /default-src 'none'/)
    assert.equal(headers.get('x-content-type-options'), 'nosniff')
    assert.match(headers.get('strict-transport-security'), /max-age/)
  }
})

test('the catalogs point at things that exist', async () => {
  const links = JSON.stringify([JSON.parse(read('.well-known/api-catalog')), JSON.parse(read('.well-known/ai-catalog.json')), JSON.parse(read('.well-known/mcp/server-card.json'))]).match(new RegExp(`${origin}/[^"]*`, 'g'))
  for (const link of new Set(links)) {
    const { pathname } = new URL(link)
    const response = await get(pathname === '/.well-known/search' ? `${pathname}?q=scan` : pathname)
    assert.equal(response.status, pathname === '/mcp' ? 405 : 200, link)
  }
  assert.match((await get('/.well-known/api-catalog')).headers.get('content-type'), /^application\/linkset\+json/)
  assert.deepEqual(JSON.parse(read('.well-known/mcp/server-card.json')).tools, tools)
})

test('the skill archive matches its checksum and unpacks to the skill', () => {
  const [entry] = JSON.parse(read('.well-known/agent-skills/index.json')).skills
  const file = join(dist, entry.url)
  const packed = readFileSync(file)
  assert.equal(entry.digest, `sha256:${createHash('sha256').update(packed).digest('hex')}`)
  assert.equal(gunzipSync(packed).subarray(0, 8).toString(), 'SKILL.md')
  const folder = mkdtempSync(join(tmpdir(), 'unslop-'))
  try {
    execFileSync('tar', ['-xzf', file, '-C', folder])
    const source = fileURLToPath(new URL('../../skills/unslop-anything/', import.meta.url))
    const files = readdirSync(source, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => join(e.parentPath, e.name).slice(source.length))
    for (const path of files) assert.deepEqual(readFileSync(join(folder, path)), readFileSync(join(source, path)), path)
  } finally {
    rmSync(folder, { recursive: true })
  }
})

test('search finds pages by word', async () => {
  const response = await get('/.well-known/search?q=hook')
  assert.match(await response.text(), new RegExp(`${origin}/docs/hook/`))
  assert.equal((await get('/.well-known/search')).status, 400)
  assert.equal((await get(`/.well-known/search?q=${'a'.repeat(201)}`)).status, 400)
  assert.match(await (await get('/.well-known/search?q=zebracorn')).text(), /No page matches/)
})

test('the MCP server answers each tool', async () => {
  const start = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  assert.equal(start.result.protocolVersion, '2025-06-18')
  assert.deepEqual((await call('tools/list')).result.tools, tools)
  const run = async (name, args) => (await call('tools/call', { name, arguments: args })).result
  assert.ok((await run('search_docs', { query: 'github action' })).structuredContent.results.some((r) => r.url === `${origin}/docs/ci/`))
  assert.match((await run('read_page', { path: '/docs/install/' })).content[0].text, /npx unslop-anything/)
  assert.match((await run('read_page', { path: `${origin}/docs/install/index.md` })).content[0].text, /npx unslop-anything/)
  assert.equal((await run('list_rules', {})).structuredContent.rules.length, rules.length)
  assert.ok((await run('list_rules', { family: 'motion' })).structuredContent.rules.every((r) => r.family === 'motion'))
  assert.equal((await run('get_rule', { id: 'status-dot' })).structuredContent.id, 'status-dot')
  assert.equal((await run('get_rule', { id: 'nope' })).isError, true)
  assert.equal((await run('read_page', { path: '/nope/' })).isError, true)
})

test('the MCP server refuses what it should', async () => {
  assert.equal((await call('tools/call', { name: 'get_rule', arguments: {} })).error.code, -32602)
  assert.equal((await call('tools/call', { name: 'get_rule', arguments: { id: 'x', more: 'y' } })).error.code, -32602)
  assert.equal((await call('tools/call', { name: 'constructor', arguments: {} })).error.code, -32602)
  assert.equal((await call('nothing')).error.code, -32601)
  assert.equal((await call('server/discover', {}, { 'mcp-protocol-version': '2026-07-28' })).error.code, -32601)
  assert.equal((await call('tools/list', {}, { 'mcp-protocol-version': '2020-01-01' })).error.code, -32602)
  assert.equal((await get('/mcp')).status, 405)
  assert.equal((await get('/mcp', { 'content-type': 'text/plain' }, { method: 'POST', body: '{}' })).status, 415)
  assert.equal((await get('/mcp', { 'content-type': 'application/json', origin: 'https://evil.example' }, { method: 'POST', body: '{}' })).status, 403)
  assert.equal((await get('/mcp', { 'content-type': 'application/json' }, { method: 'POST', body: 'x' })).status, 400)
  assert.equal((await get('/mcp', { 'content-type': 'application/json' }, { method: 'POST', body: JSON.stringify({ a: 'x'.repeat(20000) }) })).status, 413)
  assert.equal((await get('/mcp', { 'content-type': 'application/json' }, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) })).status, 202)
})

test('the sitemap lists every page once', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname)
  assert.equal(new Set(urls).size, urls.length)
  for (const path of urls) assert.ok(existsSync(join(dist, path, 'index.html')), path)
  assert.equal(urls.filter((path) => /^\/rules\/./.test(path)).length, rules.length)
})

test('the version on the page is the version of the package', () => {
  assert.match(read('index.html'), new RegExp(`"softwareVersion":"${version.replaceAll('.', '\\.')}"`))
  assert.match(plain(read('docs/ci/index.html')), new RegExp(`unslop-anything@v${version.replaceAll('.', '\\.')}`))
})

test('no page needs a script of its own', () => {
  for (const path of readdirSync(dist, { recursive: true }).filter((file) => file.endsWith('.html'))) {
    const html = read(path)
    for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) assert.match(tag, / src="\/assets\/|type="application\//, `${path}: ${tag}`)
    assert.equal(html.includes('class="copy"'), /src="\/assets\/copy-/.test(html), path)
  }
})

test('every file a page asks for exists', () => {
  for (const path of readdirSync(dist, { recursive: true }).filter((file) => file.endsWith('.html'))) {
    for (const [, url] of read(path).matchAll(/ (?:src|href)="(\/(?:assets|img|fonts)\/[^"]+)"/g)) assert.ok(existsSync(join(dist, url)), `${path}: ${url}`)
  }
})

test('code breaks between words, and copies as it was written', () => {
  const blocks = readdirSync(dist, { recursive: true }).filter((file) => file.endsWith('.html')).flatMap((path) => [...read(path).matchAll(/<pre[^>]*><code>([\s\S]*?)<\/code>/g)].map(([, code]) => ({ path, code })))
  assert.ok(blocks.length > 50)
  for (const { path, code } of blocks) {
    for (const line of code.split('\n')) {
      assert.match(line, /^<span class="line"(?: style="--in:\d+")?>[\s\S]*<\/span>$/, path)
      const loose = line.replace(/^<span class="line"[^>]*>|<\/span>$/g, '').replace(/<span class="word">(?:[^<]|<wbr>|<span class="keep">[^<]*<\/span>)*<\/span>/g, '')
      assert.equal(loose.trim(), '', `${path}: ${line}`)
    }
  }
  assert.match(read('docs/ci/index.md'), /uses: github\/codeql-action\/upload-sarif@v4/)
  assert.doesNotMatch(read('docs/ci/index.md'), /<wbr>|class="word"/)
})

test('the rules page counts the released rules and marks the others', () => {
  const page = read('rules/index.html')
  assert.match(plain(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(page)[1]), new RegExp(`^${released.length} rules`))
  assert.equal(page.match(/>Next release</g)?.length ?? 0, rules.length - released.length)
})

test('a page has one name in the menu and in the search', () => {
  const index = new Map(JSON.parse(read('search-index.json')).map(({ path, title }) => [path, title]))
  for (const { path, title } of docsNav.flatMap(({ items }) => items)) assert.equal(index.get(path), title, path)
  for (const { path, title } of mainNav) if (!docsNav.some(({ items }) => items.some((item) => item.path === path))) assert.equal(index.get(path), title, path)
})

test('the search box knows every page and heading', () => {
  const index = JSON.parse(read('search-index.json'))
  const urls = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname)
  assert.deepEqual(index.map(({ path }) => path).sort(), urls.sort())
  for (const { path, title, description, headings, body } of index) {
    assert.ok(title && description && body, path)
    for (const { id } of headings) assert.ok(read(join(path, 'index.html')).includes(`id="${id}"`), `${path}#${id}`)
  }
})

test('Pro aliases lead to pricing with campaign parameters intact', async () => {
  for (const alias of ['/pro', '/pro/']) {
    const response = await get(alias + '?from=readme')
    assert.equal(response.status, 308)
    assert.equal(response.headers.get('location'), origin + '/pricing/?from=readme')
  }
})

test('Relay evidence and checkout destinations ship with the site', () => {
  for (const page of ['index.html', 'examples/index.html', 'pricing/index.html']) {
    for (const side of ['before', 'after']) assert.ok(read(page).includes('/img/relay/home-' + side + '.jpg'))
  }
  for (const { buy } of [clean.pack, clean.monthly, clean.yearly]) {
    if (buy) assert.ok(read('pricing/index.html').includes(buy))
  }
  assert.ok(read('docs/deep-clean/index.html').includes('/start/'))
})

test('the Relay comparison ships both sides for both viewports', () => {
  const examples = read('examples/index.html')
  for (const scene of ['home', 'detail']) {
    for (const side of ['before', 'after']) {
      for (const suffix of ['', '-mobile']) assert.ok(examples.includes(`/img/relay/${scene}-${side}${suffix}.jpg`))
    }
  }
  for (const offer of [clean.pack, clean.monthly]) {
    assert.ok(offer.planned > offer.price)
    assert.ok(read('pricing/index.html').replaceAll('<!-- -->', '').includes(`$${offer.planned}</s>`))
  }
})

test('only the three-run pack gets the Christmas promotion', () => {
  for (const file of ['index.html', 'pricing/index.html']) {
    for (const decoration of ['festive', 'spruce']) assert.equal(read(file).split(`class="${decoration}"`).length, 2)
  }
  assert.ok(read('index.html').includes('class="christmas-offer" href="/pricing/#deep-clean"'))
  assert.ok(!read('pricing/index.html').split('id="plan"')[1].includes('class="spruce"'))
})

test('both dispatch demos share one manifest and simulate calls without dialing', async () => {
  for (const side of ['before', 'after']) {
    const response = await get('/relay/' + side + '/')
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.ok(html.includes('content="noindex"'))
    assert.ok(html.includes('id="rows" aria-live="polite"'))
    for (const script of ['jobs', side, 'demo']) {
      const path = 'assets/relay/' + script + '.js'
      assert.ok(html.includes('src="/' + path + '"'))
      assert.doesNotMatch(read(path), /tel:/i)
    }
    assert.doesNotMatch(html, /tel:/i)
  }
})

test('visitors can compare both tasks without video on every Relay page', () => {
  for (const route of ['index.html', 'examples/index.html', 'pricing/index.html']) {
    const page = read(route)
    assert.doesNotMatch(page, /<video\b|\.(mp4|webm)\b/i)
    assert.match(page, /Find the delay/)
    assert.match(page, /Contact the driver/)
    assert.equal(page.match(/name="dispatch-step"/g)?.length, 2)
  }
})

test('QuizHub shows the failed request, recovery action and result', async () => {
  const page = read('examples/index.html')
  assert.ok(page.includes('id="retry"'))
  assert.ok(page.includes('replaying-the-failure'))
  for (const stage of ['before', 'after', 'retry']) {
    const src = '/img/recovery/' + stage + '.jpg'
    assert.ok(page.includes(src))
    const res = await get(src)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /^image\/jpeg/)
  }
})
