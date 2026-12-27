import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { archive } from './tar.mjs'
import { byFamily, released, version } from './site-data.mjs'
import { origin, signal, tools } from '../worker/site.mjs'

const skill = fileURLToPath(new URL('../../skills/unslop-anything/', import.meta.url))
const name = 'Unslop Anything'
const repo = 'https://github.com/erkamyaman/unslop-anything'
const json = (value) => `${JSON.stringify(value, null, 2)}\n`

const about = `${name} is a free, open-source skill for coding agents. It reviews the screens of mobile apps, web apps and websites, scores them out of 24 and fixes what makes them look AI-generated. It includes a scanner with ${released.length} rules that runs without an agent.`

const section = (title, pages) => `## ${title}\n\n${pages.map((page) => `- [${page.heading}](${origin}${page.path}index.md): ${page.description}`).join('\n')}`

export function files(pages, rules, updated) {
  const of = (kind) => pages.filter((page) => page.kind === kind)
  const docs = of('docs')
  const plain = of('page').filter((page) => page.path !== '/')
  const home = pages.find((page) => page.path === '/')

  const entries = readdirSync(skill, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => join(entry.parentPath, entry.name).slice(skill.length))
    .sort((a, b) => (b === 'SKILL.md') - (a === 'SKILL.md') || a.localeCompare(b, 'en'))
  const packed = archive(entries.map((path) => ({ path, data: readFileSync(join(skill, path)) })))
  const front = /^---\n([\s\S]*?)\n---/.exec(readFileSync(join(skill, 'SKILL.md'), 'utf8'))[1]
  const description = /^description: *(.*)$/m.exec(front)[1].replace(/^"|"$/g, '')
  if (description.length > 1024) throw new Error('The skill description is too long for the index')

  const server = {
    version: '1.0',
    protocolVersion: '2025-11-25',
    serverInfo: { name: 'unslop-anything', title: name, version: '1.0.0' },
    description: `Read-only. Search the docs of ${name}, read a page as Markdown and look up scanner rules.`,
    documentationUrl: `${origin}/docs/agents/`,
    auth: { type: 'none', description: 'Every tool is public and needs no account or key.' },
    transport: { type: 'streamable-http', endpoint: `${origin}/mcp` },
    capabilities: { tools: { listChanged: false } },
    tools,
  }
  const text = (type, extra) => ({ description: extra ?? 'OK', content: { [type]: { schema: { type: 'string' } } } })

  return {
    'agent-data.json': json({
      pages: pages.map(({ path, heading, description, text }) => ({ path, title: heading, description, text })),
      rules,
    }),
    'rules.json': json({ version, released: released.length, rules }),
    'openapi.json': json({
      openapi: '3.1.0',
      info: { title: `${name} public data`, version, description: 'Search the site and read the scanner rules. Read-only, without an account or key.', license: { name: 'MIT', identifier: 'MIT' }, contact: { url: `${repo}/issues` } },
      servers: [{ url: origin }],
      externalDocs: { url: `${origin}/docs/agents/`, description: 'How agents read this site' },
      paths: {
        '/.well-known/search': {
          get: {
            operationId: 'searchDocs', summary: 'Search the docs, rules and examples',
            parameters: [{ name: 'q', in: 'query', required: true, description: 'Keywords. Every word has to appear on the page.', schema: { type: 'string', minLength: 1, maxLength: 200 }, example: 'ignore rule' }],
            responses: { 200: text('text/markdown', 'A Markdown list of matching pages'), 400: { description: 'q is missing or too long', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
          },
        },
        '/rules.json': {
          get: {
            operationId: 'listRules', summary: 'Every scanner rule with its reason, fix and examples',
            responses: { 200: { description: 'The rules', content: { 'application/json': { schema: { type: 'object', required: ['version', 'released', 'rules'], properties: { version: { type: 'string' }, released: { type: 'integer' }, rules: { type: 'array', items: { $ref: '#/components/schemas/Rule' } } } } } } } },
          },
        },
        '/llms.txt': { get: { operationId: 'readIndex', summary: 'The list of pages for agents', responses: { 200: text('text/plain') } } },
      },
      components: {
        schemas: {
          Error: { type: 'object', required: ['error'], properties: { error: { type: 'string' } } },
          Rule: {
            type: 'object',
            required: ['id', 'title', 'family', 'severity', 'url', 'why', 'fix', 'flagged', 'better', 'silence', 'unreleased'],
            properties: {
              id: { type: 'string' }, title: { type: 'string' }, family: { type: 'string', enum: byFamily.map((f) => f.id) }, severity: { type: 'string', enum: ['critical', 'noticeable', 'minor'] }, url: { type: 'string', format: 'uri' },
              why: { type: 'string' }, message: { type: 'string', description: 'What the scanner prints' }, fix: { type: 'string' }, flagged: { type: 'string', description: 'Code the rule finds' }, better: { type: 'string', description: 'Code it accepts' },
              silence: { type: 'string', description: 'The comment that keeps one line' }, file: { type: 'string' }, unreleased: { type: 'boolean', description: `True when version ${version} does not have the rule yet` },
            },
          },
        },
      },
    }),
    'llms.txt': `# ${name}

> ${about}

Install: \`npx unslop-anything\`. Then type \`/unslop-anything review my app\` in Claude Code, Cursor, OpenCode, Gemini CLI or GitHub Copilot, or \`$unslop-anything review my app\` in Codex. A review edits nothing. To scan code without an agent: \`npx unslop-anything detect src\`.

Version ${version}, MIT license. Source: ${repo}

${section('Docs', docs)}

${section('More', plain)}

## Optional

- [All rules as JSON](${origin}/rules.json): every rule with its reason, fix and two examples
- [Everything in one file](${origin}/llms-full.txt): the text of the docs and the rules
- [Read-only MCP server](${origin}/.well-known/mcp/server-card.json): ${origin}/mcp
- [The skill as an archive](${origin}/.well-known/agent-skills/index.json): with a checksum
`,
    'llms-full.txt': `# ${name}\n\n> ${about}\n\n${[home, ...docs, ...plain, ...of('rule')].map((page) => `Source: ${origin}${page.path}\n\n${page.text}`).join('\n\n---\n\n')}\n`,
    'robots.txt': `User-agent: *\nAllow: /\nContent-Signal: ${signal}\nAgentmap: ${origin}/.well-known/ai-catalog.json\n\nSitemap: ${origin}/sitemap.xml\n`,
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((page) => `<url><loc>${origin}${page.path}</loc><lastmod>${updated}</lastmod></url>`).join('\n')}\n</urlset>\n`,
    '.well-known/agent-readiness.json': json({
      site: origin, updated, signal, endpoint: `${origin}/mcp`, card: `${origin}/.well-known/mcp/server-card.json`, guide: `${origin}/llms.txt`,
      pages: pages.length, tools: tools.map((tool) => tool.name), index: `${origin}/rules.json`,
    }),
    '.well-known/api-catalog': json({
      linkset: [
        { anchor: `${origin}/mcp`, 'service-desc': [{ href: `${origin}/.well-known/mcp/server-card.json`, type: 'application/mcp-server-card+json' }], 'service-doc': [{ href: `${origin}/docs/agents/`, type: 'text/html' }] },
        { anchor: `${origin}/.well-known/search`, 'service-desc': [{ href: `${origin}/openapi.json`, type: 'application/vnd.oai.openapi+json' }], 'service-doc': [{ href: `${origin}/llms.txt`, type: 'text/plain' }] },
      ],
    }),
    '.well-known/ai-catalog.json': json({
      specVersion: '1.0',
      host: { displayName: name, identifier: `urn:air:${new URL(origin).host}`, url: `${origin}/` },
      entries: [{
        identifier: `urn:air:${new URL(origin).host}:server:public`,
        displayName: `${name} docs and rules`,
        description: server.description,
        type: 'application/mcp-server-card+json',
        url: `${origin}/.well-known/mcp/server-card.json`,
        representativeQueries: ['How do I make my app look less AI-generated?', 'How do I silence the status-dot rule?', 'How do I run unslop-anything on every pull request?', 'Which rules check accessibility?'],
      }],
    }),
    '.well-known/mcp/server-card.json': json(server),
    '.well-known/agent-skills/index.json': json({
      $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
      skills: [{ name: 'unslop-anything', type: 'archive', description, url: '/.well-known/agent-skills/unslop-anything.tar.gz', digest: `sha256:${createHash('sha256').update(packed).digest('hex')}` }],
    }),
    '.well-known/agent-skills/unslop-anything.tar.gz': packed,
  }
}
