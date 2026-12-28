const stages = [
  ['before', 'Before', 'The topic request failed. “Choose a topic” opens an empty list.'],
  ['after', 'After', 'The same request failed. The screen explains why and offers Try again.'],
  ['retry', 'Retried', 'The request succeeded. We picked Science & Nature and can start 15 questions.'],
]

export default function QuizRecovery() {
  return (
    <section id="retry" className="wrap pb-16">
      <p className="mb-4 font-bold">Free skill on QuizHub</p>
      <h2 className="title">What if the topics never load?</h2>
      <p className="intro">We made the first request fail in both versions. Only the second gave us a way to recover without refreshing the page.</p>
      <fieldset className="recovery mt-8">
        <legend className="sr-only">Quiz setup when topics fail to load</legend>
        {stages.map(([id, title], i) => (
          <label key={id}>
            <input className="sr-only" type="radio" name="quiz-stage" defaultChecked={i === 0} />
            {title}
          </label>
        ))}
        {stages.map(([id, title, caption]) => (
          <figure key={id}>
            <a href={`/img/recovery/${id}.jpg`}>
              <img className="shot" width="780" height="1480" loading="lazy" src={`/img/recovery/${id}.jpg`} alt={`QuizHub setup, ${title}. ${caption}`} />
            </a>
            <figcaption className="mt-4">{caption}</figcaption>
          </figure>
        ))}
      </fieldset>
      <p className="mt-6 text-muted">Chrome captures of the setup component at 390px with simulated services. Thanks to Ram Krishna for sharing QuizHub. <a className="link" href="https://github.com/erkamyaman/unslop-anything/tree/main/docs/examples/quizhub#replaying-the-failure">See the test and code changes</a></p>
    </section>
  )
}
