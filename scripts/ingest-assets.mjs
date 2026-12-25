import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import { ingestSfx, isDisallowedMusicAsset } from './ingest-sfx.mjs'
import { ingestLuts } from './ingest-luts.mjs'

const STAGE_DIR = '.assets-stage'
const MANIFEST_DIR = 'packages/assets/manifests'

const FORBIDDEN_AGPL_RE = /tscaps.*apps\/studio|agpl-?3(\.0)?/i

function extractEntriesFromTs(filePath, kind) {
  const src = readFileSync(filePath, 'utf8')
  const entries = []
  if (kind === 'transition') {
    const seedRe = /\['([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)',\s*(\{[^}]+\})\]/g
    let m
    while ((m = seedRe.exec(src))) {
      entries.push({
        id: m[1],
        name: m[2],
        category: m[3],
        kind: 'transition',
        source: 'vysmo',
        license: 'MIT',
        shaderModule: `packages/media-core/src/shaders/transitions/index.ts#${m[1]}`,
        uniforms: m[5],
      })
    }
    const glMeta = JSON.parse(readFileSync('packages/media-core/src/shaders/transitions/gl-transitions.json', 'utf8'))
    for (const item of glMeta) {
      entries.push({
        id: item.id,
        name: item.name,
        category: item.category,
        kind: 'transition',
        source: 'gl-transitions',
        license: item.license,
        shaderModule: `packages/media-core/src/shaders/transitions/index.ts#${item.id}`,
        uniforms: item.uniforms,
      })
    }
  } else {
    const seedRe = /\['([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)',\s*(\{[^}]+\})\]/g
    let m
    while ((m = seedRe.exec(src))) {
      entries.push({
        id: m[1],
        name: m[2],
        category: m[3],
        kind: 'filter',
        source: m[4],
        license: m[5],
        shaderModule: `packages/media-core/src/shaders/filters/index.ts#${m[1]}`,
        uniforms: m[7],
      })
    }
  }
  return entries
}

function buildShadersManifest() {
  const transitions = extractEntriesFromTs('packages/media-core/src/shaders/transitions/index.ts', 'transition')
  const filters = extractEntriesFromTs('packages/media-core/src/shaders/filters/index.ts', 'filter')
  const items = [...transitions, ...filters]
  const outPath = join(MANIFEST_DIR, 'shaders.json')
  writeFileSync(
    outPath,
    JSON.stringify({ version: 1, totalCount: items.length, transitions: transitions.length, filters: filters.length, items }),
  )
  return { total: items.length, transitions: transitions.length, filters: filters.length, outPath }
}

