import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const p = await b.newPage()
  p.on('console', (msg) => console.log(msg.text().slice(0, 200)))
  await p.goto('http://localhost:3412/lunar.jpg')
  const info = await p.evaluate(async () => {
    const file = await (await fetch('/lunar-orbit.mp4')).blob()
    const w = new Worker('/runtime/media.js')
    return new Promise((resolve, reject) => {
      w.onmessage = ({ data }) => {
        if (data.status) return
        if (data.error) reject(data.error)
        else resolve({ ...data.result, bytes: file.size })
      }
      w.onerror = (ev) => reject(ev.message)
      w.postMessage({ op: 'inspect', file })
    })
  })
  console.log(info.thumbs.length, info.peaks.length, info.duration, info.bytes)
  await writeFile('apps/studio/public/sample.json', JSON.stringify(info))
} finally {
  await b.close()
}
