export const inline = (text: string) =>
  text
    .replace(/[&<>]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[sign]!)
    .replace(/`([^`]+)`/g, '<code>$1</code>')

export default function Html({ as: Tag = 'p', html, className }: { as?: 'p' | 'dd' | 'span' | 'div'; html: string; className?: string }) {
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />
}
