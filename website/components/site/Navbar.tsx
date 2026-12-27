import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { docsNav, mainNav } from '../../lib/nav'
import { NAME, REPO } from '../../lib/site'
import SearchDialog from './SearchDialog'
import { CloseIcon, GitHubIcon, MenuIcon, SearchIcon } from './icons'

const Brand = () => (
  <a href="/" className="flex h-11 shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-bold min-[20rem]:gap-2.5 min-[20rem]:text-[17px]">
    <img src="/img/logo-96.png" width="34" height="34" alt="" className="rounded-lg" />
    {NAME}
  </a>
)

export default function Navbar({ path }: { path: string }) {
  const [ready, setReady] = useState(false)
  const [searching, setSearching] = useState(false)
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    setReady(true)
    const onKey = (event: KeyboardEvent) => {
      if (menu.current?.open) return
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')
      if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') || (event.key === '/' && !typing)) {
        event.preventDefault()
        setSearching(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!open) return
    const dialog = menu.current
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog?.showModal()
    const wide = matchMedia('(min-width: 64rem)')
    const close = () => dialog?.close()
    wide.addEventListener('change', close)
    return () => {
      wide.removeEventListener('change', close)
      document.body.style.overflow = overflow
    }
  }, [open])

  return (
    <div className="wrap flex h-16 items-center min-[20rem]:gap-2">
      <Brand />
      <nav aria-label="Main" className="ms-auto hidden items-center gap-1 lg:flex">
        {mainNav.map((item) => {
          const here = path.startsWith(item.path)
          return (
            <a key={item.path} href={item.path} aria-current={here ? (path === item.path ? 'page' : 'true') : undefined} className="nav-link">
              {item.title}
            </a>
          )
        })}
      </nav>
      <button type="button" disabled={!ready} onClick={() => setSearching(true)} className="search-button ms-auto lg:ms-3" aria-label="Search">
        <SearchIcon />
        <span className="hidden lg:inline">Search</span>
        <kbd className="hidden lg:inline">/</kbd>
      </button>
      <a href={REPO} target="_blank" rel="noopener" className="icon-button -me-2.5 hidden lg:inline-flex">
        <GitHubIcon />
        <span className="sr-only">GitHub (opens in a new tab)</span>
      </a>
      <button type="button" disabled={!ready} onClick={() => setOpen(true)} aria-expanded={open} aria-label="Open the menu" className="icon-button -me-2.5 lg:hidden">
        <MenuIcon />
      </button>

      {open &&
        createPortal(
          <dialog ref={menu} aria-label="Menu" onClose={() => setOpen(false)} className="menu">
            <button type="button" tabIndex={-1} aria-label="Close the menu" onClick={() => menu.current?.close()} className="absolute inset-0 cursor-default" />
            <div className="absolute inset-y-0 end-0 flex w-[min(20rem,88vw)] flex-col bg-bg text-fg">
              <div className="flex h-16 shrink-0 items-center justify-between border-b border-line ps-6 pe-3">
                <span className="font-bold">Menu</span>
                <button type="button" autoFocus onClick={() => menu.current?.close()} aria-label="Close the menu" className="icon-button">
                  <CloseIcon />
                </button>
              </div>
              <nav aria-label="All pages" className="flex-1 overflow-y-auto px-3 py-4">
                <ul className="mb-5 border-b border-line pb-4">
                  {mainNav.map((item) => (
                    <li key={item.path}>
                      <a href={item.path} aria-current={path === item.path ? 'page' : undefined} className="side-link text-base font-semibold">{item.title}</a>
                    </li>
                  ))}
                  <li>
                    <a href={REPO} target="_blank" rel="noopener" className="side-link text-base font-semibold">
                      GitHub<span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                </ul>
                {docsNav.map((group) => (
                  <div key={group.title} className="mb-5">
                    <h2 className="side-title">{group.title}</h2>
                    <ul>
                      {group.items.map((item) => (
                        <li key={item.path}>
                          <a href={item.path} aria-current={path === item.path ? 'page' : item.path === '/rules/' && path.startsWith('/rules/') ? 'true' : undefined} className="side-link">{item.title}</a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
            </div>
          </dialog>,
          document.body,
        )}
      <SearchDialog open={searching} onClose={() => setSearching(false)} />
    </div>
  )
}
