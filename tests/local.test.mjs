import { test } from 'node:test'
import { localMedia } from '../scripts/local-media.mjs'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
test('local helper defaults off, binds requests to a trusted origin and exact HTTPS host', async () => {
  assert.equal(localMedia(), undefined)
  process.argv.push('--allow-media=*.example.org')
  assert.throws(localMedia)
  process.argv.pop()
  process.argv.push('--allow-media=assets.example.org')
  const serve = localMedia()
  process.argv.pop()
  const server = createServer(serve)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const original = globalThis.fetch,
    called = []
  globalThis.fetch = async (url, opts) => {
    called.push(url.hostname)
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.redirect, 'manual')
    if (url.pathname === '/page') return new Response('No', { headers: { 'Content-Type': 'text/html' } })
    if (url.pathname === '/go') return Response.redirect('https://other.example.org/file.mp4')
    return new Response('test data', { headers: { 'Content-Type': 'video/mp4' } })
  }
  const origin = 'http://127.0.0.1:' + server.address().port
  function send(link, headers = {}) {
    return new Promise((resolve, reject) => {
      const req = request(
        origin + '/_local/media',
        {
          method: 'POST',
          headers: { 'X-Flash-Clip': 'direct', 'Sec-Fetch-Site': 'same-origin', Origin: origin, ...headers },
        },
        (res) => {
          res.resume()
          res.on('end', () => resolve(res.statusCode))
        },
      )
      req.on('error', reject)
      req.end(link)
    })
  }
  try {
    const url = 'https://assets.example.org/clip.mp4'
    for (const v of [
      url.replace('https', 'http'),
      url.replace('assets', 'other'),
      url.replace('assets', 'user@assets'),
      url.replace('mp4', 'm3u8'),
      url.replace('org', 'org:8443'),
    ])
      assert.equal(await send(v), 403)
    assert.equal(await send(url, { Origin: 'https://example.org' }), 403)
    assert.equal(await send(url, { 'Sec-Fetch-Site': 'cross-site' }), 403)
    assert.equal(called.length, 0)
    assert.equal(await send('https://assets.example.org/page'), 415)
    assert.equal(await send('https://assets.example.org/go'), 415)
    assert.equal(await send(url), 200)
    assert.equal(called.length, 3)
  } finally {
    globalThis.fetch = original
    server.closeAllConnections()
    server.close()
  }
})
