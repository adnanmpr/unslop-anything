import data from 'virtual:site-data'
import { questions } from '../content/data.mjs'
import { NAME, NPM, ORIGIN, REPO, UPDATED } from './site'

const maker = { '@id': `${ORIGIN}/#maker` }
const site = { '@id': `${ORIGIN}/#site` }
const plain = (html: string) => html.replace(/<[^>]+>/g, '')

function own(path: string, title: string, description: string): object[] {
  const url = ORIGIN + path
  if (path === '/') {
    return [
      {
        '@type': 'SoftwareApplication', '@id': `${ORIGIN}/#app`, name: NAME, url, softwareVersion: data.version, description,
        applicationCategory: 'DeveloperApplication', operatingSystem: 'macOS, Linux, Windows', license: 'https://opensource.org/license/mit',
        author: maker, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, image: `${ORIGIN}/img/logo-512.png`, downloadUrl: NPM, sameAs: [REPO, NPM],
      },
      {
        '@type': 'FAQPage', '@id': `${ORIGIN}/#questions`,
        mainEntity: questions.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text: plain(text) } })),
      },
    ]
  }
  if (path === '/study/') {
    return [{
      '@type': 'Dataset', '@id': `${url}#data`, name: 'What low-rated app reviews complain about', description, url, creator: maker,
      datePublished: data.research.generatedAt.slice(0, 10), license: 'https://opensource.org/license/mit', isAccessibleForFree: true,
      distribution: { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${REPO}/blob/main/research/results/summary.json` },
    }]
  }
  if (path === '/about/') return [{ '@type': 'AboutPage', '@id': `${url}#page`, url, name: title, about: maker }]
  const parent = path.startsWith('/rules/') ? ['Rules', '/rules/'] : path.startsWith('/docs/') ? ['Docs', '/docs/'] : undefined
  if (!parent || path === '/rules/') return [{ '@type': 'WebPage', '@id': `${url}#page`, url, name: title, isPartOf: site }]
  const trail = [parent, ...(path === parent[1] ? [] : [[title, path]])]
  return [
    { '@type': 'TechArticle', '@id': `${url}#article`, headline: title, description, dateModified: UPDATED, author: maker, isPartOf: site },
    { '@type': 'BreadcrumbList', itemListElement: trail.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item: ORIGIN + item })) },
  ]
}

export const jsonld = (path: string, title: string, description: string) => ({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', ...site, url: `${ORIGIN}/`, name: NAME, inLanguage: 'en', publisher: maker },
    { '@type': 'Person', ...maker, name: 'Erkam Yaman', url: 'https://erkamyaman.dev/', sameAs: ['https://github.com/erkamyaman'] },
    ...own(path, title, description),
  ],
})
