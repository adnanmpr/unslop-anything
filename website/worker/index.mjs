import { origin, signal, tools } from './site.mjs'

const { host } = new URL(origin)
const versions = ['2025-11-25', '2025-06-18', '2025-03-26']
const security = {
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; media-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}
const catalogs = [
  ['/.well-known/api-catalog', 'api-catalog'],
  ['/.well-known/ai-catalog.json', 'ai-catalog'],
  ['/.well-known/mcp/server-card.json', 'service-desc', 'application/mcp-server-card+json'],
  ['/llms.txt', 'service-doc', 'text/plain'],
  ['/.well-known/agent-skills/index.json', 'describedby', 'application/json'],
]

const open = {
  '/.well-known/api-catalog': 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
  '/.well-known/agent-readiness.json': '',
  '/.well-known/ai-catalog.json': '',
  '/.well-known/mcp/server-card.json': 'application/mcp-server-card+json',
  '/.well-known/agent-skills/index.json': '',
  '/openapi.json': 'application/vnd.oai.openapi+json',
  '/rules.json': '',
  '/llms.txt': '',
  '/llms-full.txt': '',
}

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'access-control-allow-origin': '*' } })

export function prefersMarkdown(accept = '') {
  const weight = { 'text/markdown': 0, 'text/html': 0 }
  for (const part of accept.toLowerCase().split(',')) {
    const [type, ...params] = part.trim().split(/\s*;\s*/)
    const q = Number(params.find((p) => p.startsWith('q='))?.slice(2) ?? 1)
    if (type in weight && q >= 0 && q <= 1) weight[type] = q
  }
  return weight['text/markdown'] > weight['text/html']
}

async function data(env) {
  const response = await env.ASSETS.fetch(new URL('/agent-data.json', origin))
  if (!response.ok) throw new Error('agent-data.json is missing')
  return response.json()
}

function search(pages, query) {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const count = (text, word) => text.toLowerCase().split(word).length - 1
  return pages
    .map((page) => {
      const scores = words.map((word) => count(page.title, word) * 12 + count(page.description, word) * 4 + Math.min(count(page.text, word), 8))
      return { page, score: scores.every(Boolean) ? scores.reduce((a, b) => a + b, 0) : 0 }
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ page }) => ({ title: page.title, url: origin + page.path, description: page.description }))
}

const run = {
  search_docs: ({ pages }, { query }) => ({ results: search(pages, query) }),
  read_page: ({ pages }, { path }) => {
    const wanted = new URL(path, origin).pathname.replace(/(index\.md|index\.html)$/, '').replace(/\/?$/, '/')
    const page = pages.find((p) => p.path === wanted)
    return page ? { url: origin + page.path, title: page.title, markdown: page.text } : { error: `There is no page at ${wanted}. Use search_docs to find one.` }
  },
  list_rules: ({ rules }, { family }) => ({ rules: rules.filter((r) => !family || r.family === family).map(({ id, title, family: of, severity, unreleased, url }) => ({ id, title, family: of, severity, unreleased, url })) }),
  get_rule: ({ rules }, { id }) => rules.find((r) => r.id === id) ?? { error: `There is no rule called ${id}. Use list_rules to see them all.` },
}

async function body(request, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    if (size > limit) throw new RangeError('too large')
    chunks.push(chunk)
  }
  return JSON.parse(await new Blob(chunks).text())
}

async function mcp(request, env) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } })
  const from = request.headers.get('origin')
  if (from && from !== origin && from !== new URL(request.url).origin) return json({ error: 'Origin refused' }, 403)
  if (!/^application\/json(;|$)/i.test(request.headers.get('content-type') ?? '')) return json({ error: 'Send application/json' }, 415)

  let message
  const fail = (code, text, status = 200) => json({ jsonrpc: '2.0', id: message?.id ?? null, error: { code, message: text } }, status)
  const reply = (result) => json({ jsonrpc: '2.0', id: message.id, result })
  try {
    message = await body(request, 16384)
  } catch (error) {
    return error instanceof RangeError ? fail(-32600, 'The request is over 16 KB', 413) : fail(-32700, 'The body is not JSON', 400)
  }
  if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return fail(-32600, 'Not a JSON-RPC 2.0 request', 400)
  if (message.id === undefined) return new Response(null, { status: 202 })
  if (message.method === 'server/discover') return fail(-32601, `Use initialize for MCP ${versions[0]}`)
  const version = request.headers.get('mcp-protocol-version')
  if (version && !versions.includes(version)) return fail(-32602, `Unsupported protocol version. Supported: ${versions.join(', ')}`, 400)
  const params = message.params ?? {}
  if (!isObject(params)) return fail(-32602, 'params must be an object')

  if (message.method === 'ping') return reply({})
  if (message.method === 'tools/list') return reply({ tools })
  if (message.method === 'initialize') {
    return reply({
      protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
      serverInfo: { name: 'unslop-anything', version: '1.0.0' },
      capabilities: { tools: { listChanged: false } },
      instructions: 'Read-only. Search the docs of unslop-anything, read a page as Markdown, and look up scanner rules.',
    })
  }
  if (message.method !== 'tools/call') return fail(-32601, `Unknown method ${message.method}`)

  const tool = tools.find((t) => t.name === params.name)
  if (!tool) return fail(-32602, 'Unknown tool. Call tools/list.')
  const args = params.arguments ?? {}
  const { properties, required = [] } = tool.inputSchema
  const valid = isObject(args) && required.every((key) => key in args)
    && Object.entries(args).every(([key, value]) => Object.hasOwn(properties, key) && typeof value === 'string' && value.trim() && value.length <= 200 && (!properties[key].enum || properties[key].enum.includes(value)))
  if (!valid) return fail(-32602, `Check the arguments of ${tool.name} against tools/list`)
  try {
    const result = run[tool.name](await data(env), args)
    return reply({ ...(result.error ? { isError: true } : { structuredContent: result }), content: [{ type: 'text', text: result.error ?? result.markdown ?? JSON.stringify(result) }] })
  } catch {
    return reply({ isError: true, content: [{ type: 'text', text: 'The published data could not be read. Try again later.' }] })
  }
}

