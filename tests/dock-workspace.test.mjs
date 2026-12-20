import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: "export * from './apps/studio/src/workspace/dockLayout'",
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/dock-workspace.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  DOCK_LAYOUT_VERSION,
  DOCK_PANEL_IDS,
  DOCK_STORAGE_KEY,
  PANEL_SPECS,
  WORKSPACE_PRESETS,
  applyWorkspacePreset,
  isToolBrowserTab,
  parseSavedDockLayout,
  serializeDockPayload,
} = await import('../test-results/dock-workspace.mjs')

function createMockDockApi() {
  const added = []
  let cleared = 0
  return {
    width: 1360,
    height: 820,
    added,
    get cleared() {
      return cleared
    },
    clear() {
      cleared++
      added.length = 0
    },
    addPanel(opts) {
      added.push(opts)
      return {
        id: opts.id,
        title: opts.title,
        api: {
          setActive() {},
          setTitle() {},
        },
      }
    },
  }
}

test('dockLayout constants define all 5 NLE panels with safe minimum dimensions and zero emojis', () => {
  assert.equal(DOCK_STORAGE_KEY, 'flash-clip-dock-layout')
  assert.deepEqual([...DOCK_PANEL_IDS], ['preview', 'timeline', 'inspector', 'saved-clips', 'tool-browser'])
  for (const id of DOCK_PANEL_IDS) {
    const spec = PANEL_SPECS[id]
    assert.ok(spec.minimumWidth >= 240, `${id} minimumWidth must prevent crushing`)
    assert.ok(spec.minimumHeight >= 150, `${id} minimumHeight must prevent crushing`)
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(spec.title), `No emojis in panel title: ${spec.title}`)
  }
  assert.equal(WORKSPACE_PRESETS.length, 3)
  for (const preset of WORKSPACE_PRESETS) {
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(preset.name + preset.description))
  }
})

test('isToolBrowserTab routes asset-heavy rail modes to Tool Browser and Trim/Frame to Inspector', () => {
  for (const tab of ['Media', 'Downloads', 'Captions', 'AI Clips', 'Audio', 'Exports']) {
    assert.equal(isToolBrowserTab(tab), true, `${tab} should route to tool-browser`)
  }
  for (const tab of ['Trim', 'Frame']) {
    assert.equal(isToolBrowserTab(tab), false, `${tab} should route to inspector`)
  }
})

test('serializeDockPayload and parseSavedDockLayout round-trip valid layouts and reject corrupt or outdated schemas', () => {
  const sampleLayout = {
    grid: { root: { type: 'branch', data: [] }, width: 1360, height: 820, orientation: 'HORIZONTAL' },
    panels: {
      preview: { id: 'preview', contentComponent: 'preview', title: 'Preview Player' },
      timeline: { id: 'timeline', contentComponent: 'timeline', title: 'Timeline' },
    },
    activeGroup: '1',
  }

  const raw = serializeDockPayload(sampleLayout, 'timeline-focus')
  const parsed = parseSavedDockLayout(raw)
  assert.ok(parsed)
  assert.equal(parsed.version, DOCK_LAYOUT_VERSION)
  assert.equal(parsed.preset, 'timeline-focus')
  assert.deepEqual(Object.keys(parsed.layout.panels), ['preview', 'timeline'])

  // Corrupt JSON, outdated schema version, empty panels, and unknown panel IDs safely fall back to null
  assert.equal(parseSavedDockLayout('not-json{'), null)
  assert.equal(parseSavedDockLayout(JSON.stringify({ version: 999, preset: 'default', layout: sampleLayout })), null)
  assert.equal(parseSavedDockLayout(JSON.stringify({ version: DOCK_LAYOUT_VERSION, preset: 'default', layout: { grid: {}, panels: {} } })), null)
  assert.equal(
    parseSavedDockLayout(
      JSON.stringify({
        version: DOCK_LAYOUT_VERSION,
        preset: 'default',
        layout: { grid: {}, panels: { 'unknown-legacy-panel': { id: 'unknown-legacy-panel' } } },
      }),
    ),
    null,
  )
})

test('applyWorkspacePreset builds Default, Timeline Focus, and Vertical / Shorts topologies cleanly', () => {
  const api = createMockDockApi()

  applyWorkspacePreset(api, 'default', { inspectorTitle: 'Inspector · Trim', openToolBrowser: false })
  assert.equal(api.cleared, 1)
  assert.deepEqual(
    api.added.map((p) => p.id),
    ['preview', 'inspector', 'timeline', 'saved-clips'],
  )
  assert.equal(api.added.find((p) => p.id === 'inspector').position.direction, 'right')
  assert.equal(api.added.find((p) => p.id === 'timeline').position.direction, 'below')
  assert.equal(api.added.find((p) => p.id === 'saved-clips').position.direction, 'below')

  applyWorkspacePreset(api, 'timeline-focus', { openToolBrowser: true, toolBrowserTitle: 'Captions' })
  assert.deepEqual(
    api.added.map((p) => p.id),
    ['preview', 'inspector', 'saved-clips', 'timeline', 'tool-browser'],
  )
  // Saved Clips tabbed inside Inspector; Timeline spans full bottom; Tool Browser opens left
  assert.equal(api.added.find((p) => p.id === 'saved-clips').position.direction, 'within')
  assert.equal(api.added.find((p) => p.id === 'timeline').position.direction, 'below')
  assert.equal(api.added.find((p) => p.id === 'timeline').position.referencePanel, undefined)
  assert.equal(api.added.find((p) => p.id === 'tool-browser').position.direction, 'left')

  applyWorkspacePreset(api, 'vertical-shorts', { openToolBrowser: false })
  assert.deepEqual(
    api.added.map((p) => p.id),
    ['preview', 'inspector', 'timeline', 'saved-clips'],
  )
  assert.equal(api.added.find((p) => p.id === 'inspector').position.direction, 'right')
  assert.equal(api.added.find((p) => p.id === 'timeline').position.direction, 'below')
  assert.equal(api.added.find((p) => p.id === 'saved-clips').position.direction, 'right')
})
