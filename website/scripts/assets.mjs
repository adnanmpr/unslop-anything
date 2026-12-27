import { readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist/client/', import.meta.url))
const types = {
  '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.avif': 'image/avif', '.webp': 'image/webp', '.woff2': 'font/woff2', '.gz': 'application/gzip',
}
const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile()

export const assets = {
  async fetch(input) {
    const url = new URL(input instanceof Request ? input.url : input)
    const path = join(dist, normalize(decodeURIComponent(url.pathname)))
    const file = url.pathname.endsWith('/') ? join(path, 'index.html') : path
    if (isFile(file)) return new Response(readFileSync(file), { headers: { 'content-type': types[extname(file)] ?? 'application/octet-stream' } })
    if (isFile(join(path, 'index.html'))) return new Response(null, { status: 307, headers: { location: `${url.pathname}/${url.search}` } })
    const missing = join(dist, '404.html')
    return new Response(isFile(missing) ? readFileSync(missing) : 'Not found', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } })
  },
}
