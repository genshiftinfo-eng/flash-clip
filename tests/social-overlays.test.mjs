import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

if (typeof globalThis.Path2D === 'undefined') {
  globalThis.Path2D = class Path2D {
    constructor(d) {
      this.d = d
    }
  }
}

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: [
      "export * from './packages/social-overlays/index'",
      "export { readEdit, newEdit } from './packages/shared/model'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/social-overlays.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  SOCIAL_TEMPLATES,
  getSocialTemplateById,
  buildInitialOverlayProps,
  swapTemplateProps,
  spring,
  evaluateConfettiParticles,
  socialBrandKitStore,
  socialOverlayStore,
  serializeSocialClip,
  getSafeZoneBounds,
  getBrandKitCaptionHints,
  readEdit,
  newEdit,
} = await import('../test-results/social-overlays.mjs')

function createMock2DContext(width, height) {
  const ctx = {
    canvas: { width, height },
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    ellipse() {},
    rect() {},
    bezierCurveTo() {},
    quadraticCurveTo() {},
    roundRect() {},
    setLineDash() {},
    clip() {},
    fill() {},
    stroke() {},
    fillText() {},
    strokeText() {},
    drawImage() {},
    createLinearGradient() {
      return { addColorStop() {} }
    },
    measureText(text) {
      const m = /(\d+(?:\.\d+)?)px/.exec(String(this.font))
      const px = m ? Number(m[1]) : 16
      return { width: String(text).length * px * 0.54 }
    },
  }
  return ctx
}

const SAMPLE_BRAND_KIT = {
  avatarStorageId: 'social-img-test-1',
  avatarBlobUrl: null,
  avatarBitmap: null,
  displayName: 'Alexandria Montgomery-Chen',
  handle: '@alexandria_super_long_creator',
  followersCount: '482.5K',
  postsCount: '312',
  followingCount: '188',
  verified: true,
  accentColor: '#3897F0',
  fontFamily: 'Plus Jakarta Sans',
}

test('Gate 1: Pure deterministic math (spring & seeded confetti) and zero as-any casts', () => {
  for (const sampleT of [0, 0.08, 0.25, 0.5, 1.0, 2.5]) {
    assert.equal(spring(sampleT, 200, 18), spring(sampleT, 200, 18))
  }
  const p1 = evaluateConfettiParticles(200, 120, 0.85, 0.4, ['#D4FF00', '#00F0FF', '#FF3B1D'], 42, 48)
  const p2 = evaluateConfettiParticles(200, 120, 0.85, 0.4, ['#D4FF00', '#00F0FF', '#FF3B1D'], 42, 48)
  assert.deepEqual(p1, p2)
  assert.equal(p1.length, 48)

  // Verify zero `as any` casts across packages/social-overlays
  const dir = join(process.cwd(), 'packages', 'social-overlays')
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.ts')) continue
    const src = readFileSync(join(dir, file), 'utf8')
    assert.equal(/\bas\s+any\b/.test(src), false, `Found forbidden "as any" in ${file}`)
  }
})

test('Gate 3: swapTemplateProps preserves canonical state across families & cancelInspector rolls back cleanly', () => {
  const igPill = getSocialTemplateById('ig-follow-pill')
  const igCard = getSocialTemplateById('ig-profile-card')
  const ttCard = getSocialTemplateById('tiktok-profile-card')
  assert.ok(igPill && igCard && ttCard)

  const clip = {
    id: 'clip-swap-1',
    templateId: igPill.id,
    startTime: 1.5,
    duration: 4.0,
    x: 0.5,
    y: 0.72,
    scale: 1.15,
    rotation: -4,
    opacity: 0.95,
    props: {
      ...buildInitialOverlayProps(igPill, SAMPLE_BRAND_KIT),
      theme: 'light',
      fontFamily: 'Space Grotesk',
    },
  }

  const swapped1 = swapTemplateProps(clip, igCard, SAMPLE_BRAND_KIT)
  assert.equal(swapped1.avatarStorageId, 'social-img-test-1')
  assert.equal(swapped1.displayName, SAMPLE_BRAND_KIT.displayName)
  assert.equal(swapped1.handle, SAMPLE_BRAND_KIT.handle)
  assert.equal(swapped1.followersCount, '482.5K')
  assert.equal(swapped1.theme, 'light')
  assert.equal(swapped1.fontFamily, 'Space Grotesk')

  const swapped2 = swapTemplateProps({ ...clip, templateId: igCard.id, props: swapped1 }, ttCard, SAMPLE_BRAND_KIT)
  assert.equal(swapped2.avatarStorageId, 'social-img-test-1')
  assert.equal(swapped2.handle, SAMPLE_BRAND_KIT.handle)
  assert.equal(swapped2.theme, 'light')
  assert.equal(swapped2.fontFamily, 'Space Grotesk')

  // Test Clean Cancel on newly dropped clip (removes cleanly)
  socialOverlayStore.setClipsFromProject([])
  socialOverlayStore.insertDraftClip(clip)
  assert.equal(socialOverlayStore.getClips().length, 1)
  const afterCancelNew = socialOverlayStore.cancelInspector()
  assert.equal(afterCancelNew.length, 0)

  // Test Clean Cancel on edited existing clip (restores exact initialSnapshot)
  socialOverlayStore.setClipsFromProject([clip])
  socialOverlayStore.openInspectorFor(clip.id, false)
  socialOverlayStore.updateClipProps(clip.id, { displayName: 'Changed Name', handle: '@changed' })
  assert.equal(socialOverlayStore.getClips()[0].props.handle, '@changed')
  const afterCancelEdit = socialOverlayStore.cancelInspector()
  assert.equal(afterCancelEdit[0].props.displayName, SAMPLE_BRAND_KIT.displayName)
  assert.equal(afterCancelEdit[0].props.handle, SAMPLE_BRAND_KIT.handle)
})

