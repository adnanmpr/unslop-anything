const lab = document.querySelector('#lab')
const { screens, titles, next } = JSON.parse(document.querySelector('#lab-data').textContent)
const $ = (selector) => lab.querySelector(selector)
const code = $('textarea')
const numbers = $('.numbers div')
const frame = $('.frame')
const [type, platform] = ['#type select', '#platform select'].map($)

let screen = screens[0]
let treated = false
let draft = ''
let scans = 0
let worker
let timer

const original = () => (screen ? (treated ? screen.after : screen.before) : null)

function scan(text, name, kind) {
  worker ??= new Worker('/assets/scan.js')
  const id = ++scans
  return new Promise((resolve, reject) => {
    const done = ({ data }) => {
      if (data.id !== id) return
      worker.removeEventListener('message', done)
      data.error ? reject(new Error(data.error)) : resolve(data.found)
    }
    worker.addEventListener('message', done)
    worker.postMessage({ id, text, name, kind })
  })
}

function draw(html) {
  const old = frame.querySelector('iframe, img')
  if (!html) {
    const portrait = Object.assign(new Image(), { src: '/img/logo-512.png', alt: 'Van Gogh, waiting for your code' })
    old.replaceWith(portrait)
    return
  }
  const page = document.createElement('iframe')
  page.title = 'The screen this code draws'
  page.setAttribute('sandbox', '')
  page.srcdoc = html
  old.replaceWith(page)
  return page
}

function goTo(line) {
  const lines = code.value.split('\n')
  const start = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0)
  code.focus()
  code.setSelectionRange(start, start + lines[line - 1].length)
  code.scrollTop = Math.max(0, (line - 5) * 22)
}

function list(found) {
  const rules = new Map()
  for (const [rule, line] of found) rules.set(rule, [...(rules.get(rule) ?? []), line])
  $('.count').textContent = found.length === 1 ? '1 finding' : found.length ? `${found.length} findings` : code.value.trim() ? 'No findings. Van Gogh lowers the phone.' : 'Paste a file to scan it.'
  $('.found').replaceChildren(...[...rules].map(([rule, lines]) => {
    const item = document.createElement('li')
    const link = Object.assign(document.createElement('a'), { href: `/rules/${rule}/`, textContent: titles[rule] })
    item.append(link, ' ')
    lines.forEach((line, i) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: i ? line : `line ${line}` })
      button.setAttribute('aria-label', `Go to line ${line}`)
      button.addEventListener('click', () => goTo(line))
      item.append(i ? ', ' : '', button)
    })
    if (next.includes(rule)) item.append(' ', Object.assign(document.createElement('span'), { textContent: '(in the next release)' }))
    return item
  }))
  const hits = new Set(found.map(([, line]) => line))
  numbers.replaceChildren(...code.value.split('\n').map((_, i) => {
    const number = document.createElement('span')
    number.textContent = i + 1
    if (hits.has(i + 1)) number.className = 'hit'
    return number
  }))
}

async function check() {
  const own = !screen
  const name = own ? `code.${type.value}` : `${screen.id}.html`
  const turn = scans + 1
  try {
    const found = await scan(code.value, name, own ? platform.value : 'web')
    if (turn === scans) list(found)
  } catch {
    $('.count').textContent = 'The scanner could not read this. Check the file type.'
  }
}

function show(wipe) {
  const now = original()
  code.value = now ? now.code : draft
  code.scrollTop = 0
  for (const button of lab.querySelectorAll('[data-screen]')) button.setAttribute('aria-pressed', String(button.dataset.screen === (screen ? screen.id : 'own')))
  $('#undo').hidden = true
  $('#treat').hidden = !screen
  $('#treat').textContent = treated ? 'Show it before' : 'Treat it'
  $('#type').hidden = $('#platform').hidden = Boolean(screen)
  $('.plate').hidden = !screen
  if (screen) {
    $('#plate').textContent = screen.plate
    $('#source').href = $('#source').href.replace(/[^/]+$/, `${screen.id}.${treated ? 'after' : 'before'}.html`)
    const page = draw(now.code)
    if (wipe) page.className = 'new'
    list(now.found)
  } else {
    draw(type.value === 'html' ? draft : '')
    check()
  }
}

code.readOnly = false
for (const part of lab.querySelectorAll('.pick, .tools')) part.hidden = false
list(screen.before.found)

lab.querySelector('.pick').addEventListener('click', ({ target }) => {
  const id = target.dataset.screen
  if (!id) return
  screen = screens.find((s) => s.id === id) ?? null
  treated = false
  show()
  if (!screen) code.focus()
})
$('#treat').addEventListener('click', () => {
  treated = !treated
  show(treated)
})
$('#undo').addEventListener('click', () => show())
code.addEventListener('scroll', () => (numbers.style.transform = `translateY(${-code.scrollTop}px)`))
code.addEventListener('input', () => {
  if (screen) $('#undo').hidden = code.value === original().code
  else draft = code.value
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (screen || type.value === 'html') draw(code.value)
    check()
  }, 250)
})
type.addEventListener('change', () => show())
platform.addEventListener('change', check)

document.modelContext?.registerTool?.({
  name: 'scan_ui_code',
  description: 'Scan one UI source file for patterns that make an app look AI-generated or hard to use. Runs in this page and sends nothing. Returns rule ids with line numbers.',
  inputSchema: {
    type: 'object',
    properties: {
      code: { type: 'string', description: 'The source code of one file.' },
      fileType: { type: 'string', enum: [...type.options].map((o) => o.value) },
      platform: { type: 'string', enum: ['web', 'mobile', 'universal'] },
    },
    required: ['code', 'fileType'],
  },
  annotations: { readOnlyHint: true },
  async execute({ code: text, fileType, platform: kind = 'web' }) {
    const found = await scan(String(text), `code.${fileType}`, kind)
    return { content: [{ type: 'text', text: JSON.stringify(found.map(([rule, line]) => ({ rule, line, title: titles[rule], page: `${location.origin}/rules/${rule}/` }))) }] }
  },
})
