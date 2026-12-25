import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdirSync, copyFileSync, existsSync, globSync } from 'node:fs'
const out = 'apps/studio/public/runtime/'
mkdirSync(out, { recursive: true })
const editorBgSrc = 'public/assets/aistudio/Gemini_Generated_Image__1__3e551729.jpeg'
const editorBgDst = 'apps/studio/public/assets/editor-bg-2k.jpg'
if (existsSync(editorBgSrc)) {
  mkdirSync('apps/studio/public/assets', { recursive: true })
  copyFileSync(editorBgSrc, editorBgDst)
}
const sampleVideo = 'apps/studio/public/lunar-orbit.mp4'
const fallbackVideo = 'apps/studio/public/examples/Orbit-720p.mp4'
if (!existsSync(sampleVideo) && existsSync(fallbackVideo)) {
  try {
    execFileSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-stream_loop',
        '3',
        '-i',
        fallbackVideo,
        '-t',
        '30',
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        sampleVideo,
      ],
      { stdio: 'ignore' },
    )
  } catch {
    copyFileSync(fallbackVideo, sampleVideo)
  }
}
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
const studioFonts = {
  BebasNeue: 'node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2',
  Oswald: 'node_modules/@fontsource/oswald/files/oswald-latin-700-normal.woff2',
  Syne: 'node_modules/@fontsource/syne/files/syne-latin-800-normal.woff2',
  SyneBold: 'node_modules/@fontsource/syne/files/syne-latin-700-normal.woff2',
  SpaceGrotesk: 'node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2',
  SpaceGroteskMedium: 'node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-500-normal.woff2',
  PlusJakarta: 'node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-800-normal.woff2',
  PlusJakartaMedium: 'node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-500-normal.woff2',
  DMSerif: 'node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2',
  InstrumentSerif: 'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2',
  InstrumentSerifItalic: 'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
  PlayfairItalic: 'node_modules/@fontsource-variable/playfair-display/files/playfair-display-latin-wght-italic.woff2',
  Newsreader: 'node_modules/@fontsource/newsreader/files/newsreader-latin-700-normal.woff2',
  NewsreaderItalic: 'node_modules/@fontsource/newsreader/files/newsreader-latin-700-italic.woff2',
  BricolageMedium: 'node_modules/@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-500-normal.woff2',
  BricolageExtraBold: 'node_modules/@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-800-normal.woff2',
  Anton: 'node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2',
  RubikMonoOne: 'node_modules/@fontsource/rubik-mono-one/files/rubik-mono-one-latin-400-normal.woff2',
  ChakraPetch: 'node_modules/@fontsource/chakra-petch/files/chakra-petch-latin-700-normal.woff2',
}
for (const [name, src] of Object.entries(studioFonts)) copyFileSync(src, out + name + '.woff2')
copyFileSync(
  'node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js',
  out + 'aac.js',
)
for (const ext of ['js', 'wasm'])
  copyFileSync('node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.' + ext, out + 'ffmpeg-core.' + ext)
for (const ext of ['wasm', 'mjs']) {
  const name = 'ort-wasm-simd-threaded.asyncify.' + ext
  const src = [
    'node_modules/onnxruntime-web/dist/' + name,
    ...globSync('node_modules/.pnpm/onnxruntime-web@*/node_modules/onnxruntime-web/dist/' + name),
    ...globSync('node_modules/.bun/onnxruntime-web@*/node_modules/onnxruntime-web/dist/' + name),
    ...globSync('node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist/' + name),
  ].find((p) => p && existsSync(p))
  if (!src) throw new Error('Missing onnxruntime-web asset: ' + name)
  copyFileSync(src, out + name)
}
const mpOut = out + 'mediapipe/'
mkdirSync(mpOut, { recursive: true })
for (const name of [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_module_internal.js',
  'vision_wasm_module_internal.wasm',
]) {
  const src = 'node_modules/@mediapipe/tasks-vision/wasm/' + name
  if (existsSync(src)) copyFileSync(src, mpOut + name)
}
for (const [name, path] of Object.entries({
  media: 'packages/media-core/worker.ts',
  whisper: 'packages/ai/whisper.ts',
  'audio-analysis': 'apps/studio/src/lib/audio/audio-analysis.worker.ts',
})) {
  if (!existsSync(path)) continue
  await build({
    entryPoints: [path],
    bundle: true,
    minify: true,
    target: 'chrome120',
    outfile: out + name + '.js',
    format: name === 'whisper' ? 'esm' : 'iife',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
}