test('Gates 4 & 5: All 28 templates exist, expose non-empty schemas, and render cleanly with 30-char handles & null avatars', () => {
  assert.equal(SOCIAL_TEMPLATES.length, 28)

  const seenIds = new Set()
  for (const tpl of SOCIAL_TEMPLATES) {
    assert.equal(seenIds.has(tpl.id), false, `Duplicate template id: ${tpl.id}`)
    seenIds.add(tpl.id)
    assert.ok(tpl.schema.length > 0, `Template ${tpl.id} must define schema fields`)
    assert.ok(tpl.baseWidth > 0 && tpl.baseHeight > 0)

    const props = buildInitialOverlayProps(tpl, SAMPLE_BRAND_KIT)
    assert.equal(props.avatarBitmap, null)

    // Render across vertical (9:16) and horizontal (16:9) contexts at start, click, and exit timestamps
    for (const [w, h] of [
      [1080, 1920],
      [1920, 1080],
    ]) {
      const ctx = createMock2DContext(w, h)
      for (const sampleT of [0, tpl.defaultDuration * 0.5, tpl.defaultDuration * 0.92]) {
        assert.doesNotThrow(() => {
          tpl.render(ctx, props, sampleT, tpl.defaultDuration)
        }, `Template ${tpl.id} threw at ${w}x${h} t=${sampleT}`)
      }
    }
  }
})

test('Project persistence (readEdit) preserves socialOverlays and safeZone cleanly, and Brand Kit exposes caption hints', () => {
  const tpl = SOCIAL_TEMPLATES[0]
  const clip = {
    id: 'soc-persist-1',
    templateId: tpl.id,
    startTime: 2.0,
    duration: 3.5,
    x: 0.5,
    y: 0.8,
    scale: 1,
    rotation: 0,
    opacity: 1,
    props: buildInitialOverlayProps(tpl, SAMPLE_BRAND_KIT),
  }

  const base = newEdit(20)
  const parsed = readEdit(
    JSON.stringify({
      ...base,
      safeZone: 'tiktok',
      socialOverlays: [serializeSocialClip(clip)],
    }),
    20,
  )
  assert.equal(parsed.safeZone, 'tiktok')
  assert.equal(parsed.socialOverlays?.length, 1)
  assert.equal(parsed.socialOverlays?.[0].templateId, tpl.id)
  assert.equal(parsed.socialOverlays?.[0].props.handle, SAMPLE_BRAND_KIT.handle)

  const tiktokBounds = getSafeZoneBounds('tiktok')
  assert.ok(tiktokBounds.right >= 0.14 && tiktokBounds.bottom >= 0.2)

  const emptyHints = getBrandKitCaptionHints()
  assert.equal(emptyHints.terms.length, 0)

  socialBrandKitStore.update({
    displayName: SAMPLE_BRAND_KIT.displayName,
    handle: SAMPLE_BRAND_KIT.handle,
  })
  const hints = getBrandKitCaptionHints()
  assert.ok(hints.terms.length >= 1)
  assert.ok(hints.prompt.includes('Creator brand terms:'))
})
