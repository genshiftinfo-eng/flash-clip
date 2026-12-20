// Available only in the loopback launcher, with exact hostnames supplied at startup.
import { pipeline } from 'node:stream/promises'
import { isIP } from 'node:net'
export function localMedia() {
  const list = process.argv.find((a) => a.startsWith('--allow-media='))?.split('=')[1]
  if (!list) return
  const hosts = new Set(list.toLowerCase().split(','))
  for (const host of hosts) {
    if (
      !/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,63}$/.test(host) ||
      isIP(host) ||
      /(^|\.)(localhost|internal|local|youtube\.com|youtube-nocookie\.com|youtu\.be|googlevideo\.com)$/.test(
        host,
      )
    )
      throw Error('Use comma-separated public media hostnames without paths, ports or wildcards.')
  }
  return async (req, res) => {
    const fail = (code) => {
      if (res.headersSent) return res.destroy()
      res.writeHead(code)
      res.end()
    }
    const host = req.headers.host
    const port = req.socket.localPort
    if (
      !['127.0.0.1:' + port, 'localhost:' + port].includes(host) ||
      req.headers['x-flash-clip'] !== 'direct' ||
      req.headers['sec-fetch-site'] !== 'same-origin'
    )
      return fail(403)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify([...hosts]))
    }
    if (req.method !== 'POST' || req.headers.origin !== 'http://' + host) return fail(403)
    const abort = new AbortController()
    res.once('close', () => abort.abort())
    let response
    try {
      let raw = ''
      for await (const chunk of req) {
        if (chunk.length + raw.length > 16384) return fail(413)
        raw += chunk
      }
      const url = new URL(raw)
      if (
        url.protocol !== 'https:' ||
        url.port ||
        url.username ||
        url.password ||
        !hosts.has(url.hostname) ||
        /\.(?:mpd|m3u8)(?:$|\/)/i.test(url.pathname)
      )
        return fail(403)
      response = await fetch(url, {
        redirect: 'manual',
        credentials: 'omit',
        headers: { 'accept-encoding': 'identity' },
        signal: abort.signal,
      })
      const mime = response.headers.get('content-type')?.split(';')[0].trim() || ''
      if (
        response.status !== 200 ||
        !response.body ||
        !/^(?:video\/|audio\/|application\/(?:octet-stream|ogg)$)/i.test(mime) ||
        /mpegurl/i.test(mime)
      ) {
        await response.body?.cancel()
        return fail(response.status >= 400 ? response.status : 415)
      }
      const size = response.headers.get('content-length')
      if (size && !response.headers.get('content-encoding')) res.setHeader('Content-Length', size)
      res.setHeader('Content-Type', 'application/octet-stream')
      await pipeline(response.body, res, { signal: abort.signal })
    } catch {
      fail(502)
    }
  }
}
