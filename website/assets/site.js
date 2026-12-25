const root = document.documentElement
const theme = document.querySelector('.theme')
const system = matchMedia('(prefers-color-scheme: dark)')
const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : system.matches)
const label = () => (theme.textContent = isDark() ? 'Day' : 'Night')

theme.hidden = false
label()
system.addEventListener('change', label)
theme.addEventListener('click', () => {
  root.dataset.theme = isDark() ? 'light' : 'dark'
  try {
    localStorage.setItem('theme', root.dataset.theme)
  } catch {}
  label()
})

for (const pre of document.querySelectorAll('pre[data-lang="bash"], pre[data-lang="text"], pre[data-lang="yaml"], pre[data-lang="json"]')) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Copy'
  button.dataset.copy = pre.textContent
  pre.after(button)
  pre.parentNode.insertBefore(Object.assign(document.createElement('div'), { className: 'code' }), pre).append(pre, button)
}

for (const button of document.querySelectorAll('[data-copy]')) {
  button.hidden = false
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy)
      button.textContent = 'Copied'
    } catch {
      button.textContent = 'Press ⌘C or Ctrl+C'
      getSelection().selectAllChildren(button.previousElementSibling)
    }
    setTimeout(() => (button.textContent = 'Copy'), 2000)
  })
}

const filter = document.querySelector('#filter')
if (filter) {
  const rows = [...document.querySelectorAll('[data-find]')]
  const count = document.querySelector('#filter-count')
  filter.closest('[hidden]').hidden = false
  filter.addEventListener('input', () => {
    const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean)
    let shown = 0
    for (const row of rows) {
      row.hidden = !words.every((word) => row.dataset.find.includes(word))
      shown += !row.hidden
    }
    for (const group of document.querySelectorAll('[data-group]')) group.hidden = !group.querySelector('[data-find]:not([hidden])')
    count.textContent = shown === rows.length ? '' : shown === 0 ? 'No rule matches. Try a shorter word.' : `${shown} of ${rows.length} rules`
  })
}
