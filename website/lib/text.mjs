const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const plain = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#8209': '-' }

export const esc = (text) => String(text).replace(/[&<>"]/g, (c) => entities[c])
export const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function inline(text) {
  const code = []
  return esc(text.replace(/`([^`]+)`/g, (_, c) => `\0${code.push(`<code>${esc(c)}</code>`) - 1}\0`))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\0(\d+)\0/g, (_, i) => code[i])
}

export const block = (code, lang = '') => `<pre data-lang="${lang}" tabindex="0"><code>${esc(code)}</code></pre>`

export function markdown(source) {
  const lines = source.trim().split('\n')
  const out = []
  const headings = []
  let i = 0
  const take = (test) => {
    const taken = []
    while (i < lines.length && test(lines[i])) taken.push(lines[i++])
    return taken
  }
  const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, '|')))

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
    } else if (line.startsWith('```')) {
      i++
      const code = take((l) => !l.startsWith('```'))
      i++
      out.push(block(code.join('\n'), line.slice(3).trim()))
    } else if (/^#{2,3} /.test(line)) {
      const [, marks, text] = /^(#+) (.*)$/.exec(line)
      const id = slug(text)
      if (marks.length === 2) headings.push({ id, text: text.replace(/`/g, '') })
      out.push(`<h${marks.length} id="${id}">${inline(text)}</h${marks.length}>`)
      i++
    } else if (line.startsWith('|')) {
      const [head, , ...rows] = take((l) => l.startsWith('|'))
      out.push(`<div class="scroll" tabindex="0"><table><thead><tr>${cells(head).map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)
    } else if (/^(- |\d+\. )/.test(line)) {
      const tag = line.startsWith('- ') ? 'ul' : 'ol'
      const items = []
      for (const l of take((l) => /^(- |\d+\. | {2,}\S)/.test(l))) {
        if (/^(- |\d+\. )/.test(l)) items.push(l.replace(/^(- |\d+\. )/, ''))
        else items[items.length - 1] += ` ${l.trim()}`
      }
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`)
    } else if (line.startsWith('> ')) {
      out.push(`<p class="note">${inline(take((l) => l.startsWith('> ')).map((l) => l.slice(2)).join(' '))}</p>`)
    } else if (line.startsWith('<')) {
      out.push(take((l) => l.trim()).join('\n'))
    } else {
      out.push(`<p>${inline(take((l) => l.trim() && !/^(#|```|\||- |\d+\. |> |<)/.test(l)).join(' '))}</p>`)
    }
  }
  return { html: out.join('\n'), headings }
}

const voids = new Set(['img', 'br', 'hr', 'input', 'source'])
const silent = new Set(['script', 'style', 'svg', 'button', 'iframe', 'textarea', 'template', 'select', 'input'])

function parse(html) {
  const root = { tag: 'root', attrs: '', children: [] }
  const stack = [root]
  for (const [, close, tag, attrs, text] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|[^">])*)>|([^<]+)/gi)) {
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

const decode = (text) => text.replace(/&(#?\w+);/g, (all, name) => plain[name] ?? all)

export function toMarkdown(html, origin) {
  const attr = (node, name) => decode(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(node.attrs)?.[1] ?? '')
  const url = (href) => new URL(href, origin).href
  const raw = (node) => (typeof node === 'string' ? decode(node) : node.children.map(raw).join(''))
  const walk = (node, list) => node.children.map((child) => show(child, list)).join('')
  const line = (node) => walk(node).replace(/\s+/g, ' ').trim()
  const show = (node, list) => {
    if (typeof node === 'string') return decode(node).replace(/\s+/g, ' ')
    const { tag } = node
    if (silent.has(tag) || /\b(hidden|aria-hidden="true"|data-agent="skip")/.test(node.attrs)) return ''
    if (/^h[1-6]$/.test(tag)) return `\n\n${'#'.repeat(+tag[1])} ${line(node)}\n\n`
    if (tag === 'a') return line(node) && `[${line(node)}](${url(attr(node, 'href'))})`
    if (tag === 'strong' || tag === 'b') return `**${line(node)}**`
    if (tag === 'code') return `\`${raw(node)}\``
    if (tag === 'pre') return `\n\n\`\`\`${attr(node, 'data-lang')}\n${raw(node)}\n\`\`\`\n\n`
    if (tag === 'img') return attr(node, 'alt') && `![${attr(node, 'alt')}](${url(attr(node, 'src'))})`
    if (tag === 'br') return ' '
    if (tag === 'ul' || tag === 'ol') {
      const items = node.children.filter((c) => c.tag === 'li')
      return `\n\n${items.map((item, i) => `${tag === 'ol' ? `${i + 1}.` : '-'} ${line(item)}`).join('\n')}\n\n`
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
    if (['span', 'em', 'i', 'small', 'label', 'time', 'kbd'].includes(tag)) return walk(node)
    return `\n\n${walk(node)}\n\n`
  }
  return show(parse(html)).split('```').map((part, i) => (i % 2 ? part : part.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n'))).join('```').trim()
}