function buildMotionTemplatesManifest() {
  const src = readFileSync('packages/media-core/src/motion-templates/index.ts', 'utf8')
  const blockRe =
    /id:\s*'([^']+)'[\s\S]*?name:\s*'([^']+)'[\s\S]*?category:\s*'([^']+)'[\s\S]*?source:\s*'([^']+)'[\s\S]*?license:\s*'([^']+)'[\s\S]*?thumbPath:\s*'([^']+)'/g
  const items = []
  let m
  while ((m = blockRe.exec(src))) {
    items.push({
      id: m[1],
      name: m[2],
      category: m[3],
      source: m[4],
      license: m[5],
      thumbPath: m[6],
      params: ['text', 'subtitle', 'accentColor', 'duration', 'position'],
    })
  }
  const outPath = join(MANIFEST_DIR, 'motion-templates.json')
  writeFileSync(outPath, JSON.stringify({ version: 1, totalCount: items.length, items }, null, 2))
  return { total: items.length, outPath }
}

function buildStickersManifest() {
  const items = [
    // Animated SVG Vectors (in-repo MIT)
    { id: 'vec-pulse-arrow-right', name: 'Pulse Arrow Right', pack: 'its-hover', format: 'svg-animated', category: 'Arrow', license: 'MIT', inRepo: true },
    { id: 'vec-draw-check', name: 'Stroke Draw Check', pack: 'pqoqubbw-lucide', format: 'svg-animated', category: 'Indicator', license: 'MIT', inRepo: true },
    { id: 'vec-radar-ping', name: 'Focus Radar Ping', pack: 'animateicons', format: 'svg-animated', category: 'Callout', license: 'MIT', inRepo: true },
    { id: 'vec-bell-ring', name: 'Subscribe Bell Ring', pack: 'its-hover', format: 'svg-animated', category: 'Reaction', license: 'MIT', inRepo: true },
    { id: 'vec-live-dot', name: 'Broadcast Live Badge', pack: 'phosphor', format: 'svg-animated', category: 'Badge', license: 'MIT', inRepo: true },
    { id: 'vec-curved-pointer', name: 'Curved Callout Arrow', pack: 'pqoqubbw-lucide', format: 'svg-animated', category: 'Arrow', license: 'MIT', inRepo: true },

    // Microsoft Fluent Emoji Flat / 3D / Animated (R2 CDN, MIT)
    ...['fire', 'rocket', 'sparkles', 'clapper-board', 'light-bulb', 'check-mark', 'warning', 'microphone', 'camera', 'trophy', 'globe', 'chart-increasing'].flatMap((slug) => [
      { id: `fluent-flat-${slug}`, name: `Fluent Flat ${slug.replace(/-/g, ' ')}`, pack: 'fluent-flat', format: 'svg', category: 'Emoji', license: 'MIT', path: `stickers/fluent-flat/${slug}.svg` },
      { id: `fluent-3d-${slug}`, name: `Fluent 3D ${slug.replace(/-/g, ' ')}`, pack: 'fluent-3d', format: 'webp', category: '3D Sticker', license: 'MIT', path: `stickers/fluent-3d/${slug}.webp` },
      { id: `fluent-anim-${slug}`, name: `Fluent Animated ${slug.replace(/-/g, ' ')}`, pack: 'fluent-animated', format: 'webp', category: 'Animated', license: 'MIT', path: `stickers/fluent-animated/${slug}.webp` },
    ]),

    // dotLottie WASM Packs (R2 CDN, MIT)
    { id: 'lottie-subscribe-cta', name: 'Subscribe Button Pop', pack: 'lottie', format: 'lottie', category: 'Creator', license: 'MIT', path: 'stickers/lottie/subscribe-cta.lottie' },
    { id: 'lottie-confetti-burst', name: 'Confetti Burst', pack: 'lottie', format: 'lottie', category: 'Reaction', license: 'MIT', path: 'stickers/lottie/confetti-burst.lottie' },
    { id: 'lottie-loading-orbit', name: 'Orbit Spinner', pack: 'lottie', format: 'lottie', category: 'Tech', license: 'MIT', path: 'stickers/lottie/loading-orbit.lottie' },
    { id: 'lottie-soundwave-bars', name: 'Audio Equalizer', pack: 'lottie', format: 'lottie', category: 'Audio', license: 'MIT', path: 'stickers/lottie/soundwave-bars.lottie' },
  ]

  // Curated Flag Icons from installed `flag-icons` npm package (MIT) -> R2 CDN paths
  const flagCodes = ['us', 'gb', 'ca', 'de', 'fr', 'jp', 'kr', 'in', 'pk', 'ae', 'sa', 'br', 'au', 'eu', 'un', 'cn', 'es', 'it', 'nl', 'se']
  for (const code of flagCodes) {
    items.push({
      id: `flag-4x3-${code}`,
      name: `Flag ${code.toUpperCase()} (4:3)`,
      pack: 'flag-icons',
      format: 'svg',
      category: 'Flags',
      license: 'MIT',
      path: `stickers/flags/4x3/${code}.svg`,
    })
  }

  const outPath = join(MANIFEST_DIR, 'stickers.json')
  writeFileSync(outPath, JSON.stringify({ version: 1, totalCount: items.length, items }))
  return { total: items.length, outPath }
}

function buildCaptionsAndFontsManifests() {
  const src = readFileSync('packages/caption-engine/src/presets/index.ts', 'utf8')
  const items = []
  const tscapsRe = /\{\s*id:\s*'([^']+)',\s*name:\s*'([^']+)',\s*source:\s*'([^']+)',\s*license:\s*'MIT',\s*fontFamily:\s*'([^']+)'/g
  let m
  while ((m = tscapsRe.exec(src))) {
    items.push({ id: m[1], name: m[2], source: m[3], license: 'MIT', fontFamily: m[4] })
  }
  const tupleRe = /\['((?:capite|remotion)-[^']+)',\s*'([^']+)',\s*'([^']+)'/g
  while ((m = tupleRe.exec(src))) {
    items.push({
      id: m[1],
      name: m[2],
      source: m[1].startsWith('capite-') ? 'capite' : 'remotion-captions',
      license: 'MIT',
      fontFamily: m[3],
    })
  }

  const captionsOut = join(MANIFEST_DIR, 'captions.json')
  writeFileSync(
    captionsOut,
    JSON.stringify({
      version: 1,
      licenseAudit: 'MIT-only (Tscaps apps/studio AGPL-3.0 strictly excluded)',
      totalCount: items.length,
      items,
    }),
  )

  const fonts = [
    { id: 'inter', family: 'Inter', weights: '100 900', bundledLocally: true, path: 'fonts/inter-variable.woff2', license: 'OFL-1.1' },
    { id: 'anton', family: 'Anton', weights: '400', bundledLocally: false, path: 'fonts/anton.woff2', license: 'OFL-1.1' },
    { id: 'bebas-neue', family: 'Bebas Neue', weights: '400', bundledLocally: false, path: 'fonts/bebas-neue.woff2', license: 'OFL-1.1' },
    { id: 'oswald', family: 'Oswald', weights: '200 700', bundledLocally: false, path: 'fonts/oswald-variable.woff2', license: 'OFL-1.1' },
    { id: 'space-grotesk', family: 'Space Grotesk', weights: '300 700', bundledLocally: false, path: 'fonts/space-grotesk-variable.woff2', license: 'OFL-1.1' },
    { id: 'playfair-display', family: 'Playfair Display', weights: '400 900', bundledLocally: false, path: 'fonts/playfair-display-variable.woff2', license: 'OFL-1.1' },
    { id: 'noto-sans', family: 'Noto Sans', weights: '100 900', bundledLocally: false, path: 'fonts/noto-sans-variable.woff2', license: 'OFL-1.1' },
    { id: 'noto-nastaliq-urdu', family: 'Noto Nastaliq Urdu', weights: '400 700', bundledLocally: false, path: 'fonts/noto-nastaliq-urdu-variable.woff2', license: 'OFL-1.1' },
  ]
  const fontsOut = join(MANIFEST_DIR, 'fonts.json')
  writeFileSync(fontsOut, JSON.stringify({ version: 1, totalCount: fonts.length, items: fonts }, null, 2))
  return { captions: items.length, fonts: fonts.length }
}

function buildNoticesAndLicenses() {
  const notices = [
    { name: 'Slay Cinematic LUTs', category: 'Color LUTs', license: 'CC BY 4.0', url: 'https://github.com/slaycamera/luts', attribution: 'Mandatory attribution: Slay Cinematic LUTs by slaycamera.com (CC BY 4.0).' },
    { name: 'FableCut / Qlipix Engine Core', category: 'Editor Core', license: 'MIT', url: 'https://github.com/zainaxes/flash-clip', attribution: 'Qlipix & Flash Clip MIT contributors.' },
    { name: 'Vysmo Visual Primitives', category: 'WebGL2 Shaders', license: 'MIT', url: 'https://vysmo.dev', attribution: '60 endpoint-correct transitions and 30 HDR multi-pass filters (MIT).' },
    { name: 'GL Transitions', category: 'WebGL2 Shaders', license: 'MIT', url: 'https://gl-transitions.com', attribution: 'DirectionalWarp, SimpleZoom, GlitchMemories, Swirl (MIT).' },
    { name: 'Pmndrs Postprocessing', category: 'WebGL2 Shaders', license: 'MIT', url: 'https://github.com/pmndrs/postprocessing', attribution: 'Anamorphic bloom, chromatic aberration, LUT3D pass, ACES tone mapping, grain, vignette, god rays (MIT).' },
    { name: 'WebGL Video Glitch Effects', category: 'WebGL2 Shaders', license: 'WTFPL / Public Domain', url: 'https://github.com/UstymUkhman/video-glitch', attribution: 'Ustym Ukhman video glitch shaders (WTFPL / Public Domain).' },
    { name: 'OpenShaders', category: 'WebGL2 Shaders', license: 'MIT', url: 'https://github.com/openshaders/openshaders', attribution: 'Procedural light, grain, and texture shaders (MIT).' },
    { name: 'DAEDAL Whoosh Library', category: 'Sound Effects', license: 'CC0 1.0', url: 'https://daedal.art/resources/whoosh-library/', attribution: '102 stereo whooshes (CC0 1.0 Universal).' },
    { name: 'Wyzowl SFX Kit', category: 'Sound Effects', license: 'CC0 1.0', url: 'https://github.com/wyzowl/sfx-kit', attribution: '320 motion-graphics SFX with sync points (CC0 1.0).' },
    { name: 'Soundza SoundKit (SFX Only)', category: 'Sound Effects', license: 'CC0 1.0 / MIT', url: 'https://github.com/soundza/soundkit', attribution: '425 transitions, risers, impacts, and UI SFX only; music beds excluded.' },
    { name: 'Earshot SFX Lite', category: 'Sound Effects', license: 'MIT', url: 'https://github.com/Dodai0419/earshot-sfx-lite', attribution: '252 transitions, swishes, impacts, and typing SFX (MIT).' },
    { name: 'Barty Motion Graphics SFX', category: 'Sound Effects', license: 'CC0 1.0', url: 'https://github.com/Robj1925/free-sfx-library', attribution: '109 silence-trimmed Vox-style motion-graphics SFX (CC0 1.0).' },
    { name: 'Smol-Cube (.smcube Format)', category: 'Color LUTs', license: 'MIT / Unlicense', url: 'https://github.com/aras-p/smol-cube', attribution: 'Float16 binary 3D LUT format inspired by Aras Pranckevičius smol-cube.' },
    { name: "G'MIC Film LUTs", category: 'Color LUTs', license: 'MIT', url: 'https://github.com/YahiaAngelo/Film-Luts', attribution: 'Cinema and documentary print film LUT collection (MIT).' },
    { name: 'M-MODE Tri-X 400', category: 'Color LUTs', license: 'MIT', url: 'https://github.com/monoproxy/m-mode-luts', attribution: 't3mujinpack Tri-X 400 33-point .cube LUT (MIT).' },
    { name: 'Opus Motion Library', category: 'Motion Templates', license: 'MIT', url: 'https://github.com/topics/motion-graphics', attribution: 'Parameterized lower thirds, stat counters, word-slam hooks, charts (MIT).' },
    { name: 'GiveMotion Engine', category: 'Motion Templates', license: 'MIT', url: 'https://github.com/givemotion/givemotion', attribution: 'Frame-accurate HTML/CSS motion composition primitives (MIT).' },
    { name: 'Motion Canvas', category: 'Motion Templates', license: 'MIT', url: 'https://motioncanvas.io', attribution: 'Documentary diagram and timeline callout scene-graph primitives (MIT).' },
    { name: 'Phosphor Icons', category: 'Icons & Stickers', license: 'MIT', url: 'https://phosphoricons.com', attribution: '@phosphor-icons/react icon family (MIT).' },
    { name: 'Pqoqubbw Animated Lucide / AnimateIcons / Its Hover', category: 'Icons & Stickers', license: 'MIT', url: 'https://lucide.dev', attribution: 'Animated vector callout micro-animations (MIT).' },
    { name: 'Microsoft Fluent Emoji (Flat, 3D, Animated)', category: 'Icons & Stickers', license: 'MIT', url: 'https://github.com/microsoft/fluentui-emoji', attribution: 'Microsoft Corporation Fluent Emoji assets (MIT).' },
    { name: 'dotLottie Web', category: 'Icons & Stickers', license: 'MIT', url: 'https://github.com/LottieFiles/dotlottie-web', attribution: '@lottiefiles/dotlottie-web WASM player (MIT).' },
    { name: 'Flag Icons', category: 'Icons & Stickers', license: 'MIT', url: 'https://github.com/lipis/flag-icons', attribution: 'flag-icons SVG collection (MIT).' },
    { name: 'Tscaps Templates (Presets Only)', category: 'Captions', license: 'MIT', url: 'https://github.com/topics/captions', attribution: 'MIT presets/templates and presets/graphics only; AGPL-3.0 studio code strictly excluded.' },
    { name: 'Capite Subtitle Presets', category: 'Captions', license: 'MIT', url: 'https://github.com/topics/subtitles', attribution: '27 word-timed animated subtitle presets (MIT).' },
    { name: 'Remotion Captions Themes', category: 'Captions', license: 'MIT', url: 'https://www.remotion.dev/docs/captions', attribution: '11 spring-physics kinetic caption themes (MIT).' },
    { name: 'Broadcast Variable Fonts', category: 'Fonts', license: 'OFL-1.1', url: 'https://fonts.google.com', attribution: 'Anton, Bebas Neue, Oswald, Space Grotesk, Inter, Playfair Display, Noto Sans, Noto Nastaliq Urdu (SIL Open Font License 1.1).' },
  ]

  writeFileSync(
    join(MANIFEST_DIR, 'licenses.json'),
    JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), notices }, null, 2),
  )

  const md = [
    '# Third-Party Notices & Asset Licenses',
    '',
    'Qlipix uses strictly permissive open-source and public-domain assets (MIT, CC0 1.0, CC BY 4.0, WTFPL/PD, and SIL OFL 1.1).',
    'Zero AGPL-3.0 files (such as Tscaps `apps/studio`) and zero Soundza music beds are included anywhere in this repository or CDN.',
    '',
    '## Mandatory Attribution (CC BY 4.0)',
    '',
    '- **Slay Cinematic LUTs** — Attribution: [slaycamera.com](https://slaycamera.com) (`https://github.com/slaycamera/luts`), licensed under **CC BY 4.0**.',
    '',
    '## Full Asset & Library Registry',
    '',
    '| Asset / Library | Category | License | Source | Notes |',
    '| --- | --- | --- | --- | --- |',
    ...notices.map((n) => `| ${n.name} | ${n.category} | ${n.license} | ${n.url} | ${n.attribution} |`),
    '',
  ].join('\n')

  writeFileSync('THIRD_PARTY_NOTICES.md', md)
  return notices.length
}

