import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const p = await b.newPage()
p.on('console', (m) => console.log(m.text().slice(0, 280)))
p.on('worker', (w) => console.log('worker', w.url()))
p.on('requestfailed', (r) => console.log('failed', r.url().split('?')[0], r.failure()))
p.on('response', (r) => {
  if (r.url().includes('huggingface') || r.status() > 399) console.log(r.status(), r.url().split('?')[0])
})
try {
  await p.goto('http://localhost:' + (process.env.PORT || 3000) + '/')
  await p.waitForSelector('video')
  await p.locator('input[type=file]').first().setInputFiles('test-results/fixture.mp4')
  await p.getByText('fixture.mp4', { exact: true }).first().waitFor()
  await p.getByRole('button', { name: 'Captions', exact: true }).click()
  await p.getByLabel('Spoken language').selectOption('en')
  await p.getByRole('button', { name: 'Transcribe locally' }).click()
  await p.locator('dialog').waitFor({ state: 'hidden', timeout: 200000 })
  const body = await p.locator('body').innerText()
  console.log(body.slice(-1200))
  assert(/country/i.test(body))
} finally {
  await b.close()
}
