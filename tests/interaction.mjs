import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  await page.goto('http://localhost:' + (process.env.PORT || 3000) + '/')
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 8)
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const waitForTime = (value) =>
    page.waitForFunction((t) => document.querySelector('input[aria-label="start time"]').value === t, value)
  const field = (name) => page.getByLabel(name, { exact: true }).inputValue()
  const handle = await page.locator('.handle.start').boundingBox()
  await page.mouse.move(handle.x + 3, handle.y + 15)
  await page.mouse.down()
  await page.mouse.move(handle.x + 91, handle.y + 15, { steps: 10 })
  await page.mouse.up()
  assert.notEqual(await field('start time'), '00:00:03.000')
  const edited = await field('start time')
  await click('Undo (Ctrl Z)')
  await waitForTime('00:00:03.000')
  assert.equal(await field('start time'), '00:00:03.000')
  await click('Redo (Ctrl Shift Z)')
  await waitForTime(edited)
  assert.notEqual(await field('start time'), '00:00:03.000')
  await click('Reset trim')
  await page.keyboard.press('Shift+ArrowRight')
  await click('Split')
  assert.equal(await page.locator('.clip-item').count(), 2)
  await click('Captions')
  await page.getByLabel('Manual captions').fill('Hello from the Moon')
  await click('Set selection text')
  await click('from')
  await click('Start selection at word')
  await click('Moon')
  const download = page.waitForEvent('download')
  await click('VTT')
  const file = await download
  const stream = await file.createReadStream()
  let transcript = ''
  for await (const c of stream) transcript += c
  assert(transcript.startsWith('WEBVTT') && transcript.includes('Moon') && !transcript.includes('Hello'))
  await click('Trim')
  await click('Export')
  await click('Start export')
  await click('Cancel')
  await page.getByText('Canceled', { exact: true }).first().waitFor()
  await click('Trim')
  for (const width of [360, 390, 768, 900, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(100)
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  }
  console.log('Passed handle drag, history, split, transcript selection, VTT, cancel and layout checks.')
} finally {
  await browser.close()
}
