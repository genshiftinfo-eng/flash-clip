document.querySelectorAll('button.retry').forEach((button) => {
  const link = button.previousElementSibling
  const output = button.closest('article').querySelector('output')
  const size = Number(button.dataset.size)
  const partSize = 1048576
  let data,
    position = 0,
    controller
  const filename = link.pathname.split('/').pop()
  let destination
  const choose = document.createElement('button')
  if (window.top === window && typeof window.showSaveFilePicker === 'function') {
    choose.className = 'choose'
    choose.textContent = 'Save as…'
    button.after(choose)
    choose.onclick = async () => {
      try {
        destination = await window.showSaveFilePicker({ suggestedName: filename, startIn: 'downloads' })
        await button.onclick()
      } catch (e) {
        if (e.name !== 'AbortError')
          output.textContent = 'Save as is unavailable. Use Download or Transfer in parts.'
      }
    }
  }
  button.onclick = async () => {
    if (controller) {
      controller.abort()
      return
    }
    const ctrl = new AbortController()
    controller = ctrl
    choose.disabled = true
    button.textContent = 'Pause transfer'
    try {
      data ??= new Uint8Array(size)
      while (position < size) {
        const expected = Math.min(partSize, size - position)
        let part
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            ctrl.signal.throwIfAborted()
            output.textContent =
              'Received ' + Math.floor((position / size) * 100) + '%' + (attempt ? ' · retrying' : '')
            const r = await fetch(link.href + '?part=' + Math.floor(position / partSize), {
              cache: 'no-store',
              signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(30000)]),
            })
            if (!r.ok) throw Error('HTTP ' + r.status)
            part = new Uint8Array(await r.arrayBuffer())
            if (part.length !== expected) throw Error('Unexpected file size')
            break
          } catch (e) {
            if (attempt === 3 || ctrl.signal.aborted) throw e
            await new Promise((r) => setTimeout(r, 500 * 2 ** attempt))
          }
        }
        data.set(part, position)
        position += expected
      }
      output.textContent = 'Checking file…'
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('')
      if (digest !== button.dataset.sha) {
        position = 0
        throw Error('Checksum changed')
      }
      if (destination) {
        try {
          const writer = await destination.createWritable()
          try {
            await writer.write(data)
            await writer.close()
          } catch (e) {
            await writer.abort().catch(() => {})
            throw e
          }
          const written = await destination.getFile()
          if (written.size !== size) throw Error('File size mismatch')
          output.textContent = 'Verified and saved · ' + written.name
          position = 0
          data = undefined
          destination = undefined
          return
        } catch {
          destination = undefined
        }
      }
      const save = document.createElement('a')
      save.href = URL.createObjectURL(
        new Blob([data], { type: link.href.endsWith('.mp4') ? 'video/mp4' : 'application/zip' }),
      )
      save.download = link.pathname.split('/').pop()
      save.className = 'save'
      save.textContent = 'Verified · Save ' + save.download + ' ↓'
      output.replaceChildren(save)
      data = undefined
      position = 0
      button.hidden = true
      choose.hidden = true
    } catch {
      output.textContent = ctrl.signal.aborted
        ? 'Paused.'
        : 'Could not finish. Check your connection and retry.'
    } finally {
      choose.disabled = false
      button.textContent = position ? 'Resume transfer' : data ? 'Retry transfer' : 'Transfer in parts'
      controller = null
    }
  }
})
