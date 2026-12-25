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
import { tools } from '../worker/site.mjs'
import { assets } from '../lib/assets.mjs'
import { detector, origin, released, rules, version } from '../lib/site.mjs'
import { patients, samples } from '../content/data.mjs'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const read = (path) => readFileSync(join(dist, path), 'utf8')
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
  const output = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('../../skills/unslop-anything/scripts/detect.js', import.meta.url)), '--json', '--platform', 'web', 'pages', 'lib', 'assets', 'worker'], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' }))
  assert.deepEqual(output.findings, [])
})

test('a page answers as HTML, and as Markdown when asked', async () => {
  for (const path of ['/', '/docs/', '/docs/scan/', '/rules/status-dot/', '/study/']) {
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
  assert.match(read('docs/ci/index.html'), new RegExp(`unslop-anything@v${version.replaceAll('.', '\\.')}`))
})
