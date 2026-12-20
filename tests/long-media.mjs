import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('test-results', { recursive: true })
const run = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', ...args])
const vfr = 'test-results/variable.mp4',
  long = 'test-results/hour.mp4'
run(
  'testsrc2=size=320x180:rate=30:duration=4',
  '-vf',
  "select='if(lt(t,2),not(mod(n,3)),1)'",
  '-fps_mode',
  'vfr',
  '-c:v',
  'libx264',
  vfr,
)
run('testsrc2=size=128x72:rate=1:duration=3600', '-c:v', 'libx264', '-preset', 'veryfast', '-g', '10', long)
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const p = await browser.newPage()
const base = 'http://localhost:' + (process.env.PORT || 3000)
try {
  await p.goto(base)
  await p.locator('video').first().waitFor()
  for (const f of [vfr, long]) {
    const t = Date.now()
    await p.locator('input[type=file]').first().setInputFiles(f)
    await p
      .locator('.source')
      .filter({ hasText: f.split('/')[1] })
      .first()
      .waitFor({ timeout: 90000 })
    console.log('Opened', f, 'in', Date.now() - t, 'ms')
    const clock = await p.getByLabel('end time', { exact: true }).inputValue()
    if (f === long) assert.equal(clock, '01:00:00.000')
    else {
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
          vfr,
        ]),
      ).frames
      assert(Math.abs(stamps[1].pts_time - 0.1) < 0.0001)
      for (let i = 1; i <= 23; i++) {
        await p.getByRole('button', { name: 'Next frame (→)' }).click()
        await p.waitForFunction(
          (x) => Math.abs(document.querySelector('video').currentTime - x) < 0.0001,
          Number(stamps[i].pts_time),
          { timeout: 4000 },
        )
      }
      console.log('Stepped through 10 fps to 30 fps transition')
    }
  }
} finally {
  await browser.close()
}
