import { clamp, type AudioStudioFx, type VoiceEffectId, type Word } from '../shared/model'

export const DEFAULT_AUDIO_FX: AudioStudioFx = {
  noiseReduction: false,
  noiseStrength: 0.6,
  lufsTarget: 0,
  voiceEffect: 'none',
  pitchSemitones: 0,
  vocalIsolation: false,
  webgpuOnnxOptIn: false,
  sfxPins: [],
}

export const VOICE_EFFECTS: readonly { id: VoiceEffectId; name: string; desc: string }[] = [
  { id: 'none', name: 'Natural', desc: 'Bypass' },
  { id: 'studio', name: 'Studio Mic', desc: 'De-rumble + air' },
  { id: 'warm', name: 'Broadcast Warm', desc: 'Rich low-mid' },
  { id: 'radio', name: 'Radio / Walkie', desc: 'Bandpass crunch' },
  { id: 'deep', name: 'Deep Narrator', desc: 'Low pitch + sub' },
  { id: 'bright', name: 'Crisp Bright', desc: 'High presence' },
  { id: 'echo', name: 'Hall Echo', desc: 'Slapback delay' },
  { id: 'megaphone', name: 'Megaphone', desc: 'Driven mid peak' },
  { id: 'robot', name: 'Synth Robot', desc: 'Ring mod tone' },
] as const

export type StarterSfx = {
  id: string
  name: string
  category: 'Transitions' | 'UI & Pops' | 'Cinematic' | 'Foley' | 'Alerts'
  duration: number
}

// 30 Starter SFX — procedurally synthesized in browser via Web Audio API (zero broken URLs, 100% royalty-free)
export const STARTER_SFX_30: readonly StarterSfx[] = [
  { id: 'whoosh-fast', name: 'Fast Whoosh', category: 'Transitions', duration: 0.45 },
  { id: 'whoosh-deep', name: 'Deep Cinema Whoosh', category: 'Transitions', duration: 0.85 },
  { id: 'whoosh-whip', name: 'Whip Pan Swish', category: 'Transitions', duration: 0.28 },
  { id: 'riser-tension', name: 'Tension Riser', category: 'Transitions', duration: 1.6 },
  { id: 'riser-bright', name: 'Airy Sweep Up', category: 'Transitions', duration: 1.1 },
  { id: 'drop-sub', name: 'Sub Bass Drop', category: 'Cinematic', duration: 1.3 },
  { id: 'impact-boom', name: 'Cinema Boom', category: 'Cinematic', duration: 1.4 },
  { id: 'impact-hit', name: 'Trailer Hit', category: 'Cinematic', duration: 0.7 },
  { id: 'impact-metal', name: 'Metallic Slam', category: 'Cinematic', duration: 0.65 },
  { id: 'braam-low', name: 'Low Brass Braam', category: 'Cinematic', duration: 1.5 },
  { id: 'pop-bubble', name: 'Bubble Pop', category: 'UI & Pops', duration: 0.16 },
  { id: 'pop-soft', name: 'Soft Cork Pop', category: 'UI & Pops', duration: 0.18 },
  { id: 'click-glass', name: 'Glass Tap', category: 'UI & Pops', duration: 0.12 },
  { id: 'click-switch', name: 'Tactile Switch', category: 'UI & Pops', duration: 0.1 },
  { id: 'tick-clock', name: 'Studio Tick', category: 'UI & Pops', duration: 0.14 },
  { id: 'blip-confirm', name: 'Confirm Chime', category: 'UI & Pops', duration: 0.3 },
  { id: 'blip-notify', name: 'Double Ping', category: 'UI & Pops', duration: 0.38 },
  { id: 'type-key', name: 'Mechanical Key', category: 'UI & Pops', duration: 0.1 },
  { id: 'shutter-cam', name: 'Camera Shutter', category: 'Foley', duration: 0.24 },
  { id: 'film-click', name: '35mm Reel Click', category: 'Foley', duration: 0.22 },
  { id: 'vinyl-scratch', name: 'Vinyl Scratch', category: 'Foley', duration: 0.38 },
  { id: 'paper-flip', name: 'Page Turn', category: 'Foley', duration: 0.34 },
  { id: 'chalk-swipe', name: 'Brush Swipe', category: 'Foley', duration: 0.36 },
  { id: 'rain-burst', name: 'Rain Swell', category: 'Foley', duration: 1.0 },
  { id: 'glitch-zap', name: 'Digital Glitch Zap', category: 'Alerts', duration: 0.32 },
  { id: 'glitch-static', name: 'VHS Static Burst', category: 'Alerts', duration: 0.42 },
  { id: 'bell-ding', name: 'Clear Desk Bell', category: 'Alerts', duration: 0.85 },
  { id: 'chord-success', name: 'Success Triad', category: 'Alerts', duration: 0.75 },
  { id: 'buzzer-soft', name: 'Wrong Buzzer', category: 'Alerts', duration: 0.45 },
  { id: 'countdown-beep', name: 'Countdown Beep', category: 'Alerts', duration: 0.22 },
] as const

export function estimateLufsFromPeaks(peaks: number[]): number {
  if (!peaks.length) return -24
  let sumSq = 0
  for (const p of peaks) sumSq += p * p
  const rms = Math.sqrt(sumSq / peaks.length)
  return clamp(Math.round((20 * Math.log10(Math.max(rms, 1e-4)) - 3) * 10) / 10, -48, -4)
}

export function lufsGainDb(currentLufs: number, targetLufs: -14 | -16 | -23 | 0): number {
  if (!targetLufs) return 0
  return clamp(Number((targetLufs - currentLufs).toFixed(1)), -18, 18)
}

