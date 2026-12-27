import { defineHead } from 'void'
import data from 'virtual:site-data'

const { corpus } = data.research
const apps = (corpus.platforms.apple.apps + corpus.platforms.play.apps).toLocaleString('en')

export const head = defineHead(() => ({
  title: 'What app reviews complain about',
  meta: [{ name: 'description', content: `A study of ${corpus.totals.corpus.toLocaleString('en')} reviews of ${apps} apps: what low-rated App Store and Google Play reviews complain about, how it was measured and where it is weak.` }],
}))
