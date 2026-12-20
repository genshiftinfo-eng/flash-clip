import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const base = 'http://127.0.0.1:' + (process.env.PORT || 3000)
const button = (name) => p.getByRole('button', { name, exact: true }).first()
const click = (name) => button(name).click()
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.setDefaultTimeout(10000)
try {
  await p.goto(base)
  await p.waitForFunction(() => document.querySelector('video')?.currentTime > 8)
  await click('Captions')
  await p.getByLabel('Manual captions').fill('Chase the light. See the world from above.')
  await click('Set selection text')
  await click('Style')
  await p.getByLabel('Style collection').selectOption('Signature')
  await click('Flash After hours')
  await p.waitForTimeout(400)
  await p.screenshot({ path: 'test-results/signature.png' })
  assert.equal(await p.locator('.look').count(), 12)
  const results = await p.locator('.artwork canvas').evaluateAll((cs) => cs.map((c) => c.toDataURL()))
  assert.equal(new Set(results).size, 12)
  await click('Favorite After hours')
  await p.getByLabel('Style collection').selectOption('Favorites')
  assert.equal(await p.locator('.look').count(), 1)
  const drag = await p.locator('.caption-drag').boundingBox()
  await p.mouse.move(drag.x + drag.width / 2, drag.y + drag.height / 2)
  await p.mouse.down()
  await p.mouse.move(drag.x + drag.width / 2, drag.y - 75, { steps: 10 })
  await p.mouse.up()
  assert(+(await p.getByLabel('Caption position').inputValue()) < 72)
  await p.getByLabel('Style collection').selectOption('All styles')
  assert.equal(await p.locator('.look').count(), 72)
  for (const name of ['Cutout', 'Rush', 'Underline', 'Spotlight']) {
    await click('Flash ' + name)
    await p.waitForTimeout(120)
    assert(
      await p.locator('.screen canvas').evaluate((c) =>
        c
          .getContext('2d')
          .getImageData(0, 0, c.width, c.height)
          .data.some((x) => x > 0),
      ),
    )
  }
  await click('Flash Cutout')
  await p.screenshot({ path: 'test-results/kinetic.png' })
  await click('Trim')
  await click('Add to clips')
  await click('Reset trim')
  await p.keyboard.press('Shift+ArrowRight')
  await click('Split')
  await click('Preview Clip 01')
  await p.waitForTimeout(400)
  assert(await p.evaluate(() => !document.querySelector('video').paused))
  await click('Pause (Space)')
  await click('Cut quiet pauses')
  await p.screenshot({ path: 'test-results/clip-panel.png' })
  assert((await p.locator('.cut-mark').count()) >= 2)
  await click('Captions')
  await click('Style')
  await p.getByLabel('Style collection').selectOption('Favorites')
  assert.equal(await p.locator('.look').count(), 1)
  await p.getByLabel('Style collection').selectOption('Signature')
  for (const width of [360, 390, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 900 })
    await p.waitForTimeout(150)
    assert(
      await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          document.querySelector('aside').scrollWidth <= document.querySelector('aside').clientWidth + 1,
      ),
      'Styles overflow at ' + width,
    )
  }
  console.log(
    '72 styles, 12 distinct signature canvases, favorites, on-screen positioning, clip preview and five layouts passed',
  )
  await click('Downloads')
  const links = p.getByLabel('Download links')
  let unexpected = 0
  await p.route('**/must-not-load*', (route) => {
    unexpected++
    return route.abort()
  })
  await p.route('**/scan-fixture', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<base href="/examples/"><img src="/must-not-load"><script>fetch("/must-not-load")</script><video data-src="Orbit-360p.mp4"></video><audio src="blob:ignored"></audio><a href="Soundtrack.m4a">Track</a><a href="https://github.com/foo/repo/blob/master/foo.mp4">Page</a><a href="https://example.org/wiki/File:Test.webm">Page</a>',
    }),
  )
  await links.fill(base + '/scan-fixture')
  await click('Scan page or feed')
  await p.getByText('Found 2').waitFor()
  await click('Select all')
  await click('Use 2 selected links')
  assert.match(await links.inputValue(), /examples\/Orbit-360p\.mp4\nhttp.*Soundtrack\.m4a/)
  await click('Fetch media')
  await p.locator('.job').nth(1).waitFor()
  assert.equal(unexpected, 0)
  await p.route('**/audio-feed', (route) =>
    route.fulfill({
      contentType: 'application/rss+xml',
      body: '<rss><channel><item><title>The moon</title><enclosure url="/examples/Soundtrack.m4a" type="audio/mp4"/></item></channel></rss>',
    }),
  )
  await links.fill(base + '/audio-feed')
  await click('Scan page or feed')
  await p.getByText('Found 1').waitFor()
  await p.getByText('The moon').waitFor()
  console.log('Inert page scan, relative URLs, page link rejection, RSS and batch fetch passed')
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-i',
    'apps/studio/public/examples/Soundtrack.m4a',
    '-c',
    'copy',
    '-hls_time',
    '2',
    '-hls_playlist_type',
    'vod',
    'test-results/audio.m3u8',
  ])
  await p.route(/\/audio\d*\.(ts|m3u8)$/, (route) =>
    route.fulfill({
      path: 'test-results/' + route.request().url().split('/').at(-1),
      contentType: route.request().url().endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
    }),
  )
  await links.fill(base + '/audio.m3u8')
  await click('Fetch media')
  await p.locator('.job').nth(2).waitFor()
  const down = p.waitForEvent('download')
  await click('Save file')
  const dl = await down
  assert.equal(dl.suggestedFilename(), 'audio.m4a')
  const info = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', await dl.path()]),
  )
  assert(info.streams.length === 1 && info.streams[0].codec_type === 'audio')
  console.log('Audio-only HLS to M4A verified')
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(errors.slice(-2), (await p.locator('body').innerText()).slice(-550))
  await p.screenshot({ path: 'test-results/creative-error.png' })
  throw e
} finally {
  await b.close()
}
