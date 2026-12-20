import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] })
try {
  const p = await b.newPage()
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 500))
  })
  p.on('pageerror', (e) => console.log('page error', e.message))
  await p.goto('http://localhost:' + (process.env.PORT || 3000) + '/')
  await p.locator('video').waitFor({ timeout: 15000 })
  await p.waitForTimeout(1250)
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(350)
    await p.screenshot({ path: '../scratch/look' + width + '.png', fullPage: true })
  }
} finally {
  await b.close()
}
