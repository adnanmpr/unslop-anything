declare module '*/content/data.mjs' {
  export const questions: [string, string][]
  export const samples: string[]
  export const builds: {
    id: string
    name: string
    what: string
    kind: 'mobile' | 'web'
    runs: [number, number, number, number][]
    size: [number, number]
    changed: string
    before: string
    after: string
    phone?: { size: [number, number]; before: string; after: string }
  }[]
}
declare module '*/content/pricing.mjs' {
  interface Price {
    price: number
    buy: string | null
  }
  export const clean: { runs: number; pack: Price; monthly: Price; yearly: Price }
  export const check: { now: number; later: number; until: string; buy: string }
}
declare module '*/content/nav.mjs' {
  export interface NavItem {
    title: string
    path: string
  }
  export const mainNav: NavItem[]
  export const docsNav: { title: string; items: NavItem[] }[]
}
