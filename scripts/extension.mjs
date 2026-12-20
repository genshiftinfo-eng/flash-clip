import { build } from 'esbuild'
import { downloadZip } from 'client-zip'
import {
  mkdirSync,
  writeFileSync,
  cpSync,
  copyFileSync,
  rmSync,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from 'node:fs'
import { join, relative, resolve } from 'node:path'
import sharp from 'sharp'
const dir = 'dist/chrome'
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
await build({
  entryPoints: ['apps/extension/background.ts'],
  minify: true,
  bundle: true,
  format: 'iife',
  target: 'chrome121',
  outfile: dir + '/background.js',
})
for (const name of ['popup', 'studio']) {
  await build({
    entryPoints: ['apps/extension/' + name + '.tsx'],
    jsx: 'automatic',
    minify: true,
    bundle: true,
    format: 'iife',
    target: 'chrome121',
    outfile: dir + '/' + name + '.js',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  writeFileSync(
    dir + '/' + name + '.html',
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Flash Clip Studio</title><link rel="stylesheet" href="studio.css">' +
      (name === 'popup' ? '<link rel="stylesheet" href="popup.css">' : '') +
      '</head><body><div id="root"></div><script src="' +
      name +
      '.js"></script></body></html>',
  )
}
for (const file of ['popup.css', 'manifest.json']) copyFileSync('apps/extension/' + file, dir + '/' + file)
copyFileSync('apps/studio/app/studio.css', dir + '/studio.css')
for (const file of ['sample.json', 'lunar-orbit.mp4', 'lunar.jpg', 'runtime']) {
  if (existsSync('apps/studio/public/' + file))
    cpSync('apps/studio/public/' + file, dir + '/' + file, { recursive: true })
}
for (const size of [16, 32, 48, 128]) {
  await sharp(
    Buffer.from(
      '<svg width="128" height="128" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><rect width="40" height="40" rx="10" fill="#101010"/><path transform="translate(6 5) scale(.86)" fill="white" d="M12 1H33L22 12H11L8 16H24L5 34L10 21H0L12 1Z"/></svg>',
    ),
  )
    .resize(size)
    .png()
    .toFile(dir + '/icon' + size + '.png')
}
if (existsSync('documentation/licenses'))
  cpSync('documentation/licenses', dir + '/licenses', { recursive: true })
copyFileSync('documentation/privacy.md', dir + '/PRIVACY.md')
copyFileSync('documentation/credits.md', dir + '/CREDITS.md')
const artifact = resolve('dist/flash-clip-chrome.zip')
rmSync(artifact, { force: true })
function* walk(root, current = root) {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const full = join(current, entry.name)
    if (entry.isDirectory()) yield* walk(root, full)
    else if (entry.isFile()) {
      const st = statSync(full)
      yield {
        name: relative(root, full).replaceAll('\\', '/'),
        lastModified: st.mtime,
        input: readFileSync(full),
      }
    }
  }
}
const zipBuffer = Buffer.from(await downloadZip(walk(dir)).arrayBuffer())
writeFileSync(artifact, zipBuffer)
if (existsSync('apps/studio/out')) copyFileSync(artifact, 'apps/studio/out/flash-clip-chrome.zip')
if (process.argv.includes('--dev')) copyFileSync(artifact, 'apps/studio/public/flash-clip-chrome.zip')
