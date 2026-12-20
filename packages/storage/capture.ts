import { directory } from './index'

// Serialize MediaRecorder chunks to disk as they arrive. Keep the temporary
// file until the imported project has finished reading it.
export async function captureTarget() {
  const dir = await directory()
  const id = 'capture-' + crypto.randomUUID()
  const file = await dir?.getFileHandle(id, { create: true })
  const stream = await file?.createWritable()
  const parts: Blob[] = []
  let tail = Promise.resolve()
  return {
    append(chunk: Blob) {
      if (!chunk.size) return tail
      if (!stream) {
        parts.push(chunk)
        return tail
      }
      tail = tail.then(() => stream.write(chunk))
      return tail
    },
    async finish(mime: string) {
      await tail
      if (stream && file) {
        await stream.close()
        parts.push(await file.getFile())
      }
      const name =
        'Recording ' + new Date().toISOString().replace(/:/g, '-') + (mime.includes('mp4') ? '.mp4' : '.webm')
      return new File(parts, name, { type: mime })
    },
    async clear() {
      await stream?.abort().catch(() => {})
      await dir?.removeEntry(id).catch(() => {})
      parts.length = 0
    },
  }
}
