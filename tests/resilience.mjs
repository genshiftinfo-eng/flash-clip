import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const p = await b.newPage({ viewport: { width: 1380, height: 860 } })
const base = 'http://localhost:' + (process.env.PORT || 3000)
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
p.setDefaultTimeout(18000)
try {
  await p.route('**/sample.json', (r) => r.fulfill({ status: 503, body: 'Unavailable' }))
  await p.goto(base)
  await p.getByText(/Sample is unavailable/).waitFor()
  await p
    .locator('input[type=file]')
    .first()
    .setInputFiles([
      { name: 'invalid.mp4', mimeType: 'video/mp4', buffer: Buffer.from('bad file') },
      { name: 'good.mp4', mimeType: 'video/mp4', buffer: readFileSync('test-results/fixture.mp4') },
    ])
  await p.getByText('good.mp4', { exact: true }).first().waitFor()
  await p.getByText(/Could not import 1 of 2/).waitFor()
  console.log('Missing sample and mixed valid and invalid imports handled')
  await p.keyboard.press('Shift+ArrowRight')
  await click('Split')
  let first = true
  await p.route('**/runtime/media.js', (r) => {
    if (!first) return r.continue()
    first = false
    return r.fulfill({
      contentType: 'text/javascript',
      body: "self.onmessage=()=>postMessage({error:'Test interruption'})",
    })
  })
  await click('Export')
  await p.getByLabel('Format', { exact: true }).selectOption('WAV')
  await p.getByLabel('Range', { exact: true }).selectOption('All clips')
  await click('Start export')
  await p.getByText('Test interruption').waitFor()
  assert.equal(await p.locator('.job').filter({ hasText: 'Ready' }).count(), 1)
  await click('Retry export')
  await p.locator('.job').filter({ hasText: 'Ready' }).nth(1).waitFor()
  console.log('Independent job failure, continuation and retry passed')
  await p.unroute('**/sample.json')
  await p.reload()
  await p.locator('video').first().waitFor()
  // Only replace the operating-system screen chooser, use a real MediaRecorder and changing frames.
  await p.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 480
      canvas.height = 270
      const ctx = canvas.getContext('2d')
      const interval = setInterval(() => {
        ctx.fillStyle = 'black'
        ctx.fillRect(0, 0, 480, 270)
        ctx.fillStyle = 'white'
        ctx.fillRect((performance.now() / 5) % 480, 30, 15, 180)
      }, 33)
      const stream = canvas.captureStream(30)
      window.capture = stream
      setTimeout(() => clearInterval(interval), 5000)
      return stream
    }
  })
  await click('Import')
  await click('Record screen or tab')
  await click('Choose screen')
  await p.waitForTimeout(1800)
  await p.getByRole('button', { name: /Stop & import/ }).click()
  await p.locator('.source').filter({ hasText: 'Recording' }).first().waitFor()
  assert(await p.evaluate(() => window.capture.getTracks().every((t) => t.readyState === 'ended')))
  console.log('Recorded changing canvas frames, stopped tracks and imported the recording')
  let touched = false
  await p.route('**/blocked.m3u8', (r) =>
    r.fulfill({
      contentType: 'application/vnd.apple.mpegurl',
      body: '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="secret.key"\n#EXTINF:10,\nblocked.ts\n#EXT-X-ENDLIST',
    }),
  )
  await p.route('**/secret.key', (r) => {
    touched = true
    return r.abort()
  })
  const inaccessible = await p.evaluate(async () => {
    const w = new Worker('/runtime/media.js')
    return new Promise((resolve) => {
      setTimeout(() => {
        w.terminate()
        resolve('timeout')
      }, 5000)
      w.onmessage = ({ data }) => {
        if (data.error || data.result) {
          resolve(data.error || 'unexpected output')
          w.terminate()
        }
      }
      w.postMessage({ op: 'hls', url: location.origin + '/blocked.m3u8', id: 'encrypted' })
    })
  })
  assert.match(inaccessible, /encrypted/i)
  assert(!touched)
  console.log('Skipped encrypted HLS without key retrieval', inaccessible)
} catch (e) {
  console.error((await p.locator('body').innerText()).slice(-700))
  throw e
} finally {
  await b.close()
}
