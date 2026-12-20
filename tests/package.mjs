// A browser integration test of the packaged JS with test doubles only at chrome.* boundaries.
// This is separate from chrome.mjs, which requires a machine that permits unpacked extensions.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const root = resolve('dist/chrome')
const manifest = JSON.parse(readFileSync(root + '/manifest.json'))
assert.equal(manifest.manifest_version, 3)
assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'downloads', 'storage'])
for (const n of [
  ...Object.values(manifest.icons),
  manifest.action.default_popup,
  manifest.background.service_worker,
  'studio.html',
  'runtime/media.js',
])
  assert(existsSync(root + '/' + n))
execFileSync('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-i',
  'test-results/fixture.mp4',
  '-c',
  'copy',
  '-hls_time',
  '2',
  '-hls_playlist_type',
  'vod',
  'test-results/vod.m3u8',
])
const server = createServer((req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path.includes('vod')) console.log(path)
    if (path === '/fixture') {
      res.setHeader('Content-Type', 'text/html')
      return res.end(
        '<title>Flight sequence</title><video src="/fixture.mp4" controls></video><a href="/fixture.mp4">Duplicate</a><a href="/vod.m3u8">Stream</a>',
      )
    }
    const file = path.match(/^\/(fixture.mp4|vod\d*.(ts|m3u8))$/)
      ? resolve('test-results' + path)
      : resolve(root, '.' + path)
    if (!file.startsWith(root + sep) && !file.startsWith(resolve('test-results') + sep)) throw Error()
    const mime = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.ts': 'video/mp2t',
      '.wasm': 'application/wasm',
      '.mp4': 'video/mp4',
      '.m3u8': 'application/vnd.apple.mpegurl',
      '.css': 'text/css',
      '.woff2': 'font/woff2',
    }
    res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream')
    res.setHeader('Content-Security-Policy', manifest.content_security_policy.extension_pages)
    const data = readFileSync(file)
    res.setHeader('Content-Length', data.length)
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
})
await new Promise((r) => server.listen(3546, '127.0.0.1', r))
const ctx = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const p = await ctx.newPage({ viewport: { width: 390, height: 600 } })
p.on('console', (m) => {
  console.log(m.text().slice(0, 200))
})
p.on('pageerror', (e) => console.log(e))
const base = 'http://127.0.0.1:3546'
try {
  await p.addInitScript(() => {
    const storage = {
      get: async (key) => ({ [key]: JSON.parse(localStorage.getItem(key) || 'null') }),
      set: async (v) => Object.keys(v).forEach((k) => localStorage.setItem(k, JSON.stringify(v[k]))),
      remove: async (key) => localStorage.removeItem(key),
    }
    Object.assign(window.chrome, {
      storage: { session: storage, local: storage },
      permissions: {
        request: async (opts) => !localStorage.getItem('deny') && opts.origins[0] === 'http://127.0.0.1/*',
        contains: async () => !localStorage.getItem('revoke'),
      },
      downloads: { search: async () => [] },
      tabs: {
        query: async () => [{ id: 1, url: localStorage.getItem('tabUrl') || location.origin + '/fixture' }],
        create: async ({ url }) => {
          localStorage.setItem('launched', url)
        },
      },
      runtime: {
        getURL: (s) => location.origin + '/' + s,
        id: 'fixture',
        sendMessage: async (msg) => {
          localStorage.setItem('cmd', JSON.stringify(msg))
          return { ok: true }
        },
      },
      scripting: {
        executeScript: async ({ func }) => {
          const iframe = document.createElement('iframe')
          iframe.hidden = true
          iframe.src = '/fixture'
          await new Promise((r) => {
            iframe.onload = r
            document.body.appendChild(iframe)
          })
          const v = iframe.contentDocument.querySelector('video')
          if (!v.duration) await new Promise((r) => (v.onloadedmetadata = r))
          document.body.appendChild(document.importNode(v, true)).hidden = true
          const copy = document.querySelector('video')
          if (!copy.duration) await new Promise((r) => (copy.onloadedmetadata = r))
          for (const a of iframe.contentDocument.querySelectorAll('a'))
            document.body.appendChild(document.importNode(a, true)).hidden = true
          document.title = iframe.contentDocument.title
          if (localStorage.getItem('variants')) {
            const meta = document.createElement('meta')
            meta.setAttribute('property', 'og:video:secure_url')
            meta.content = location.origin + '/movie.mp4'
            document.head.appendChild(meta)
            const data = document.createElement('script')
            data.type = 'application/ld+json'
            data.textContent = JSON.stringify({
              '@type': 'AudioObject',
              contentUrl: '/podcast.mp3',
              name: 'Interview audio',
            })
            document.head.appendChild(data)
          }
          const result = func()
          console.log(JSON.stringify(result))
          return [{ result }]
        },
      },
    })
  })
  await p.goto(base + '/popup.html')
  await p.getByText('Flight sequence').waitFor({ timeout: 6000 })
  assert.equal(await p.locator('article').count(), 2)
  await p.evaluate(() => localStorage.setItem('deny', '1'))
  await p.getByText('Trim in Studio').first().click()
  await p.getByText(/Access was declined/).waitFor()
  assert.equal(await p.evaluate(() => localStorage.getItem('launched')), null)
  await p.evaluate(() => localStorage.removeItem('deny'))
  await p.getByText('Choose start & end').click()
  await p.getByLabel('Start', { exact: true }).fill('2.2')
  await p.getByLabel('Start', { exact: true }).press('Enter')
  await p.getByLabel('End', { exact: true }).fill('4.2')
  await p.getByLabel('End', { exact: true }).press('Enter')
  await p.screenshot({ path: 'test-results/popup-test.png', fullPage: true })
  await p.getByText(/Open selection/).click()
  const url = await p.evaluate(() => localStorage.getItem('launched'))
  assert(url.startsWith(base + '/studio.html#') && !url.includes('fixture.mp4'))
  await p.setViewportSize({ width: 1280, height: 800 })
  await p.goto(url)
  await p.getByText('fixture.mp4').waitFor({ timeout: 16000 })
  assert.equal(await p.getByLabel('start time', { exact: true }).inputValue(), '00:00:02.200')
  assert.equal(await p.getByLabel('end time', { exact: true }).inputValue(), '00:00:04.200')
  console.log('Passed packaged detection, deduplication, timed handoff and import.')
  await p.getByRole('button', { name: 'Export', exact: true }).first().click()
  await p.getByText('Start export').click()
  await p.locator('.job').first().waitFor({ timeout: 30000 })
  assert.match(await p.locator('.job').first().innerText(), /Ready/)
  console.log('Passed packaged render under manifest CSP.')
  await p.getByRole('button', { name: 'Import', exact: true }).click()
  await p.getByLabel('Media URL').fill(base + '/vod.m3u8')
  await p.getByRole('button', { name: 'Open', exact: true }).click()

  await p.getByText('vod.mp4', { exact: true }).waitFor({ timeout: 15000 })
  await p.waitForFunction(() => Math.abs(document.querySelector('video')?.duration - 10) < 0.25)
  console.log('Passed clear HLS VOD remux.')
  await p.getByRole('button', { name: 'AI Clips' }).click()
  await p.getByText('Find highlights').click()
  await p.locator('.clip-item').first().waitFor()
  assert((await p.locator('.clip-item').count()) > 0)
  console.log('Passed local highlights.')
  await p.setViewportSize({ width: 390, height: 600 })
  await p.evaluate(() => localStorage.setItem('variants', 'yes'))
  await p.goto(base + '/popup.html')
  await p.getByText('Interview audio').waitFor()
  assert.equal(await p.locator('article').count(), 4)
  await p.getByLabel('Media type').selectOption('Audio')
  assert.equal(await p.locator('article').count(), 1)
  await p.getByLabel('Media type').selectOption('All')
  await p.getByText('Select files').click()
  await p.getByText('Queue 3 files').click()
  const queue = await p.evaluate(() => JSON.parse(localStorage.getItem('cmd')))
  assert(queue.items.length === 3 && !queue.items.some((j) => j.url.endsWith('m3u8')))
  await p.evaluate(() => {
    localStorage.removeItem('variants')
    localStorage.setItem('tabUrl', 'https://www.youtube.com/watch?v=abcdefghijk')
  })
  await p.goto(base + '/popup.html')
  await p.getByText('Premium downloads').waitFor()
  assert.equal(await p.locator('article').count(), 0)
  await p.getByText('Import exported video').click()
  const yt = await p.evaluate(() => localStorage.getItem('launched'))
  await p.setViewportSize({ width: 1360, height: 830 })
  await p.goto(yt)
  await p.getByText('Edit your own uploads').waitFor()
  const fresh = await p.evaluate(() => {
    const key = crypto.randomUUID()
    localStorage.setItem('revoke', '1')
    localStorage.setItem(
      key,
      JSON.stringify({ url: location.origin + '/fixture.mp4', expires: Date.now() + 60000 }),
    )
    return key
  })
  await p.goto(base + '/studio.html#' + fresh)
  await p.reload()
  await p.getByText(/Allow access to this media host/).waitFor()
  assert.equal(await p.evaluate((k) => localStorage.getItem(k), fresh), null)
  console.log(
    'Passed denied and revoked access, metadata discovery, filtering, batch queue and Premium routing.',
  )
} catch (e) {
  console.log((await p.locator('body').innerText()).slice(-700))
  throw e
} finally {
  await ctx.close()
  server.close()
}
