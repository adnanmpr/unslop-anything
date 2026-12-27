const plain = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#x27': "'", '#39': "'" }

const voids = new Set(['img', 'br', 'hr', 'input', 'source'])
const silent = new Set(['script', 'style', 'svg', 'button', 'iframe', 'textarea', 'template', 'select', 'input'])

function parse(html) {
  const root = { tag: 'root', attrs: '', children: [] }
  const stack = [root]
  for (const [, close, tag, attrs, text] of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|[^">])*)>|([^<]+)/gi)) {
    const parent = stack[stack.length - 1]
    if (text) parent.children.push(text)
    else if (close) {
      if (parent.tag !== tag) throw new Error(`</${tag}> closes <${parent.tag}>`)
      stack.pop()
    } else {
      const node = { tag, attrs, children: [] }
      parent.children.push(node)
      if (!voids.has(tag) && !attrs.endsWith('/')) stack.push(node)
    }
  }
  if (stack.length > 1) throw new Error(`<${stack.pop().tag}> is not closed`)
  return root
}

export const decode = (text) => text.replace(/&(#?\w+);/g, (all, name) => plain[name] ?? all).replaceAll('\u2011', '-')

export function toMarkdown(html, origin) {
  const attr = (node, name) => decode(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(node.attrs)?.[1] ?? '')
  const url = (href) => new URL(href, origin).href
  const isHidden = (node) => /\shidden(?=[\s=/]|$)/.test(node.attrs.replace(/"[^"]*"/g, '')) || attr(node, 'aria-hidden') === 'true' || attr(node, 'data-agent') === 'skip'
  const raw = (node) => (typeof node === 'string' ? decode(node) : node.children.map(raw).join(''))
  const walk = (node, list) => node.children.map((child) => show(child, list)).join('')
  const line = (node) => walk(node).replace(/\s+/g, ' ').trim()
  const bold = (node) => (typeof node === 'string' ? node : { ...node, tag: /^h[1-6]$/.test(node.tag) ? 'strong' : node.tag, children: node.children.map(bold) })
  const show = (node, list) => {
    if (typeof node === 'string') return decode(node).replace(/\s+/g, ' ')
    const { tag } = node
    if (silent.has(tag) || isHidden(node)) return ''
    if (/^h[1-6]$/.test(tag)) return `\n\n${'#'.repeat(+tag[1])} ${line(node)}\n\n`
    if (tag === 'a') {
      const text = line(node).replace(/ \(opens in a new tab\)$/, '')
      return text && `[${text}](${url(attr(node, 'href'))})`
    }
    if (tag === 'strong' || tag === 'b') return `**${line(node)}**`
    if (tag === 'code') return `\`${raw(node)}\``
    if (tag === 'pre') return `\n\n\`\`\`${attr(node, 'data-lang')}\n${raw(node)}\n\`\`\`\n\n`
    if (tag === 'img') return attr(node, 'alt') && `![${attr(node, 'alt')}](${url(attr(node, 'src'))})`
    if (tag === 'br') return ' '
    if (tag === 'ul' || tag === 'ol') {
      const items = node.children.filter((c) => c.tag === 'li')
      return `\n\n${items.map((item, i) => `${tag === 'ol' ? `${i + 1}.` : '-'} ${line(bold(item))}`).join('\n')}\n\n`
    }
    if (tag === 'table') {
      const rows = []
      const find = (n) => (n.tag === 'tr' ? rows.push(n.children.filter((c) => c.tag === 'th' || c.tag === 'td').map((c) => line(c).replace(/\|/g, '\\|'))) : n.children?.forEach(find))
      find(node)
      const caption = node.children.find((c) => c.tag === 'caption')
      const [head, ...body] = rows.map((r) => `| ${r.join(' | ')} |`)
      return `\n\n${caption ? `${line(caption)}\n\n` : ''}${head}\n|${' --- |'.repeat(rows[0].length)}\n${body.join('\n')}\n\n`
    }
    if (tag === 'dt') return `\n\n**${line(node)}** `
    if (['span', 'em', 'i', 's', 'small', 'label', 'time', 'kbd', 'picture'].includes(tag)) return walk(node)
    return `\n\n${walk(node)}\n\n`
  }
  return show(parse(html)).split('```').map((part, i) => (i % 2 ? part : part.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n'))).join('```').trim()
}
