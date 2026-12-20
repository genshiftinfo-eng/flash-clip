import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  await page.goto('http://localhost:' + (process.env.PORT || 3000) + '/#captions')
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 8)
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const input = async (label, value) => {
    const field = page.getByLabel(label, { exact: true })
    await field.fill(value)
    await field.press('Enter')
  }
  await click('Flash After hours')
  await page.screenshot({ path: 'test-results/contest-studio.png' })
  await click('Trim')
  await input('start time', '5')
  await input('end time', '13')
  await click('Frame')
  await click('9:16')
  await input('Opening title', 'LUNAR ORBIT')
  await click('Export')
  await page.getByLabel('Resolution', { exact: true }).selectOption('1920')
  await click('Start export')
  await page.locator('.job').first().waitFor({ timeout: 120000 })
  const status = await page.locator('.job').first().innerText()
  console.log(status)
  assert.match(status, /Ready/)
  const pending = page.waitForEvent('download')
  await click('Download')
  const path = 'dist/Lunar-Orbit.mp4'
  await (await pending).saveAs(path)
  const check = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path]),
  )
  const { width, height } = check.streams[0]
  console.log(width, height, check.format.duration)
  assert(width === 1080 && height === 1920)
  assert(Math.abs(width / height - 9 / 16) < 0.002)
  assert(Math.abs(+check.format.duration - 8) < 0.1)
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-xerror',
    '-y',
    '-i',
    path,
    '-vf',
    'fps=1/2,scale=210:-2,tile=4x1',
    '-frames:v',
    '1',
    'test-results/portrait.jpg',
  ])
} finally {
  await browser.close()
}
