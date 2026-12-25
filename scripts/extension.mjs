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
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Qlipix Studio</title><link rel="stylesheet" href="studio.css">' +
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
      '<svg width="128" height="128" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" rx="14" fill="#1D1F23"/><path fill="#F1F4F6" fill-rule="evenodd" clip-rule="evenodd" d="M22 14C14.268 14 8 20.268 8 28V38C8 45.732 14.268 52 22 52H33.5L26.5 43H22C19.239 43 17 40.761 17 38V28C17 25.239 19.239 23 22 23H35C37.761 23 40 25.239 40 28V38C40 39.4 39.42 40.66 38.48 41.56L44.8 48.2C47.42 45.64 49 42.02 49 38V28C49 25.2 48.18 22.6 46.78 20.42L43.2 20.42C41.43 20.42 40 18.99 40 17.22V14H22Z"/><path fill="#F1F4F6" d="M31.2 41.5H40.6L49.8 53.2C50.4 53.95 49.86 55 48.9 55H41.4C40.1 55 38.88 54.38 38.12 53.32L31.2 41.5Z"/><rect x="43" y="13" width="9" height="9" rx="2.4" fill="#F1F4F6"/><rect x="52" y="5" width="7" height="7" rx="2" fill="#F1F4F6"/></svg>',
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
