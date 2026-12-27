const note = document.createElement('p')
note.setAttribute('role', 'status')
note.className = 'sr-only'
document.body.append(note)

for (const button of document.querySelectorAll('button.copy')) {
  button.type = 'button'
  button.title = 'Copy'
  button.setAttribute('aria-label', 'Copy the code')
  button.addEventListener('click', async () => {
    const lines = [...button.parentElement.querySelectorAll('.line')].map((line) => line.textContent)
    try {
      await navigator.clipboard.writeText(lines.join('\n').trimEnd())
      note.textContent = 'Copied'
      button.classList.add('copied')
      setTimeout(() => button.classList.remove('copied'), 2000)
    } catch {
      note.textContent = 'Could not copy. Select the text and copy it.'
    }
  })
}
