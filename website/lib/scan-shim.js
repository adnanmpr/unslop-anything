const path = (() => {
  const basename = (file, ext = '') => {
    const name = String(file).split('/').pop()
    return ext && name.endsWith(ext) ? name.slice(0, -ext.length) : name
  }
  const extname = (file) => /^.+(\.[^.]*)$/.exec(basename(file))?.[1] ?? ''
  const isAbsolute = (file) => String(file).startsWith('/')
  const join = (...parts) => parts.filter(Boolean).join('/').replace(/\/+/g, '/')
  const resolve = (...parts) => parts.reduce((all, part) => (isAbsolute(part) ? part : join(all, part)), '/')
  const dirname = (file) => String(file).replace(/\/?[^/]*$/, '') || '.'
  return { basename, extname, isAbsolute, join, resolve, dirname, relative: (_, to) => String(to).replace(/^\//, ''), sep: '/' }
})()
const module = { exports: {} }
const process = { argv: [], env: {}, cwd: () => '/', platform: 'browser' }
const require = (name) => ({ path, fs: {}, url: {} })[name]
require.main = null
;(function (module, exports, require, process) {
/* detector */
})(module, module.exports, require, process)

addEventListener('message', ({ data: { id, text, name, kind } }) => {
  try {
    postMessage({ id, found: module.exports.scanSource(text, name, { kind }).map((f) => [f.rule, f.line]) })
  } catch (error) {
    postMessage({ id, error: String(error) })
  }
})
