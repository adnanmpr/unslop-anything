export { docsNav, mainNav, type NavItem } from '../content/nav.mjs'

export const inShell = (path: string) => /^\/(docs|rules|study|start|about|privacy)\//.test(path)
