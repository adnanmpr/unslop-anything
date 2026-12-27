import { defineHead } from 'void'
import data from 'virtual:site-data'

export const head = defineHead(() => ({
  title: `The ${data.released} rules`,
  meta: [{ name: 'description', content: 'Every pattern the Unslop Anything scanner finds in code, with the reason, the fix and a way to keep it on purpose.' }],
}))
