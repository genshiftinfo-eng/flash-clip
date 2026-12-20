import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const p = await b.newPage()
  const orig = readFileSync('apps/studio/out/runtime/media.js', 'utf8')
  await p.route('**/runtime/media.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: 'self.VideoEncoder=undefined;\n' + orig }),
  )
  await p.route('**/fixture', (route) =>
    route.fulfill({ contentType: 'video/mp4', body: readFileSync('test-results/fixture.mp4') }),
  )
  await p.goto('http://localhost:' + (process.env.PORT || 3000) + '/lunar.jpg')
  const res = await p.evaluate(async () => {
    const f = await (await fetch('/fixture')).blob()
    const w = new Worker('/runtime/media.js')
    const config = {
      format: 'MP4',
      resolution: 0,
      quality: 'High',
      asset: { info: { width: 640, height: 360, duration: 10, audio: true } },
      edit: { range: { start: 1, end: 2 }, frame: { ratio: 'Source', zoom: 1 }, words: [], muted: false },
    }
    const steps = new Set()
    return await new Promise((resolve, reject) => {
      w.onerror = (ev) => reject(Error(ev.message))
      w.onmessage = ({ data }) => {
        if (data.status) steps.add(data.status)
        else if (data.error) reject(Error(data.error))
        else resolve({ steps: [...steps], bytes: data.result.size })
      }
      w.postMessage({ op: 'render', config, id: 'compatibility', file: f })
    })
  })
  console.log(res)
  assert(res.steps.includes('Loading FFmpeg compatibility engine') && res.bytes > 1000)
} finally {
  await b.close()
}
