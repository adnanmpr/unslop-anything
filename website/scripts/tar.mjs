import { gzipSync } from 'node:zlib'

const octal = (value, length) => value.toString(8).padStart(length - 1, '0') + '\0'

export function archive(files) {
  const blocks = []
  for (const { path, data } of files) {
    if (Buffer.byteLength(path) > 100) throw new Error(`${path} is too long for the archive`)
    const head = Buffer.alloc(512)
    const put = (text, at) => head.write(text, at, 'latin1')
    put(path, 0)
    put(octal(0o644, 8), 100)
    put(octal(0, 8), 108)
    put(octal(0, 8), 116)
    put(octal(data.length, 12), 124)
    put(octal(0, 12), 136)
    put('        ', 148)
    put('0', 156)
    put('ustar\x0000', 257)
    put(`${head.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0')}\0 `, 148)
    blocks.push(head, data, Buffer.alloc((512 - (data.length % 512)) % 512))
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]), { level: 9 })
}
