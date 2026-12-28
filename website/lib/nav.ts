export { docsNav, mainNav } from '../content/nav.mjs'
export type NavItem = (typeof import("../content/nav.mjs").mainNav)[number]

export const inShell = (path: string) => /^\/(docs|rules|study|start|about|privacy)\//.test(path)
