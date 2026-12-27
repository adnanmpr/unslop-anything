declare module 'virtual:site-data' {
  export interface Rule {
    id: string
    title: string
    why: string
    fix: string
    message: string
    severity: 'critical' | 'noticeable' | 'minor'
    path: string
    unreleased: boolean
    where: string
    files: string
    silence: string
  }
  export interface Family {
    id: string
    name: string
    about: string
    rules: Rule[]
  }
  export interface Finding {
    rule: string
    title: string
    count: number
  }
  export interface Screen {
    id: string
    label: string
    plate: string
    before: Finding[]
    after: Finding[]
  }
  export interface Complaint {
    id: string
    name: string
    more: string
    home: boolean
    apple: number
    play: number
  }
  interface Estimate {
    reference: { share: number; ci: [number, number] }
    four: { share: number }
  }
  interface Research {
    corpus: { platforms: Record<'apple' | 'play', { apps: number }>; totals: { corpus: number } }
    platforms: Record<'apple' | 'play', { estimates: Record<string, Estimate> }>
    fourStar: Record<'apple' | 'play', { estimates: Record<string, Estimate> }>
    generatedAt: string
  }
  const data: {
    version: string
    numbers: { stars: number; downloads: number }
    released: number
    families: Family[]
    screens: Screen[]
    complaints: Complaint[]
    fixable: { apple: number; play: number }
    research: Research
  }
  export default data
}
