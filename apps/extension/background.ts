import { safeName, validMediaUrl } from '../../packages/shared/model'
export type Pending = { token: string; url: string; filename: string; error?: string }
const manager = chrome.downloads
// Only Chrome download IDs survive a browser restart. Signed links wait in session memory.
async function ids() {
  return ((await chrome.storage.local.get('downloadIds')).downloadIds || []) as number[]
}
async function pending() {
  return ((await chrome.storage.session.get('waiting')).waiting || []) as Pending[]
}
async function remember(id: number) {
  const list = await ids()
  if (!list.includes(id)) await chrome.storage.local.set({ downloadIds: [id, ...list] })
}
async function forget(id: number) {
  await chrome.storage.local.set({ downloadIds: (await ids()).filter((n) => n !== id) })
}
const mediaName = (name: string) => {
  const candidate = safeName(name)
  return /\.(mp4|m4v|mov|webm|mkv|ts|avi|ogv|mp3|ogg|oga|m4a|flac|aac|wav|opus|m4b|weba|mpeg|mpg|m2ts|srt|vtt|media)$/i.test(
    candidate,
  )
    ? candidate
    : 'Flash Clip.media'
}
async function drain() {
  const queue = await pending()
  if (!queue.some((j) => !j.error)) return
  const running = await manager.search({ state: 'in_progress', limit: 0 })
  let count = running.filter((i) => i.byExtensionId === chrome.runtime.id && !i.paused).length
  for (const j of queue.slice()) {
    if (count >= 2) break
    if (j.error) continue
    try {
      const id = await manager.download({
        url: validMediaUrl(j.url),
        filename: mediaName(j.filename),
        conflictAction: 'uniquify',
      })
      queue.splice(queue.indexOf(j), 1)
      count++
      await remember(id)
    } catch {
      j.error = 'Chrome could not start this download. Check the source and retry.'
    }
    await chrome.storage.session.set({ waiting: queue })
  }
}
let serial = Promise.resolve()
function schedule(run: () => Promise<void>) {
  const next = serial.then(run)
  serial = next.catch(() => {})
  return next
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup.html')) return
  schedule(async () => {
    const q = await pending()
    if (msg.type === 'add' || msg.type === 'batch') {
      const candidates = msg.type === 'batch' ? msg.items : [msg]
      if (!Array.isArray(candidates) || !candidates.length) throw Error('Empty queue')
      const urls = new Set(q.map((j) => j.url))
      for (const item of candidates) {
        const url = validMediaUrl(item.url)
        if (!urls.has(url)) {
          urls.add(url)
          q.push({ token: crypto.randomUUID(), filename: mediaName(item.filename), url })
        }
      }
      await chrome.storage.session.set({ waiting: q })
    } else if (msg.type === 'prioritize') {
      const i = q.findIndex((j) => j.token === msg.token)
      if (i > 0) {
        q.unshift(...q.splice(i, 1))
        await chrome.storage.session.set({ waiting: q })
      }
    } else if (msg.type === 'remove') {
      await chrome.storage.session.set({ waiting: q.filter((j) => j.token !== msg.token) })
    } else if (msg.type === 'retry') {
      const j = q.find((j) => j.token === msg.token)
      if (j) delete j.error
      await chrome.storage.session.set({ waiting: q })
    } else if (msg.type === 'hide') await forget(msg.id)
    else throw Error('Unknown queue command.')
    await drain()
  }).then(
    () => reply({ ok: true }),
    () => reply({ ok: false }),
  )
  return true
})
manager.onCreated.addListener((item) => {
  if (item.byExtensionId === chrome.runtime.id) void schedule(() => remember(item.id))
})
manager.onChanged.addListener((change) => {
  if (change.state || change.paused) void schedule(drain)
})
manager.onErased.addListener((id) => {
  void schedule(async () => {
    if ((await ids()).includes(id)) await forget(id)
    await drain()
  })
})