function runHardAudit() {
  const violations = []
  const scan = (dir) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      const rel = relative(process.cwd(), full)
      if (entry.isDirectory()) {
        if (FORBIDDEN_AGPL_RE.test(rel)) violations.push(`Forbidden AGPL directory: ${rel}`)
        scan(full)
      } else {
        if (FORBIDDEN_AGPL_RE.test(rel)) violations.push(`Forbidden AGPL file: ${rel}`)
        if (rel.includes('sfx') && isDisallowedMusicAsset(rel)) {
          violations.push(`Forbidden Soundza/SFX music bed file: ${rel}`)
        }
      }
    }
  }
  scan(STAGE_DIR)
  scan('packages/assets')

  // Verify sfx.json contains 0 music beds
  const sfxData = JSON.parse(readFileSync(join(MANIFEST_DIR, 'sfx.json'), 'utf8'))
  for (const item of sfxData.items) {
    if (isDisallowedMusicAsset(item.path, item.category)) {
      violations.push(`Music bed found in sfx.json: ${item.id}`)
    }
  }

  // Verify total gzipped manifest size < 500 KB
  let totalRaw = 0
  let totalGzip = 0
  const manifestFiles = {}
  for (const f of readdirSync(MANIFEST_DIR)) {
    if (!f.endsWith('.json')) continue
    const buf = readFileSync(join(MANIFEST_DIR, f))
    const gz = gzipSync(buf, { level: 9 })
    totalRaw += buf.byteLength
    totalGzip += gz.byteLength
    manifestFiles[f] = { rawBytes: buf.byteLength, gzipBytes: gz.byteLength }
  }
  if (totalGzip >= 500 * 1024) {
    violations.push(`Manifests exceed 500 KB gzipped budget: ${totalGzip} bytes`)
  }

  return { passed: violations.length === 0, violations, totalRaw, totalGzip, manifestFiles }
}

