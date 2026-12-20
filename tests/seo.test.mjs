import test from 'node:test'
import assert from 'node:assert/strict'
import {
  TOOLS_REGISTRY,
  getToolBySlug,
  resolveToolSlugFromLocation,
  buildToolJsonLd,
  buildHubJsonLd,
} from '../apps/studio/src/seo/toolsRegistry.ts'

const EMOJI_RE = /\p{Extended_Pictographic}/u

test('toolsRegistry defines all 8 required core and pro tools without emojis', () => {
  const expectedSlugs = [
    'free-4k-60fps-video-exporter-no-watermark',
    'kinetic-animated-captions-maker',
    'curve-speed-ramp-motion-blur-editor',
    'auto-beat-sync-audio-ducking-editor',
    'analog-film-halation-3d-lut-color-grading',
    'video-trimmer',
    'cut-quiet-pauses',
    'ai-clips',
  ]
  assert.equal(TOOLS_REGISTRY.length, expectedSlugs.length)
  for (const slug of expectedSlugs) {
    const tool = getToolBySlug(slug)
    assert.ok(tool, `Missing tool slug: ${slug}`)
    assert.ok(tool.title.length >= 30 && tool.title.length <= 70, `Title length out of bounds for ${slug}`)
    assert.ok(
      tool.description.length >= 110 && tool.description.length <= 170,
      `Description length out of bounds for ${slug}`,
    )
    assert.ok(tool.howToSteps.length >= 3)
    assert.ok(tool.benefits.length >= 3)
    assert.ok(tool.faqs.length >= 2)
    assert.equal(EMOJI_RE.test(JSON.stringify(tool)), false, `Emoji detected in ${slug}`)
  }
})

test('resolveToolSlugFromLocation supports /tools/[slug] and ?tool=[slug] fallback', () => {
  assert.equal(
    resolveToolSlugFromLocation('/tools/kinetic-animated-captions-maker', ''),
    'kinetic-animated-captions-maker',
  )
  assert.equal(
    resolveToolSlugFromLocation('/tools/cut-quiet-pauses/', ''),
    'cut-quiet-pauses',
  )
  assert.equal(
    resolveToolSlugFromLocation('/', '?tool=free-4k-60fps-video-exporter-no-watermark'),
    'free-4k-60fps-video-exporter-no-watermark',
  )
  assert.equal(resolveToolSlugFromLocation('/tools/unknown-slug', ''), null)
  assert.equal(resolveToolSlugFromLocation('/', '?tool=invalid'), null)
})

test('buildToolJsonLd outputs valid SoftwareApplication, HowTo, FAQPage, and BreadcrumbList graph', () => {
  const tool = getToolBySlug('analog-film-halation-3d-lut-color-grading')
  assert.ok(tool)
  const schema = buildToolJsonLd(tool, 'https://flashclip.local')
  assert.equal(schema['@context'], 'https://schema.org')
  const types = schema['@graph'].map((node) => node['@type'])
  assert.deepEqual(types, ['SoftwareApplication', 'HowTo', 'FAQPage', 'BreadcrumbList'])
  assert.equal(schema['@graph'][0].url, 'https://flashclip.local/tools/analog-film-halation-3d-lut-color-grading')
})

test('buildHubJsonLd enumerates all registry tools in ItemList', () => {
  const hub = buildHubJsonLd('https://flashclip.local')
  const collection = hub['@graph'][0]
  assert.equal(collection['@type'], 'CollectionPage')
  assert.equal(collection.mainEntity.numberOfItems, TOOLS_REGISTRY.length)
})
