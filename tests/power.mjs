import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const p = await context.newPage(),
  base = 'http://localhost:' + (process.env.PORT || 3000)
p.setDefaultTimeout(20000)
const click = (name, t = p) => t.getByRole('button', { name, exact: true }).first().click()
const err = []
p.on('pageerror', (e) => err.push(e.message))
try {
  await p.goto(base + '/#downloads')
  await click('Try sample batch')
  await click('Fetch media')
  await p.locator('.job').nth(1).waitFor()
  console.log('Batch', await p.locator('.job').allTextContents())
  await p.screenshot({ path: 'test-results/download-panel.png' })
  await p.evaluate(() => {
    window.showSaveFilePicker = undefined
  })
  const pending = p.waitForEvent('download')
  await click('Save ZIP')
  const archive = 'test-results/verified-downloads.zip'
  await (await pending).saveAs(archive)
  execFileSync('unzip', ['-tq', archive])
  for (const filename of ['Orbit-360p.mp4', 'Soundtrack.m4a']) {
    const actual = execFileSync('unzip', ['-p', archive, '*' + filename])
    assert(actual.equals(readFileSync('apps/studio/public/examples/' + filename)))
  }
  console.log('Both original downloads match their sources byte for byte')
  await click('Try HLS')
  await click('Check available qualities')
  await p.getByLabel('Stream quality').selectOption({ index: 2 })
  await click('Fetch media')
  await p.locator('.job').nth(2).waitFor()
  const d = p.waitForEvent('download')
  await click('Save file')
  const path = 'test-results/quality.mp4'
  await (await d).saveAs(path)
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path]),
  )
  assert(probe.streams.some((s) => s.height === 360) && probe.streams.some((s) => s.codec_type === 'audio'))
  console.log('Selected HLS track and audio verified', probe.format.duration)
  await click('Edit video')
  await p.locator('.source').filter({ hasText: 'orbit-360.mp4' }).first().waitFor()
  await click('Import')
  await p.getByLabel('Media URL').fill('https://youtu.be/abcdefghijk?si=tracking')
  await click('Open')
  assert.equal(
    await p.getByText('Open video on YouTube').getAttribute('href'),
    'https://www.youtube.com/watch?v=abcdefghijk',
  )
  await p.keyboard.press('Escape')
  const tab = await context.newPage()
  await tab.goto(base + '/')
  await tab.locator('.source').filter({ hasText: 'orbit-360.mp4' }).first().waitFor()
  const setTime = async (t, av) => {
    const input = t.getByLabel('start time', { exact: true })
    await input.fill(av)
    await input.press('Enter')
    await t.waitForTimeout(700)
  }
  await setTime(p, '1')
  await setTime(tab, '2')
  await tab.getByText(/This project changed/).waitFor()
  await p.reload()
  await p.locator('.source').filter({ hasText: 'orbit-360.mp4' }).first().waitFor()
  assert.equal(await p.getByLabel('start time', { exact: true }).inputValue(), '00:00:01.000')
  console.log('Concurrent stale save rejected')
  await tab.close()
  await p.evaluate(() => {
    navigator.storage.estimate = async () => ({ quota: 1024, usage: 1010 })
  })
  await p.locator('input[type=file]').first().setInputFiles('test-results/fixture.mp4')
  await p.getByText(/Free browser storage/).waitFor()
  console.log('Low space reported before import')
  assert.deepEqual(err, [])
} catch (e) {
  console.error((await p.locator('body').innerText()).slice(-750))
  console.error(err.slice(-3))
  throw e
} finally {
  await b.close()
}
