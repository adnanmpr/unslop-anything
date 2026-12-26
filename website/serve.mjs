import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import worker from './worker/index.mjs'
import { assets } from './lib/assets.mjs'

const port = Number(process.env.PORT ?? 4310)

createServer(async (incoming, outgoing) => {
  const hasBody = !['GET', 'HEAD'].includes(incoming.method)
  const request = new Request(`http://localhost:${port}${incoming.url}`, {
    method: incoming.method,
    headers: Object.entries(incoming.headers).map(([key, value]) => [key, String(value)]),
    ...(hasBody && { body: Readable.toWeb(incoming), duplex: 'half' }),
  })
  const response = await worker.fetch(request, { ASSETS: assets })
  outgoing.writeHead(response.status, Object.fromEntries(response.headers))
  outgoing.end(Buffer.from(await response.arrayBuffer()))
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`))