async function relayVideo(request, env) {
  const file = await env.ASSETS.fetch(request)
  if (file.status !== 200) return file
  const headers = new Headers(file.headers)
  headers.set('accept-ranges', 'bytes')
  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get('range') ?? '')
  if (request.method !== 'GET' || !range || !(range[1] || range[2]) || request.headers.has('if-range')) {
    return new Response(file.body, { headers })
  }
  const clip = await file.arrayBuffer()
  const size = clip.byteLength
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  headers.delete('content-length')
  if (start > end || start >= size) {
    headers.set('content-range', `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }
  headers.set('content-range', `bytes ${start}-${end}/${size}`)
  headers.set('content-length', String(end - start + 1))
  return new Response(clip.slice(start, end + 1), { status: 206, headers })
}

async function page(request, env) {
  const url = new URL(request.url)
  const asked = url.pathname.endsWith('/index.md')
  const path = asked ? url.pathname.slice(0, -8) : url.pathname
  if (path.endsWith('/') && (asked || prefersMarkdown(request.headers.get('accept') ?? ''))) {
    const file = await env.ASSETS.fetch(new URL(`${path}index.md`, url))
    if (file.ok) {
      return new Response(file.body, { headers: { 'content-type': 'text/markdown; charset=utf-8', ...headers(url.origin, path) } })
    }
  }
  const file = await env.ASSETS.fetch(request)
  if (file.ok && url.pathname in open) {
    const response = new Response(file.body, file)
    if (open[url.pathname]) response.headers.set('content-type', open[url.pathname])
    response.headers.set('access-control-allow-origin', '*')
    return response
  }
  if (!file.headers.get('content-type')?.includes('text/html')) return file
  const response = new Response(file.body, file)
  for (const [key, value] of Object.entries(file.ok ? headers(url.origin, path) : { vary: 'Accept' })) response.headers.set(key, value)
  return response
}

const headers = (here, path) => ({
  vary: 'Accept',
  'cache-control': 'public, max-age=0, must-revalidate',
  'content-signal': signal,
  link: [
    `<${origin}${path}>; rel="canonical"; type="text/html"`,
    `<${here}${path}index.md>; rel="alternate"; type="text/markdown"`,
    ...catalogs.map(([file, rel, type]) => `<${here}${file}>; rel="${rel}"${type ? `; type="${type}"` : ''}`),
  ].join(', '),
})

async function find(request, env) {
  const query = new URL(request.url).searchParams.get('q')?.trim()
  if (!query || query.length > 200) return json({ error: 'Add q with 1 to 200 characters' }, 400)
  const results = search((await data(env)).pages, query)
  return new Response(`# Search results\n\n${results.map((r) => `- [${r.title}](${r.url}): ${r.description}`).join('\n') || 'No page matches.'}\n`, { headers: { 'content-type': 'text/markdown; charset=utf-8', 'access-control-allow-origin': '*' } })
}

export default {
  async fetch(request, env) {
    const { origin: here, hostname, pathname, search: query } = new URL(request.url)
    if (hostname.endsWith(host) && here !== origin) return Response.redirect(`${origin}${pathname}${query}`, 308)
    const reading = request.method === 'GET' || request.method === 'HEAD'
    let response
    if (reading && (pathname === '/pro' || pathname === '/pro/')) return Response.redirect(`${origin}/pricing/${query}`, 308)
    if (pathname === '/mcp') response = await mcp(request, env)
    else if (!reading) response = new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
    else if (pathname === '/.well-known/search') response = await find(request, env)
    else if (pathname === '/relay/dispatch.mp4') response = await relayVideo(request, env)
    else response = await page(request, env)
    response = new Response(request.method === 'HEAD' ? null : response.body, response)
    for (const [key, value] of Object.entries(security)) response.headers.set(key, value)
    return response
  },
}
