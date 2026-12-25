export const origin = 'https://unslop-anything.dev'
export const signal = 'search=yes, ai-input=yes, ai-train=no'
export const search = {
  instructions: 'Use keywords to find pages. Every word has to appear on the page. Results are Markdown with links.',
  endpoint: `${origin}/.well-known/search?q={query}`,
  method: 'GET',
}

const text = (description, more) => ({ type: 'string', minLength: 1, maxLength: 200, description, ...more })
const tool = (name, description, properties, required) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
})

export const tools = [
  tool('search_docs', 'Search the documentation, rules and examples of unslop-anything. Every word has to appear on the page.', { query: text('Keywords, such as "ignore rule" or "github action".') }, ['query']),
  tool('read_page', 'Read one page of unslop-anything.dev as Markdown.', { path: text('The path of the page, such as /docs/install/.') }, ['path']),
  tool('list_rules', 'List the scanner rules with their title, family and severity.', { family: text('Only the rules of one family.', { enum: ['looks-generated', 'truthfulness', 'accessibility', 'copy', 'motion', 'native-fit', 'interaction', 'performance'] }) }, []),
  tool('get_rule', 'Get one scanner rule: why it exists, a flagged example, a better one, the fix and how to silence it.', { id: text('The rule id, such as status-dot.') }, ['id']),
]
