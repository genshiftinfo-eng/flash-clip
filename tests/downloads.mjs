import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import assert from 'node:assert/strict'
const base = 'http://localhost:' + (process.env.PORT || 3000)
const ip = Object.values(networkInterfaces())
  .flat()
  .find((x) => x.family === 'IPv4' && !x.internal)?.address
if (ip) assert.equal((await fetch(base.replace('localhost', ip) + '/downloads/')).status, 200)
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const p = await b.newPage({ acceptDownloads: true, viewport: { width: 1100, height: 940 } })
  p.on('pageerror', (e) => {
    throw e
  })
  await p.goto(base + '/downloads/')
  await p.screenshot({ path: 'test-results/downloads.png' })
  const hashes = Object.fromEntries(
    readFileSync('dist/delivery/SHA256SUMS.txt', 'utf8')
      .trim()
      .split('\n')
      .map((s) => s.split('  ').reverse()),
  )
  async function get(locator) {
    const [download] = await Promise.all([p.waitForEvent('download'), locator.click()])
    const name = download.suggestedFilename()
    const h = createHash('sha256')
    for await (const bytes of await download.createReadStream()) h.update(bytes)
    assert.equal(h.digest('hex'), hashes[name])
    console.log('Browser download verified', name)
    await download.delete()
  }
  for (const link of await p.locator('.direct').all()) await get(link)
  await p.evaluate(() => {
    window.showSaveFilePicker = async ({ suggestedName }) =>
      (await navigator.storage.getDirectory()).getFileHandle(suggestedName, { create: true })
  })
  await p.locator('article').last().locator('.choose').click()
  await p.getByText(/Verified and saved/).waitFor()
  const sum = await p.evaluate(async () => {
    const file = await (
      await (await navigator.storage.getDirectory()).getFileHandle('Lunar-Orbit.mp4')
    ).getFile()
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('')
  })
  assert.equal(sum, hashes['Lunar-Orbit.mp4'])
  console.log('File writer verified with browser storage picker fixture')
  const first = p.locator('article').first()
  await first.locator('.retry').click()
  await first.getByText('Pause transfer').click()
  await first.getByText('Paused.').waitFor()
  await first.locator('.retry').click()
  const save = first.locator('.save')
  await save.waitFor({ timeout: 120000 })
  await get(save)
  const range = await fetch(base + '/downloads/Flash-Clip.zip', { headers: { Range: 'bytes=-24' } })
  assert.equal(range.status, 206)
  assert.equal((await range.arrayBuffer()).byteLength, 24)
  console.log('Multipart pause/resume and range verified')
} finally {
  await b.close()
}
