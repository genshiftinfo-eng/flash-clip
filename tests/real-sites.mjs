// Opt-in. Public pages and sample media only. No logged-in state, site caching or access overrides.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
mkdirSync('test-results', { recursive: true })
await build({
  entryPoints: ['apps/extension/detect.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'test-results/discover.mjs',
})
const { discover } = await import('../test-results/discover.mjs')
const pages = [
  'https://www.w3.org/2010/05/video/mediaevents.html',
  'https://www.w3schools.com/html/html5_video.asp',
  'https://www.w3schools.com/html/html5_audio.asp',
  'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video',
  'https://svs.gsfc.nasa.gov/4619/',
  'https://peach.blender.org/download/',
  'https://www.soundhelix.com/audio-examples',
  'https://mediaelementjs.com/',
  'https://www.samplelib.com/sample-mp4.html',
  'https://interactive-examples.mdn.mozilla.net/pages/tabbed/video.html',
  'https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_Trailer_400p.ogg',
]
const files = [
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  'https://interactive-examples.mdn.mozilla.net/media/cc0-audio/t-rex-roar.mp3',
  'https://www.w3schools.com/html/mov_bbb.mp4',
  'https://www.w3schools.com/html/horse.mp3',
  'https://www.w3schools.com/html/horse.ogg',
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm',
  'https://media.w3.org/2010/05/sintel/trailer.mp4',
  'https://media.w3.org/2010/05/bunny/trailer.mp4',
  'https://media.w3.org/2010/05/sintel/trailer.webm',
  'https://samplelib.com/lib/preview/mp4/sample-5s.mp4',
]
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const local = 'http://127.0.0.1:' + (process.env.PORT || 3000) + '/#downloads'
let hits = 0,
  saves = 0,
  clean = 0
async function scan() {
  const p = await b.newPage()
  globalThis.chrome = {
    tabs: { query: () => [{ url: p.url(), id: 1 }] },
    scripting: {
      executeScript: async ({ func }) =>
        Promise.all(
          p
            .frames()
            .filter((f) => URL.canParse(f.url()) && new URL(f.url()).origin === new URL(p.url()).origin)
            .map(async (f) => ({ result: await f.evaluate(func).catch(() => null) })),
        ),
    },
  }
  for (const url of pages) {
    try {
      const r = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 18000 })
      if (!r.ok()) {
        console.log('PAGE', url, r.status())
        continue
      }
      await p.waitForTimeout(700)
      const { media } = await discover()
      if (media.length) hits++
      console.log(
        'PAGE',
        url,
        media.length,
        ...media.slice(0, 2).map((m) => new URL(m.url).pathname.slice(-56)),
      )
    } catch (e) {
      console.log('PAGE', url, e.message.split('\n')[0])
    }
  }
  await p.close()
}
async function direct() {
  for (const url of files) {
    const p = await b.newPage({ acceptDownloads: true })
    try {
      p.setDefaultTimeout(25000)
      const sha = createHash('sha256')
      let response = p
        .waitForResponse(
          (r) =>
            r.url().startsWith('https://') && r.status() === 200 && r.request().resourceType() === 'fetch',
          { timeout: 20000 },
        )
        .then((r) => r.body())
        .catch(() => null)
      await p.goto(local)
      await p.getByLabel('Download links').fill(url)
      await p.getByText('Fetch media', { exact: true }).click()
      const save = p.getByText('Save file', { exact: true }),
        err = p.locator('[role=alert]').filter({ hasText: /failed/i })
      await save.or(err).first().waitFor({ timeout: 35000 })
      const retry = p.getByText('Retry with local helper', { exact: true })
      if (!(await save.count()) && (await retry.count())) {
        console.log('Retry via host opt-in', url)
        response = p
          .waitForResponse(
            (r) => r.url().endsWith('/_local/media') && r.request().method() === 'POST' && r.status() === 200,
            { timeout: 35000 },
          )
          .then((r) => r.body())
          .catch(() => null)
        await retry.click()
        await save.or(err).first().waitFor({ timeout: 40000 })
      }
      if (!(await save.count())) {
        console.log('DIRECT', url, await p.locator('.link-errors').innerText())
        continue
      }
      const down = p.waitForEvent('download')
      await save.click()
      const dl = await down
      const info = JSON.parse(
        execFileSync('ffprobe', [
          '-v',
          'error',
          '-show_entries',
          'stream=codec_name:format=size,duration',
          '-of',
          'json',
          await dl.path(),
        ]),
      )

      for await (const c of await dl.createReadStream()) sha.update(c)
      const original = await response
      if (original && sha.digest('hex') !== createHash('sha256').update(original).digest('hex'))
        throw Error('Bytes differ')
      console.log(
        'DIRECT',
        url,
        dl.suggestedFilename(),
        info.format.size,
        info.streams.map((x) => x.codec_name).join('+'),
        original ? 'SHA matched' : 'decoded',
      )
      saves++
      try {
        execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', await dl.path(), '-f', 'null', '-'])
      } catch {
        console.warn('DECODE WARNING', url)
        continue
      }
      clean++
    } catch (e) {
      console.log('DIRECT', url, e.message.split('\n')[0].slice(0, 155))
    } finally {
      await p.close()
    }
  }
}
try {
  await Promise.all([scan(), direct()])
  console.log({ hits, saves, clean })
  if (!hits || !saves) process.exitCode = 1
} finally {
  await b.close()
}
