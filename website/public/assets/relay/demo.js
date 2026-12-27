const result = document.querySelector('dialog')
document.getElementById('closeDemo').onclick = () => result.close()
document.addEventListener('click', event => {
  const contact = event.target.closest('[data-call]')
  if (!contact) return
  event.preventDefault()
  const job = jobs.find(item => item.id === Number(contact.dataset.call))
  const worst = Math.max(...jobs.map(item => item.delay))
  const right = job.delay === worst
  document.getElementById('answer').textContent = right ? 'You found ' + job.driver : 'Try another driver'
  document.getElementById('why').textContent = right
    ? job.name + ' is ' + job.delay + ' minutes late. Due at ' + job.due + ', now expected at ' + job.eta + '. No call was placed.'
    : job.name + ' is ' + (job.delay ? job.delay + ' minutes late' : job.status.toLowerCase()) + '. Another delivery is further behind. No call was placed.'
  result.showModal()
})
