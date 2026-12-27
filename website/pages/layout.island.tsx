import '../style.css'
import '@void/md/theme-content.css'
import '../theme.css'
import { useShared } from '@void/react'
import { useFrontmatter } from '@void/md'
import Navbar from '../components/site/Navbar' with { island: 'load' }
import Toc from '../components/docs/Toc' with { island: 'load' }
import Footer from '../components/site/Footer'
import Shell from '../components/docs/Shell'
import { headingsOf } from '../lib/headings'
import { inShell } from '../lib/nav'

export default function Layout({ children }: { children: React.ReactNode }) {
  const path = useShared<{ path?: string }>()?.path ?? '/'
  const page = useFrontmatter() as { title?: string; description?: string } | undefined
  const headings = headingsOf(path)
  const source = page?.title && `pages${path === '/docs/' ? '/docs/index' : path.slice(0, -1)}.md`
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="skip">Skip to the content</a>
      <header className="sticky top-0 z-50 border-b border-line bg-bg">
        <Navbar path={path} />
      </header>
      {inShell(path) ? (
        <Shell path={path} headings={headings} toc={<Toc headings={headings} />} source={source} title={page?.title} lead={page?.description}>
          {children}
        </Shell>
      ) : (
        <main id="main-content" tabIndex={-1}>{children}</main>
      )}
      <Footer />
    </div>
  )
}
