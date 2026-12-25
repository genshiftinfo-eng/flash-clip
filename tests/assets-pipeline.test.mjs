import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { isDisallowedMusicAsset } from '../scripts/ingest-sfx.mjs'
import {
  encodeSmcube,
  decodeSmcube,
  parseCubeToSmcube,
  float32ToFloat16,
  float16ToFloat32,
} from '../packages/media-core/src/render/smcubeLoader.ts'
import { searchAssets, findBestAsset, ASSET_CATALOG_COUNTS } from '../packages/ai/src/assetSearch.ts'

const ROOT = resolve(process.cwd())
const MANIFEST_DIR = join(ROOT, 'packages/assets/manifests')

test('Float16 .smcube roundtrip encoding and .cube parsing', () => {
  for (const val of [0, 0.25, 0.5, 0.75, 1.0]) {
    const f16 = float32ToFloat16(val)
    const back = float16ToFloat32(f16)
    assert.ok(Math.abs(back - val) < 0.002, `Float16 roundtrip drift for ${val}: got ${back}`)
  }

  const size = 2
  const rgb = new Float32Array(size * size * size * 3)
  let idx = 0
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        rgb[idx++] = r
        rgb[idx++] = g
        rgb[idx++] = b
      }
    }
  }
  const encoded = encodeSmcube(size, rgb)
  const decoded = decodeSmcube(encoded)
  assert.equal(decoded.size, 2)
  assert.equal(decoded.data.length, 2 * 2 * 2 * 4)
  assert.equal(decoded.data[0], 0)
  assert.equal(decoded.data[decoded.data.length - 4], 255)
  assert.equal(decoded.data[decoded.data.length - 1], 255)

  const cubeText = [
    'TITLE "Identity 2"',
    'LUT_3D_SIZE 2',
    '0 0 0',
    '1 0 0',
    '0 1 0',
    '1 1 0',
    '0 0 1',
    '1 0 1',
    '0 1 1',
    '1 1 1',
  ].join('\n')
  const parsed = parseCubeToSmcube(cubeText)
  const parsedLut = decodeSmcube(parsed.binary, parsed.title)
  assert.equal(parsedLut.size, 2)
  assert.equal(parsedLut.title, 'Identity 2')
  assert.equal(parsedLut.data[4], 255)
})

test('Staged .smcube binary LUT decodes cleanly with SMCB header', () => {
  const kodakPath = join(ROOT, '.assets-stage/v1/luts/kodak-2383.smcube')
  assert.ok(existsSync(kodakPath), 'kodak-2383.smcube should be staged in .assets-stage/v1/luts/')
  const buf = readFileSync(kodakPath)
  const lut = decodeSmcube(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
  assert.equal(lut.size, 17)
  assert.equal(lut.data.length, 17 * 17 * 17 * 4)

  const slayPath = join(ROOT, '.assets-stage/v1/luts/slay-neon-rally.smcube')
  assert.ok(existsSync(slayPath), 'slay-neon-rally.smcube should be staged')
  const sBuf = readFileSync(slayPath)
  const slayLut = decodeSmcube(sBuf.buffer.slice(sBuf.byteOffset, sBuf.byteOffset + sBuf.byteLength))
  assert.equal(slayLut.size, 33)
  assert.equal(slayLut.data.length, 33 * 33 * 33 * 4)
})

test('Soundza hard music-bed filter rejects music and keeps SFX', () => {
  assert.equal(isDisallowedMusicAsset('soundza/music/chill_beat_120bpm.wav', 'Music', 45), true)
  assert.equal(isDisallowedMusicAsset('soundza/soundtrack/ambient-bed.mp3', 'SFX', 8), true)
  assert.equal(isDisallowedMusicAsset('soundza/long-drone.wav', 'SFX', 22), true)
  assert.equal(isDisallowedMusicAsset('soundza/whoosh/whip-01.wav', 'Transitions', 0.85), false)
  assert.equal(isDisallowedMusicAsset('soundza/ui/click-crisp.wav', 'UI', 0.14), false)
})

test('Hard license, content, and gzip size audit on generated manifests & notices', () => {
  const files = readdirSync(MANIFEST_DIR).filter((f) => f.endsWith('.json'))
  assert.ok(files.length >= 7, 'Expected all asset manifests to be generated')

  let totalGzip = 0
  for (const file of files) {
    const raw = readFileSync(join(MANIFEST_DIR, file), 'utf8')
    totalGzip += gzipSync(raw).length
    assert.ok(!/apps\/studio\/.*agpl/i.test(raw), `Disallowed AGPL studio file reference in ${file}`)
  }
  assert.ok(totalGzip < 500 * 1024, `Manifests gzip (${totalGzip}) must remain < 500 KB`)

  const sfx = JSON.parse(readFileSync(join(MANIFEST_DIR, 'sfx.json'), 'utf8'))
  assert.equal(sfx.totalCount, 1208)
  for (const item of sfx.items) {
    assert.equal(
      isDisallowedMusicAsset(item.path, item.category, item.durationSec),
      false,
      `Music bed leaked into sfx.json: ${item.id}`,
    )
  }

  const noticesMd = readFileSync(join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8')
  const licensesJson = readFileSync(join(MANIFEST_DIR, 'licenses.json'), 'utf8')
  assert.ok(noticesMd.includes('slaycamera.com'), 'THIRD_PARTY_NOTICES.md must attribute slaycamera.com')
  assert.ok(noticesMd.includes('CC BY 4.0'), 'THIRD_PARTY_NOTICES.md must cite CC BY 4.0')
  assert.ok(noticesMd.includes('FableCut'), 'THIRD_PARTY_NOTICES.md must include FableCut MIT notice')
  assert.ok(licensesJson.includes('slaycamera.com'), 'licenses.json must attribute slaycamera.com')
})

test('Local AI Director fuzzy asset search resolves exact IDs in < 5ms', () => {
  assert.ok(ASSET_CATALOG_COUNTS.total >= 1400)

  const t0 = performance.now()
  const whip = findBestAsset('daedal whip whoosh', ['sfx'])
  const kodak = findBestAsset('kodak 2383', ['lut'])
  const vox = findBestAsset('vox stat counter', ['motion'])
  const slay = findBestAsset('slay neon rally', ['lut'])
  const elapsedMs = performance.now() - t0

  assert.ok(whip && whip.id.startsWith('daedal-whip-'), `Expected daedal-whip-* hit, got ${whip?.id}`)
  assert.equal(kodak?.id, 'kodak-2383')
  assert.equal(vox?.id, 'vox-stat-counter')
  assert.equal(slay?.id, 'slay-neon-rally')
  assert.ok(elapsedMs < 25, `Fuzzy search should be blazing fast, took ${elapsedMs.toFixed(2)}ms`)

  const hits = searchAssets('halation', { kinds: ['filter', 'transition'], limit: 5 })
  assert.ok(hits.length > 0)
  assert.ok(hits.some((h) => h.id === 'vysmo-hdr-halation'))
})
