import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'
mkdirSync('test-results', { recursive: true })
test('MV3 worker queues downloads in order, rejects external senders, handles events and retries', async () => {
  await build({
    entryPoints: ['apps/extension/background.ts'],
    bundle: true,
    format: 'esm',
    outfile: 'test-results/worker.mjs',
  })
  const db = () => ({
    store: {},
    async get(k) {
      return { [k]: structuredClone(this.store[k]) }
    },
    async set(v) {
      Object.assign(this.store, structuredClone(v))
    },
  })
  const event = () => ({
    addListener(fn) {
      this.fire = fn
    },
  })
  const local = db(),
    session = db()
  const records = []
  const downloads = {
    onCreated: event(),
    onChanged: event(),
    onErased: event(),
    async search() {
      return records.filter((x) => x.state === 'in_progress')
    },
    async download({ url, filename }) {
      if (url.endsWith('fail.mp4')) throw Error('blocked')
      const item = { id: records.length + 1, url, filename, state: 'in_progress', byExtensionId: 'app' }
      records.push(item)
      downloads.onCreated.fire(item)
      return item.id
    },
  }
  const runtime = { id: 'app', getURL: (s) => 'chrome-extension://app/' + s, onMessage: event() }
  globalThis.chrome = { storage: { session, local }, runtime, downloads }
  await import('../test-results/worker.mjs')
  const sender = { id: 'app', url: runtime.getURL('popup.html') }
  const send = (msg) => new Promise((resolve) => runtime.onMessage.fire(msg, sender, resolve))
  const add = (n) => send({ type: 'add', url: 'https://media.example/' + n + '.mp4', filename: n + '.mp4' })
  assert.equal(
    runtime.onMessage.fire({ type: 'add' }, { id: 'bad' }, () => assert.fail()),
    undefined,
  )
  assert.equal((await send({ type: 'add', url: 'https://youtube.com./v', filename: 'x.mp4' })).ok, false)
  await Promise.all([add(1), add(2), add(3), add(4)])
  assert.equal(records.length, 2)
  assert.equal(session.store.waiting.length, 2)
  await send({ type: 'remove', token: session.store.waiting[1].token })
  records[0].state = 'complete'
  downloads.onChanged.fire({ state: { current: 'complete' } })
  await send({ type: 'hide', id: 1 })
  assert.equal(records[2].filename, '3.mp4')
  assert.deepEqual(local.store.downloadIds, [3, 2])
  assert(!JSON.stringify(local.store).includes('https'))
  records[1].state = 'interrupted'
  await add('fail')
  assert(session.store.waiting[0].error)
  await send({ type: 'retry', token: session.store.waiting[0].token })
  assert(session.store.waiting[0].error)
  downloads.onErased.fire(2)
  await send({ type: 'hide', id: 3 })
  assert.deepEqual(local.store.downloadIds, [])
  await send({ type: 'remove', token: session.store.waiting[0].token })
  await send({
    type: 'batch',
    items: [4, 5, 5, 6].map((i) => ({ url: 'https://media.example/' + i + '.mp4', filename: i + '.mp4' })),
  })
  assert.deepEqual(
    session.store.waiting.map((i) => i.filename),
    ['5.mp4', '6.mp4'],
  )
  await send({ type: 'prioritize', token: session.store.waiting[1].token })
  assert.equal(session.store.waiting[0].filename, '6.mp4')
  delete globalThis.chrome
})
