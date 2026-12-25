import { extname } from 'node:path'
import { banner } from '../lib/layout.mjs'
import { esc, inline } from '../lib/text.mjs'
import { byFamily, detector, name, origin, released, rules, updated, version } from '../lib/site.mjs'

const stackNames = { swift: 'Swift', kotlin: 'Kotlin', dart: 'Dart', js: 'JavaScript and TypeScript', web: 'HTML, Vue, Svelte, Astro and server templates', xml: 'Android XML', css: 'CSS', localized: 'translation files' }
const lineComment = (id) => `// unslop-anything-ignore ${id}`
const comments = {
  '.html': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.vue': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.svelte': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.astro': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.xml': (id) => `<!-- unslop-anything-ignore ${id} -->`,
  '.css': (id) => `/* unslop-anything-ignore ${id} */`,
  '.tsx': (id) => `{/* unslop-anything-ignore ${id} */}`,
}
const languages = { '.tsx': 'tsx', '.ts': 'ts', '.css': 'css', '.html': 'html', '.swift': 'swift', '.kt': 'kotlin', '.dart': 'dart', '.vue': 'vue', '.svelte': 'svelte', '.astro': 'astro', '.xml': 'xml' }

const listed = new Intl.ListFormat('en')
const upper = (text) => text[0].toUpperCase() + text.slice(1)

export const facts = (rule) => ({
  where: rule.platforms ? (rule.platforms.includes('universal') ? 'phone apps, and projects that ship to phone and web' : 'phone apps') : 'websites and phone apps',
  files: rule.stacks ? listed.format(rule.stacks.map((s) => stackNames[s])) : 'every file type it reads',
  silence: (comments[extname(rule.file)] ?? lineComment)(rule.id),
})

const code = (rule, text, hits) => `<pre class="lines" data-lang="${languages[extname(rule.file)] ?? ''}" tabindex="0"><code>${text.split('\n').map((line, i) => `<span${hits.has(i + 1) ? ' class="hit"' : ''}>${esc(line)}\n</span>`).join('')}</code></pre>`

const ordered = byFamily.flatMap((family) => family.rules)

const rulePages = ordered.map((rule, i) => {
  const family = byFamily.find((f) => f.id === rule.family)
  const hits = new Set(detector.scanSource(rule.bad, rule.file, { kind: rule.kind ?? 'web' }).filter((f) => f.rule === rule.id).map((f) => f.line))
  const { where, files, silence } = facts(rule)
  const next = ordered[i + 1]
  const known = released.length
  return {
    path: rule.path,
    title: `${rule.title} (${rule.id}) | ${name}`,
    heading: rule.title,
    description: rule.why,
    kind: 'rule',
    jsonld: [
      { '@type': 'TechArticle', '@id': `${origin}${rule.path}#article`, headline: rule.title, description: rule.why, dateModified: updated, author: { '@id': `${origin}/#maker` }, isPartOf: { '@id': `${origin}/#site` } },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Rules', item: `${origin}/rules/` }, { '@type': 'ListItem', position: 2, name: rule.title, item: origin + rule.path }] },
    ],
    main: `${banner(esc(rule.title), esc(rule.why))}
<div class="wrap rule">
${rule.unreleased ? `<p class="note">This rule is not in version ${version} yet. It comes with the next release.</p>` : ''}
<div class="compare">
<section><h2>Flagged</h2>${code(rule, rule.bad, hits)}</section>
<section><h2>Better</h2>${code(rule, rule.good, new Set())}</section>
</div>
<div class="two">
<div class="prose">
<h2>How to fix it</h2>
<p>${inline(rule.fix)}</p>
<h2>Keep it on purpose</h2>
<p>Put this comment on the same line or the line above:</p>
<pre data-lang="text" tabindex="0"><code>${esc(silence)}</code></pre>
<p>To allow it in the whole project, add <code>${rule.id}</code> to <a href="/docs/scan/#silence-a-rule-or-a-folder">the config file</a>. Write the reason in <a href="/docs/chart/">the chart</a>, so the skill stops bringing it up too.</p>
</div>
<dl class="about">
<dt>Name</dt><dd><code>${rule.id}</code></dd>
<dt>Level</dt><dd>${upper(rule.severity)}</dd>
<dt>Group</dt><dd><a href="/rules/#${family.id}">${family.name}</a></dd>
<dt>Checked in</dt><dd>${upper(where)}: ${files}</dd>
<dt>What the scanner says</dt><dd>${esc(rule.message)}</dd>
</dl>
</div>
<p class="after" data-agent="skip">${next ? `<a class="next" href="${next.path}">Next: ${esc(next.title)}</a>` : ''}<a href="/rules/">All ${known} rules</a></p>
</div>`,
  }
})

const index = {
  path: '/rules/',
  title: `The ${released.length} rules | ${name}`,
  heading: `${released.length} rules`,
  description: `Every pattern the ${name} scanner finds in code, with the reason, a flagged example and a better one.`,
  kind: 'page',
  main: `${banner(`${released.length} rules`, 'Every pattern the scanner finds in code. Each has a reason, a flagged example, a better one and a way to keep it on purpose.')}
<div class="wrap rules">
<div class="find" data-agent="skip" hidden><label for="filter">Find a rule</label><input id="filter" type="search" autocomplete="off"><p id="filter-count" role="status"></p></div>
${byFamily.map((family) => `<section class="family" id="${family.id}" data-group><div><h2>${family.name}</h2><p>${family.about}</p></div>
<ul>${family.rules.map((rule) => `<li data-find="${esc(`${rule.id} ${rule.title} ${rule.message} ${rule.why}`.toLowerCase())}"><h3><a href="${rule.path}">${esc(rule.title)}</a></h3><p>${esc(rule.why)}</p>${rule.unreleased ? '<p class="small">Comes with the next release.</p>' : ''}</li>`).join('')}</ul></section>`).join('\n')}
</div>`,
}

if (rules.length !== ordered.length) throw new Error('A rule belongs to no family')
export default [index, ...rulePages]
