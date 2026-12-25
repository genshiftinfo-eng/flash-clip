import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { existsSync, openSync, closeSync, createReadStream, fstatSync, realpathSync } from 'node:fs'
import { resolve, extname, sep, basename } from 'node:path'
import { localMedia } from './local-media.mjs'
const media = localMedia()
const root = realpathSync(process.env.ROOT || 'apps/studio/out')
const releases = resolve('dist/delivery')
const assetStage = resolve('.assets-stage')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.txt': 'text/plain; charset=utf-8',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.ts': 'video/mp2t',
  '.webm': 'video/webm',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.opus': 'audio/ogg; codecs=opus',
  '.smcube': 'application/octet-stream',
  '.webp': 'image/webp',
  '.lottie': 'application/zip',
}
const server = createServer((req, res) => {
  if (media && req.url === '/_local/media') return void media(req, res)
  let fd
  function finish(status, msg = '') {
    res.writeHead(status)
    res.end(msg)
  }
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return finish(405)
    const url = new URL(req.url, 'http://localhost')
    const pathname = decodeURIComponent(url.pathname)
    const delivery = pathname === '/downloads' || pathname.startsWith('/downloads/')
    const assetsDev = pathname === '/assets-dev' || pathname.startsWith('/assets-dev/')
    const base = delivery ? releases : assetsDev && existsSync(assetStage) ? realpathSync(assetStage) : root
    const name = delivery
      ? pathname.replace(/^\/downloads\/?/, '') || 'index.html'
      : assetsDev
        ? pathname.replace(/^\/assets-dev\/?/, '')
        : pathname.slice(1) || 'index.html'
    const file = realpathSync(resolve(base, name))
    if (!file.startsWith(base + sep)) return finish(404)
    if (assetsDev) {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    }
    fd = openSync(file, 'r')
    const st = fstatSync(fd)
    if (!st.isFile()) return finish(404)
    const size = st.size
    const ext = extname(file)
    if (ext === '.html') {
      const html = readFileSync(file, 'utf8')
      const hashes = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(
        (m) => "'sha256-" + createHash('sha256').update(m[1]).digest('base64') + "'",
      )
      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' " +
          hashes.join(' ') +
          "; object-src 'none'; base-uri 'none'; form-action 'self'; worker-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; connect-src 'self' http: https: blob:" +
          (!media && existsSync(releases) ? '' : "; frame-ancestors 'none'"),
      )
    }
    const part = url.searchParams.get('part')
    res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless')
    res.setHeader('Cache-Control', delivery || ext === '.zip' ? 'private, no-store' : 'no-cache')
    res.setHeader('Accept-Ranges', 'bytes')
    const tag = '"' + size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"'
    res.setHeader('ETag', tag)
    if (ext === '.zip' || (delivery && ext === '.mp4'))
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="' + basename(file).replace(/[^\w.\-]/g, '_') + '"',
      )
    let start = 0,
      end = size - 1,
      status = 200
    if (delivery && part !== null) {
      if (!/^\d{1,7}$/.test(part)) return finish(400)
      start = Number(part) * 1048576
      end = Math.min(size - 1, start + 1048575)
      res.setHeader('Content-Type', 'application/octet-stream')
      res.removeHeader('Content-Disposition')
    } else if (req.headers.range && (!req.headers['if-range'] || req.headers['if-range'] === tag)) {
      const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
      if (!r || !(r[1] || r[2])) return finish(416)
      start = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2]))
      if (r[1] && r[2]) end = Math.min(end, Number(r[2]))
      status = 206
    }
    if (start > end || !Number.isSafeInteger(start)) {
      res.setHeader('Content-Range', 'bytes */' + size)
      return finish(416)
    }
    if (status === 206) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
    res.setHeader('Content-Length', end - start + 1)
    if (req.method === 'HEAD') return finish(status)
    res.writeHead(status)
    const stream = createReadStream(file, { fd, start, end, autoClose: true })
    fd = undefined
    res.on('close', () => stream.destroy())
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  } catch {
    if (res.headersSent) res.destroy()
    else finish(404, 'Not found')
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
})
server.listen(
  Number(process.env.PORT || 3000),
  media ? '127.0.0.1' : process.env.BIND || (existsSync(releases) ? '0.0.0.0' : '127.0.0.1'),
  () => console.log('Flash Clip Studio ready'),
)
