import data from 'virtual:site-data'

const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const count = data.families.flatMap((family) => family.rules).filter((rule) => rule.unreleased).length
const word = words[count] ?? String(count)

export const upcoming = count > 0 && {
  title: `, and ${word} more with the next release`,
  note: ` ${word[0].toUpperCase()}${word.slice(1)} more ${count === 1 ? 'comes' : 'come'} with the next release.`,
}
