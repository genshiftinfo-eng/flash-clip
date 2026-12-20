import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
mkdirSync('test-results', { recursive: true })
if (!existsSync('test-results/fixture.mp4'))
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    'apps/studio/public/lunar-orbit.mp4',
    '-t',
    '10',
    '-vf',
    'scale=640:360',
    '-c:v',
    'libx264',
    '-g',
    '30',
    '-preset',
    'veryfast',
    '-c:a',
    'aac',
    'test-results/fixture.mp4',
  ])
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
p.setDefaultTimeout(12000)
const errors = []
p.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') console.log(m.text().slice(0, 300))
})
p.on('pageerror', (e) => {
  errors.push(e.message)
  console.log(e.message)
})
const role = (r, name) => p.getByRole(r, { name, exact: true })
const btn = (name) => role('button', name)
const click = (name) => btn(name).first().click()
const done = async () => {
  await p.locator('dialog').waitFor({ state: 'hidden', timeout: 90000 })
  console.log((await p.locator('[role=status]').allTextContents()).join(','))
}
const current = () => p.locator('video').evaluate((v) => v.currentTime)
async function input(label, value) {
  const el = p.getByLabel(label, { exact: true })
  await el.fill(value)
  await el.press('Enter')
}
async function save(format, seconds, expectedWidth = 640, scope = 'Selection') {
  await click('Export')
  await p.getByLabel('Format', { exact: true }).selectOption(format)
  await p.getByLabel('Range', { exact: true }).selectOption(scope)
  await click('Start export')
  await done()
  console.log('jobs', (await p.locator('.job').allTextContents()).slice(0, 3))
  const job = p.locator('.job').first()
  await job.getByRole('button', { name: 'Download' }).waitFor()
  const ev = p.waitForEvent('download')
  await job.getByRole('button', { name: 'Download' }).click()
  const dl = await ev
  const filename = resolve('test-results/' + format + '-' + scope + '-' + dl.suggestedFilename())
  await dl.saveAs(filename)
  const probed = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', filename]),
  )
  console.log(
    format,
    probed.streams.map((s) => [s.codec_name, s.width, s.height]),
    probed.format.duration,
  )
  assert(Math.abs(+probed.format.duration - seconds) < (format === 'Copy' ? 2.2 : 0.2))
  assert(probed.streams.some((s) => s.codec_type === 'audio'))
  if (['WAV', 'M4A'].includes(format)) assert.equal(probed.streams.length, 1)
  else assert.equal(probed.streams[0].width, expectedWidth)
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', filename, '-f', 'null', '-'])
  return filename
}
try {
  await p.goto('http://localhost:' + (process.env.PORT || 3000) + '/')
  await p.waitForFunction(() => document.querySelector('video')?.currentTime > 8)
  await p.waitForTimeout(400)
  await p.screenshot({ path: 'test-results/studio.png' })
  await click('Play (Space)')
  await p.waitForTimeout(520)
  await click('Pause (Space)')
  assert((await current()) > 8.3)
  await click('Import')
  const ev = p.waitForEvent('filechooser')
  await click('Choose video files')
  await (await ev).setFiles('test-results/fixture.mp4')
  await done()
  await p.getByText('fixture.mp4', { exact: true }).first().waitFor()
  await input('start time', '1.250')
  await input('end time', '4.750')
  await click('Add to clips')
  await click('Next frame (→)')
  await p.waitForTimeout(450)
  await p.reload()
  await btn('Add to clips').waitFor()
  await p.waitForTimeout(500)
  console.log('selection', await p.getByLabel('start time', { exact: true }).inputValue())
  assert.equal(await p.getByLabel('start time', { exact: true }).inputValue(), '00:00:01.250')
  await save('Copy', 3.5)
  await save('WAV', 3.5)
  await save('M4A', 3.5)
  await click('Captions')
  await p.getByLabel('Manual captions').fill('سلام دنیا Hello world')
  await click('Set selection text')
  await click('Style')
  await click('Flash Studio · Pop')
  await click('Frame')
  await click('9:16')
  await p.getByLabel('Opening title', { exact: true }).fill('ORBIT')
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'test-results/frame.png' })
  const file = await save('MP4', 3.5, 202)
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-ss',
    '0.2',
    '-i',
    file,
    '-frames:v',
    '1',
    '-y',
    'test-results/burn.png',
  ])
  await save('WebM', 3.5, 202)
  await click('Trim')
  await input('start time', '2')
  await input('end time', '3')
  await click('Add to clips')
  await save('MP4', 1, 202, 'All clips')
  assert.equal(await p.locator('.job').count(), 7)
  await click('Trim')
  await click('Move clip up')
  assert.match(await p.locator('.saved').first().innerText(), /Clip 02/)
  await save('MP4', 4.5, 202, 'Joined clips')
  await save('WebM', 4.5, 202, 'Joined clips')
  assert.deepEqual(errors, [])
} catch (e) {
  console.log((await p.locator('body').innerText()).slice(-1600))
  await p.screenshot({ path: 'test-results/failed.png' })
  throw e
} finally {
  await b.close()
}
