import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { examples, vocabulary, exampleFor } from '../content/rule-examples.mjs'
import { rules } from '../scripts/site-data.mjs'

const page = (path) => readFileSync(new URL('../dist/client/rules/' + path + 'index.html', import.meta.url), 'utf8')
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#x27;')

test('each rule has an accessible comparison with the exact detector fixtures', () => {
  assert.deepEqual(Object.keys(examples).sort(), rules.map(r => r.id).sort())
  for (const rule of rules) {
    const html = page(rule.id + '/')
    const scene = exampleFor(rule.id)
    assert.ok(html.includes('<legend>' + escape(scene.context) + '</legend>'), rule.id)
    assert.notEqual(scene.before.note, scene.after.note)
    for (const [choice, panel, note, code] of [['before', 'problem', scene.before.note, rule.bad], ['after', 'fix', scene.after.note, rule.good]]) {
      assert.ok(html.includes(`id="rx-${choice}" aria-controls="rx-${panel}" aria-describedby="rx-${panel}-note"`), rule.id)
      assert.ok(html.includes(`for="rx-${choice}"`), rule.id)
      assert.ok(html.includes(`id="rx-${panel}"`), rule.id)
      assert.ok(html.includes(`id="rx-${panel}-note"`), rule.id)
      assert.ok(html.includes(escape(note)), rule.id)
      assert.ok(html.replace(/<[^>]+>/g, '').includes(escape(code)), rule.id)
    }
  }
})

test('design vocabulary links to every example and back', () => {
  const index = page('')
  assert.deepEqual(new Set(Object.values(examples).map(e => e.term)), new Set(Object.keys(vocabulary)))
  for (const { id } of rules) {
    const { term, termName } = exampleFor(id)
    assert.equal(index.split(` id="${term}"`).length, 2, term)
    assert.ok(index.includes(`href="/rules/${id}/#example"`), id)
    assert.ok(page(id + '/').includes(`href="/rules/#${term}">${escape(termName)}</a>`), term)
  }
})
