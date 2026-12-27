import { NPM, REPO, UPDATED } from '../../lib/site'

const columns: [string, [string, string][]][] = [
  ['Use it', [['Install', '/docs/install/'], ['Commands', '/docs/commands/'], ['Scan a project', '/docs/scan/'], ['Pricing', '/pricing/']]],
  ['Project', [['GitHub', REPO], ['npm', NPM], ['Releases', `${REPO}/releases`], ['Report a wrong finding', `${REPO}/issues/new/choose`]]],
  ['About', [['Who makes this', '/about/'], ['What people complain about', '/study/'], ['Sponsor', 'https://github.com/sponsors/erkamyaman'], ['Privacy', '/privacy/']]],
]
const day = new Date(UPDATED).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-line">
      <div className="wrap py-14">
        <div className="grid gap-x-8 gap-y-10 sm:grid-cols-[repeat(3,auto)] sm:justify-between lg:grid-cols-[minmax(0,24rem)_repeat(3,auto)]">
          <p className="max-w-sm text-muted sm:col-span-3 lg:col-span-1">
            Dedicated to Vincent van Gogh, who was not seen, had to be seen, and saw an awful lot more than human eyes could possibly bear. Rest under the starry, starry night.
          </p>
          {columns.map(([title, links]) => (
            <nav key={title} aria-label={title}>
              <h2 className="mb-2 font-bold">{title}</h2>
              <ul>
                {links.map(([label, href]) => (
                  <li key={href}><a href={href} className="footer-link">{label}</a></li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="mt-12 text-sm text-muted">
          Made in Türkiye by <a href="https://erkamyaman.dev/" className="underline underline-offset-2">Erkam Yaman</a>. <a href={`${REPO}/blob/main/LICENSE`} className="underline underline-offset-2">MIT license</a>. There is no Unslop Anything coin or token. Anyone selling one has nothing to do with this project. Page updated <time dateTime={UPDATED}>{day}</time>.
        </p>
      </div>
    </footer>
  )
}
