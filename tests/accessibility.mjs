import { chromium } from 'playwright'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const base = 'http://localhost:' + (process.env.PORT || 3000)
try {
  await p.goto(base)
  await p.locator('video').first().waitFor()
  await p.route('**/accessibility-fixture.js', (route) =>
    route.fulfill({ path: 'node_modules/axe-core/axe.min.js', contentType: 'application/javascript' }),
  )
  await p.addScriptTag({ url: base + '/accessibility-fixture.js' })
  const seen = new Set()
  for (const s of ['Trim', 'Frame', 'Captions', 'Style', 'AI Clips', 'Downloads', 'Import', 'Export']) {
    if (s !== 'Trim') await p.getByRole('button', { name: s, exact: true }).first().click()
    const findings = await p.evaluate(async () =>
      (
        await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'], resultTypes: ['violations'] })
      ).violations.map((v) => [v.id, v.nodes[0].target[0], v.nodes[0].failureSummary.slice(0, 200)]),
    )
    for (const [id, target, msg] of findings) {
      if (!seen.has(id + target)) {
        console.log(s, id, target, msg)
        seen.add(id + target)
      }
    }
    if (['Import', 'Export'].includes(s)) await p.keyboard.press('Escape')
  }
  console.log('Automated accessibility findings', seen.size)
  if (seen.size) process.exitCode = 1
} finally {
  await b.close()
}