const FILLER_WORDS = new Set([
  'um',
  'uh',
  'erm',
  'umm',
  'uhh',
  'hmm',
  'like',
  'basically',
  'actually',
  'literally',
  'ah',
])

export function detectFillerAndRetakeIndices(words: Word[]): { fillers: number[]; retakes: number[] } {
  const fillers: number[] = []
  const retakes: number[] = []
  for (let i = 0; i < words.length; i++) {
    const clean = words[i].text.toLowerCase().replace(/[^a-z0-9']/g, '')
    if (FILLER_WORDS.has(clean)) {
      fillers.push(i)
      continue
    }
    if (i > 0) {
      const prev = words[i - 1].text.toLowerCase().replace(/[^a-z0-9']/g, '')
      if (clean && clean === prev && words[i].start - words[i - 1].end < 1.2) {
        retakes.push(i - 1)
      }
    }
  }
  return { fillers, retakes }
}

// Procedural Web Audio SFX preview player
export function playStarterSfx(sfxId: string, volume = 0.75) {
  if (typeof window === 'undefined') return
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return
  const ctx = new AudioCtx()
  const now = ctx.currentTime
  const master = ctx.createGain()
  master.gain.setValueAtTime(clamp(volume, 0.05, 1), now)
  master.connect(ctx.destination)

  const spec = STARTER_SFX_30.find((s) => s.id === sfxId) ?? STARTER_SFX_30[0]
  const dur = spec.duration

  if (sfxId.startsWith('whoosh') || sfxId.startsWith('riser') || sfxId === 'paper-flip' || sfxId === 'chalk-swipe' || sfxId === 'rain-burst' || sfxId === 'glitch-static') {
    const len = Math.floor(ctx.sampleRate * dur)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * 0.65
    const src = ctx.createBufferSource()
    src.buffer = buf
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    const startFreq = sfxId.startsWith('riser') ? 220 : sfxId === 'whoosh-deep' ? 140 : 420
    const peakFreq = sfxId.startsWith('riser') ? 3200 : sfxId === 'whoosh-deep' ? 780 : 1900
    filter.frequency.setValueAtTime(startFreq, now)
    filter.frequency.exponentialRampToValueAtTime(peakFreq, now + dur * 0.65)
    filter.frequency.exponentialRampToValueAtTime(180, now + dur)
    filter.Q.value = sfxId === 'glitch-static' ? 0.8 : 2.6
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.001, now)
    env.gain.linearRampToValueAtTime(0.9, now + dur * 0.45)
    env.gain.exponentialRampToValueAtTime(0.001, now + dur)
    src.connect(filter).connect(env).connect(master)
    src.start(now)
    src.stop(now + dur + 0.05)
  } else {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    const isLow = sfxId.startsWith('drop') || sfxId.startsWith('impact') || sfxId.startsWith('braam')
    osc.type = sfxId.startsWith('glitch') || sfxId === 'buzzer-soft' || sfxId.startsWith('braam') ? 'sawtooth' : sfxId.startsWith('blip') || sfxId === 'bell-ding' ? 'sine' : 'triangle'
    const f0 = isLow ? 135 : sfxId.startsWith('pop') ? 380 : sfxId === 'bell-ding' ? 1320 : sfxId === 'chord-success' ? 523.25 : 680
    const f1 = isLow ? 34 : sfxId.startsWith('pop') ? 960 : sfxId === 'chord-success' ? 783.99 : sfxId.startsWith('glitch') ? 160 : f0 * 0.72
    osc.frequency.setValueAtTime(f0, now)
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, f1), now + dur * 0.85)
    env.gain.setValueAtTime(0.001, now)
    env.gain.linearRampToValueAtTime(0.85, now + Math.min(0.02, dur * 0.15))
    env.gain.exponentialRampToValueAtTime(0.001, now + dur)
    osc.connect(env).connect(master)
    osc.start(now)
    osc.stop(now + dur + 0.05)
  }
  setTimeout(() => void ctx.close(), Math.ceil((dur + 0.25) * 1000))
}

export type OpenverseAudioHit = {
  id: string
  title: string
  creator: string
  license: string
  url: string
  duration?: number
}

export async function searchOpenverseAudio(query: string, signal?: AbortSignal): Promise<OpenverseAudioHit[]> {
  const q = query.trim()
  if (!q) return []
  const res = await fetch(
    `https://api.openverse.org/v1/audio/?q=${encodeURIComponent(q)}&page_size=8&license_type=commercial`,
    { signal },
  )
  if (!res.ok) throw new Error('Audio search returned HTTP ' + res.status)
  const data = (await res.json()) as {
    results?: { id: string; title?: string; creator?: string; license?: string; url?: string; duration?: number }[]
  }
  return (data.results ?? [])
    .filter((r) => r.url)
    .map((r) => ({
      id: r.id,
      title: r.title || 'Untitled track',
      creator: r.creator || 'CC Creator',
      license: (r.license || 'CC0').toUpperCase(),
      url: r.url!,
      duration: r.duration ? Math.round(r.duration / 1000) : undefined,
    }))
}

export const GROQ_ORPHEUS_VOICES = [
  'autumn',
  'diana',
  'hannah',
  'austin',
  'daniel',
  'troy',
] as const

export async function generateGroqOrpheusTts(
  text: string,
  voice: string,
  groqApiKey: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const key = groqApiKey.trim()
  if (!key) throw new Error('Add a free Groq API key in BYOK Settings to synthesize Groq Orpheus audio.')
  const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'canopylabs/orpheus-v1-english',
      voice,
      input: text.trim().slice(0, 1200),
      response_format: 'wav',
    }),
  })
  if (!res.ok) {
    throw new Error(`Groq TTS returned HTTP ${res.status}. Verify your Groq key and Orpheus model access.`)
  }
  return res.blob()
}
