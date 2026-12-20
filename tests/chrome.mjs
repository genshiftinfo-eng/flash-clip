import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, writeFileSync, statSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
const folder = resolve('test-results/unpacked')
cpSync('dist/chrome', folder, { recursive: true })
// Grant just the test fixture host to exercise action-popup behavior in headless Chromium.
const manifest = JSON.parse(readFileSync(folder + '/manifest.json'))
manifest.host_permissions = ['http://127.0.0.1/*']
writeFileSync(folder + '/manifest.json', JSON.stringify(manifest))
const id = createHash('sha256')
  .update(folder)
  .digest('hex')
  .slice(0, 32)
  .split('')
  .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
  .join('')
const base = 'chrome-extension://' + id
const media = readFileSync('test-results/fixture.mp4')
const server = createServer((req, res) => {
  if (req.url !== '/fixture.mp4') {
    res.setHeader('Content-Type', 'text/html')
    res.end(
      '<!doctype html><title>Flight sequence</title><video width="640" src="/fixture.mp4" controls></video>',
    )
  } else {
    res.setHeader('Content-Type', 'video/mp4')
    res.setHeader('Content-Length', media.length)
    res.end(media)
  }
})
await new Promise((cb) => server.listen(3545, '127.0.0.1', cb))
const ctx = await chromium.launchPersistentContext('', {
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  headless: true,
  ignoreDefaultArgs: ['--disable-extensions'],
  acceptDownloads: true,
  args: ['--no-sandbox', '--disable-extensions-except=' + folder, '--load-extension=' + folder],
})
ctx.setDefaultTimeout(15000)
const errors = []
ctx.on('page', (p) => {
  p.on('pageerror', (e) => {
    console.log(e)
    errors.push(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
})
try {
  const popup = await ctx.newPage()
  const fixture = await ctx.newPage()
  await fixture.goto('http://127.0.0.1:3545/')
  await fixture.waitForFunction(() => document.querySelector('video').duration > 0)
  await fixture.bringToFront()
  await popup.goto(base + '/popup.html')
  await popup.waitForTimeout(900)
  console.log(await popup.locator('body').innerText())
  await popup.screenshot({
    path: 'test-results/extension.png',
    clip: { x: 0, y: 0, width: 390, height: 440 },
  })
  await popup.getByText('Flight sequence').waitFor()
  await popup.getByRole('button', { name: 'Download', exact: true }).click()
  await popup.waitForTimeout(2000)
  console.log(await popup.locator('body').innerText())
  assert.match(await popup.locator('body').innerText(), /fixture.mp4/)
  await popup.getByRole('button', { name: /Media/ }).first().click()
  const opened = ctx.waitForEvent('page')
  await popup.getByRole('button', { name: 'Trim in Studio' }).click()
  const studio = await opened
  await studio.waitForTimeout(2800)
  console.log('Opened', studio.url(), (await studio.locator('body').innerText()).slice(-800))
  await studio.getByText('fixture.mp4', { exact: true }).first().waitFor()
  await studio.getByLabel('end time', { exact: true }).fill('1.4')
  await studio.getByLabel('end time', { exact: true }).press('Enter')
  await studio.getByRole('button', { name: 'Export', exact: true }).first().click()
  await studio.getByRole('button', { name: 'Start export' }).click()
  await studio.locator('.job').first().waitFor({ timeout: 60000 })
  console.log(await studio.locator('.job').first().innerText())
  assert.match(await studio.locator('.job').first().innerText(), /Ready/)
  assert.deepEqual(errors, [])
} finally {
  await ctx.close()
  server.close()
}
