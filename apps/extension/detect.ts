import { youtubePage } from '../../packages/shared/youtube'
import { validMediaUrl } from '../../packages/shared/model'
export type Media = {
  url: string
  type: string
  label: string
  duration: number
  position: number
  quality: string
  audio: boolean
  subtitle?: string
}
export function sitePattern(url: string) {
  const u = new URL(url)
  return u.protocol + '//' + u.hostname + '/*'
}

// Self-contained so Chrome can serialize the function. Studio can call the exact
// same scanner on an inert template or XML document without loading any resources.
export function scanDocument(scope?: Document | DocumentFragment, address?: string) {
  const source = scope || document
  const roots: (Document | DocumentFragment)[] = [source]
  const found: Media[] = []
  let blocked = false,
    protectedPlayer = false
  if (
    !scope &&
    /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|googlevideo\.com)$/i.test(
      location.hostname.replace(/\.+$/, ''),
    )
  )
    return { found, blocked: true }
  const title = source.querySelector('title')?.textContent?.trim() || 'Untitled media'
  const base = address || document.baseURI
  let origin = base
  try {
    origin = new URL(source.querySelector('base[href]')?.getAttribute('href') || '', base).href
  } catch {
    /* Ignore malformed base. */
  }
  const file =
    /\.(mp4|webm|mov|m4v|mkv|avi|ogv|mpg|mpeg|m2ts|mp3|m4a|m4b|weba|wav|ogg|aac|flac|opus|oga|m3u8)$/i
  const audio = /\.(mp3|m4a|m4b|weba|wav|ogg|aac|flac|opus|oga)$/i
  const add = (
    raw: string | null | undefined,
    label: string,
    kind = '',
    type = '',
    quality = '',
    player?: HTMLMediaElement,
    downloadName = '',
  ) => {
    if (!raw?.trim() || raw.trim().startsWith('#') || /html|flash/i.test(type)) return
    try {
      const u = new URL(raw, origin)
      if (!/^https?:$/.test(u.protocol) || u.username || u.password) return
      if (
        /\/wiki\/(?:File|TimedText|Special|Media):/i.test(u.pathname) ||
        (u.hostname === 'github.com' && u.pathname.includes('/blob/'))
      )
        return
      const name =
        [
          u.pathname,
          downloadName,
          u.searchParams.get('filename') || '',
          u.searchParams.get('file') || '',
        ].find((v) => file.test(v)) || ''
      const caption = kind === 'subtitle' && /\.(vtt|srt)$/i.exec(u.pathname)?.[1]?.toLowerCase()
      if (kind === 'subtitle' && !caption) return
      if (
        !caption &&
        !player &&
        !name &&
        !/^(audio\/|video\/|application\/(?:vnd\.apple\.|x-)?mpegurl)/i.test(type)
      )
        return
      const current = player && u.href === player.currentSrc
      const size =
        current && player instanceof HTMLVideoElement && player.videoWidth
          ? player.videoWidth + ' × ' + player.videoHeight
          : ''
      found.push({
        url: u.href,
        label: (label.trim() || title).replace(/\s+/g, ' ').slice(0, 160),
        type: type.slice(0, 100),
        duration: current && Number.isFinite(player.duration) ? player.duration : 0,
        position: current && Number.isFinite(player.currentTime) ? player.currentTime : 0,
        audio:
          kind === 'audio' ||
          /^audio\//i.test(type) ||
          (!/^video\//i.test(type) && kind !== 'video' && audio.test(name)),
        quality: size || quality.slice(0, 50) || name.match(/(?:^|\D)(\d{3,4}p)(?:\D|$)/i)?.[1] || '',
        ...(caption ? { subtitle: caption } : {}),
      })
    } catch {
      /* Invalid entry. */
    }
  }
  for (const root of roots) {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) roots.push(el.shadowRoot)
      // Only inherited, readable inline frames. Cross-origin documents remain inaccessible.
      if (!scope && el instanceof HTMLIFrameElement) {
        const inline = el.contentDocument
        if (inline && ['about:blank', 'about:srcdoc'].includes(inline.URL) && !roots.includes(inline))
          roots.push(inline)
      }
      const view = el.ownerDocument.defaultView || window
      if (!(el instanceof view.HTMLVideoElement || el instanceof view.HTMLAudioElement)) continue
      if (el.mediaKeys) {
        protectedPlayer = true
        blocked = true
        continue
      }
      const managed =
        !!el.srcObject || el.currentSrc.startsWith('blob:') || el.getAttribute('src')?.startsWith('blob:')
      if (managed) blocked = true
      const kind = el instanceof view.HTMLVideoElement ? 'video' : 'audio'
      if (!managed) {
        if (el.currentSrc) add(el.currentSrc, el.title || title, kind, '', '', el)
        for (const src of [el, ...el.querySelectorAll('source')]) {
          for (const attr of ['src', 'data-src', 'data-lazy-src']) {
            add(
              attr === 'src' && el.ownerDocument !== document && !scope ? src.src : src.getAttribute(attr),
              el.title || title,
              kind,
              src.getAttribute('type') || '',
              src.getAttribute('label') || src.getAttribute('data-quality') || '',
              el,
            )
          }
        }
      }
      for (const tr of el.querySelectorAll(
        'track[kind="captions"],track[kind="subtitles"],track:not([kind])',
      )) {
        add(
          tr.getAttribute('src'),
          tr.getAttribute('label') || tr.getAttribute('srclang') || 'Subtitles',
          'subtitle',
          '',
          tr.getAttribute('srclang') || '',
        )
      }
    }
  }
  if (!protectedPlayer) {
    for (const root of roots) {
      for (const a of root.querySelectorAll(
        'a[href],link[rel~="enclosure"][href],link[rel="preload"][as="video"],link[rel="preload"][as="audio"],enclosure[url],link[rel="enclosure"]',
      )) {
        const caption = /\.(srt|vtt)(?:$|[?#])/i.test(a.getAttribute('href') || '')
        add(
          a.getAttribute('href') || a.getAttribute('url'),
          a.getAttribute('title') ||
            a.textContent ||
            a.parentElement?.querySelector('title')?.textContent ||
            title,
          caption ? 'subtitle' : a.getAttribute('as') || '',
          a.getAttribute('type') || '',
          '',
          undefined,
          a.getAttribute('download') || '',
        )
      }
    }
    if (!blocked) {
      for (const kind of ['video', 'audio']) {
        const meta = (suffix: string) =>
          source.querySelector('meta[property="og:' + kind + suffix + '"]')?.getAttribute('content') || ''
        for (const suffix of ['', ':url', ':secure_url'])
          for (const el of source.querySelectorAll('meta[property="og:' + kind + suffix + '"]')) {
            add(
              el.getAttribute('content'),
              title,
              kind,
              meta(':type'),
              meta(':height') ? meta(':height') + 'p' : '',
            )
          }
      }
      for (const el of source.querySelectorAll('script[type="application/ld+json"]')) {
        const raw = el.textContent
        if (!raw || raw.length > 2000000) continue
        try {
          const work = [JSON.parse(raw)]
          while (work.length) {
            const node = work.pop()
            if (!node || typeof node !== 'object') continue
            const types = [node['@type']].flat()
            if (
              types.some((v) => ['VideoObject', 'AudioObject'].includes(v)) &&
              typeof node.contentUrl === 'string'
            )
              add(
                node.contentUrl,
                typeof node.name === 'string' ? node.name : title,
                types.includes('AudioObject') ? 'audio' : 'video',
                typeof node.encodingFormat === 'string' ? node.encodingFormat : '',
              )
            for (const v of Object.values(node)) if (v && typeof v === 'object') work.push(v)
          }
        } catch {
          /* Malformed structured data. */
        }
      }
    }
  }
  return { found, blocked }
}
function merge(frames: { result?: ReturnType<typeof scanDocument> }[]) {
  const unique = new Map<string, Media>()
  let blocked = false
  for (const frame of frames) {
    if (!frame.result) continue
    blocked ||= frame.result.blocked
    for (const m of frame.result.found) {
      try {
        const url = validMediaUrl(m.url).split('#')[0]
        m.url = url
        const previous = unique.get(url)
        if (!previous || (!previous.duration && m.duration)) unique.set(url, m)
        else {
          previous.quality ||= m.quality
          previous.type ||= m.type
        }
      } catch {
        blocked = true
      }
    }
  }
  return { media: [...unique.values()], blocked }
}
export function inspectMarkup(text: string, url: string) {
  validMediaUrl(url)
  if (/<!ENTITY\b/i.test(text)) throw Error('Unsupported feed declarations.')
  let root: Document | DocumentFragment
  if (/^\s*(?:<\?xml[^>]*>\s*)?<(rss|feed)\b/i.test(text)) {
    root = new DOMParser().parseFromString(text, 'application/xml')
    if (root.querySelector('parsererror')) throw Error('Malformed RSS or Atom feed.')
  } else {
    const template = document.implementation.createHTMLDocument().createElement('template')
    template.innerHTML = text
    root = template.content
  }
  return merge([{ result: scanDocument(root, url) }])
}
export async function discover() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !tab.url?.startsWith('http'))
    throw Error('Open a regular web page with video or audio, then scan again.')
  const youtube = youtubePage(tab.url)
  if (youtube) return { media: [] as Media[], blocked: false, site: 'youtube.com', youtube }
  validMediaUrl(tab.url)
  const frames = await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    func: scanDocument,
  })
  return { youtube: undefined, ...merge(frames), site: new URL(tab.url).hostname }
}
