import { build } from 'esbuild'
import { mkdirSync, copyFileSync, existsSync, globSync } from 'node:fs'
const out = 'apps/studio/public/runtime/'
mkdirSync(out, { recursive: true })
for (const script of ['Bengali', 'Devanagari']) {
  const name = script.toLowerCase()
  const family = 'noto-sans-' + name
  copyFileSync(
    'node_modules/@fontsource-variable/' + family + '/files/' + family + '-' + name + '-wght-normal.woff2',
    out + script + '.woff2',
  )
}
const fonts = {
  Inter: 'inter',
  Mono: 'jetbrains-mono',
  Nastaliq: 'noto-nastaliq-urdu',
  Playfair: 'playfair-display',
}
for (const [name, file] of Object.entries(fonts))
  copyFileSync(
    'node_modules/@fontsource-variable/' +
      file +
      '/files/' +
      file +
      '-' +
      (name === 'Nastaliq' ? 'arabic' : 'latin') +
      '-wght-normal.woff2',
    out + name + '.woff2',
  )
copyFileSync(
  'node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2',
  out + 'Condensed.woff2',
)
copyFileSync(
  'node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js',
  out + 'aac.js',
)
for (const ext of ['js', 'wasm'])
  copyFileSync('node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.' + ext, out + 'ffmpeg-core.' + ext)
for (const ext of ['wasm', 'mjs']) {
  const name = 'ort-wasm-simd-threaded.asyncify.' + ext
  copyFileSync(
    globSync('node_modules/.pnpm/onnxruntime-web@*/node_modules/onnxruntime-web/dist/' + name)[0],
    out + name,
  )
}
for (const [name, path] of Object.entries({
  media: 'packages/media-core/worker.ts',
  whisper: 'packages/ai/whisper.ts',
})) {
  if (!existsSync(path)) continue
  await build({
    entryPoints: [path],
    bundle: true,
    minify: true,
    target: 'chrome120',
    outfile: out + name + '.js',
    format: name === 'media' ? 'iife' : 'esm',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
}