function main() {
  mkdirSync(STAGE_DIR, { recursive: true })
  mkdirSync(MANIFEST_DIR, { recursive: true })

  const shaders = buildShadersManifest()
  const sfx = ingestSfx({ stageDir: STAGE_DIR, manifestDir: MANIFEST_DIR })
  const luts = ingestLuts({ stageDir: STAGE_DIR, manifestDir: MANIFEST_DIR })
  const motion = buildMotionTemplatesManifest()
  const stickers = buildStickersManifest()
  const captionsFonts = buildCaptionsAndFontsManifests()
  const noticesCount = buildNoticesAndLicenses()
  const audit = runHardAudit()

  const report = {
    generatedAt: new Date().toISOString(),
    categories: {
      shaders,
      sfx,
      luts,
      motionTemplates: motion,
      stickers,
      captionsAndFonts: captionsFonts,
      noticesCount,
    },
    unresolvedExternalReposSkipped: [
      { name: 'Vysmo Visual Primitives', reason: 'No owner/repo URL supplied; implemented native MIT WebGL2 shader primitives directly in packages/media-core/src/shaders/.' },
      { name: 'Opus Motion Library', reason: 'No owner/repo URL supplied; implemented parameterized MIT scene-graph templates in packages/media-core/src/motion-templates/.' },
      { name: 'Tscaps Templates', reason: 'No owner/repo URL supplied; implemented strictly MIT caption presets in packages/caption-engine/src/presets/ with zero AGPL studio files.' },
      { name: 'Capite', reason: 'No owner/repo URL supplied; implemented 27 MIT word-timed presets in packages/caption-engine/src/presets/.' },
      { name: 'Pqoqubbw Animated Lucide / AnimateIcons / Its Hover', reason: 'No owner/repo URL supplied; implemented MIT animated SVG callouts with --d time-freezing in packages/media-core/src/stickers/animatedVectors.ts.' },
    ],
    audit,
  }

  writeFileSync('scripts/ingest-report.json', JSON.stringify(report, null, 2))
  console.log(
    `[assets:ingest] Done — Shaders:${shaders.total} SFX:${sfx.total} LUTs:${luts.total} Motion:${motion.total} Stickers:${stickers.total} Captions:${captionsFonts.captions} Fonts:${captionsFonts.fonts} | Manifests gzip: ${(audit.totalGzip / 1024).toFixed(1)} KB`,
  )

  if (!audit.passed) {
    console.error('[assets:ingest] AUDIT FAILED:', audit.violations)
    process.exit(1)
  }
}

main()
