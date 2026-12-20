import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const run = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args])
run(
  '-f',
  'lavfi',
  '-i',
  'color=c=blue:size=320x180:rate=24:duration=4',
  '-c:v',
  'libx264',
  'test-results/layer.mp4',
)
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
p.setDefaultTimeout(25000)
p.on('pageerror', (e) => console.error(e.message))
const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
const field = (name) => p.getByLabel(name, { exact: true })
try {
  await p.goto('http://localhost:' + (process.env.PORT || 3000) + '/')
  await p.waitForFunction(() => document.querySelector('video')?.currentTime > 8)
  await p
    .locator('input[type=file]')
    .first()
    .setInputFiles(['test-results/layer.mp4', 'test-results/fixture.mp4'])
  await p.getByText('fixture.mp4', { exact: true }).first().waitFor()
  await click('Next frame (→)')
  await p.waitForFunction(() => document.querySelector('video').currentTime > 0.01)
  const stamps = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v',
      '-show_entries',
      'frame=pts_time',
      '-of',
      'json',
      'test-results/fixture.mp4',
    ]),
  ).frames
  assert(
    Math.abs(
      (await p
        .locator('video')
        .first()
        .evaluate((v) => v.currentTime)) - Number(stamps[1].pts_time),
    ) < 0.001,
  )
  await click('Previous frame (←)')
  await p.waitForFunction(() => document.querySelector('video').currentTime < 0.001)
  console.log('Source frame timestamps match FFprobe')
  await field('end time').fill('1.4')
  await field('end time').press('Enter')
  await click('Frame')
  await field('Overlay source').selectOption({ label: 'layer.mp4' })
  await p.waitForFunction(() => document.querySelectorAll('video')[1]?.readyState >= 2)
  await p.waitForTimeout(250)
  await p.screenshot({ path: 'test-results/layer.png' })
  await click('Export')
  await click('Start export')
  await p.waitForFunction(async () => {
    const req = indexedDB.open('flash-clip')
    return new Promise((r) => {
      req.onsuccess = () => {
        const q = req.result.transaction('jobs').objectStore('jobs').getAll()
        q.onsuccess = () => {
          r(q.result.some((j) => j.status === 'Started'))
          req.result.close()
        }
      }
    })
  })
  await p.reload()
  await click('Exports')
  await p.getByText('Interrupted', { exact: true }).waitFor()
  await click('Trim')
  await click('Reset trim')
  await click('Frame')
  await field('Overlay source').selectOption('')
  await click('Exports')
  await click('Retry export')
  await p.locator('.job button').filter({ hasText: 'Download' }).first().waitFor()
  const pending = p.waitForEvent('download')
  await click('Download')
  const file = 'test-results/composite.mp4'
  await (await pending).saveAs(file)
  const d = Number(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]),
  )
  assert(Math.abs(1.4 - d) < 0.1)
  const pixel = run(
    '-ss',
    '0.5',
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    'crop=16:16:520:70,scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    'pipe:1',
  )
  console.log('Rendered overlay RGB', ...pixel)
  assert(pixel[2] > 190 && pixel[0] < 30 && pixel[1] < 30)
  await click('Delete export')
  await p.getByText('No exports yet').waitFor()
  console.log('Passed interrupted export recovery, immutable edits, overlay and deletion')
} catch (e) {
  console.error((await p.locator('body').innerText()).slice(-700))
  throw e
} finally {
  await browser.close()
}
