import { createColorPreset } from '../media-core/colorStudio'
import { createSpeedRampPreset } from '../media-core/speedRamp'
import { DEFAULT_VISUAL_EFFECTS } from '../media-core/visualEffects'
import { DEFAULT_AUDIO_FX } from '../media-core/audioTools'
import { clamp, type Edit, type Word } from '../shared/model'
import { languages, type Provider } from './providers'
import { findBestAsset, type AssetSearchHit } from './src/assetSearch'

export type DirectorActionResult = {
  summary: string
  patch: Partial<Edit>
  matchedAssets?: AssetSearchHit[]
}

export type SavedWorkflow = {
  id: string
  name: string
  description: string
  builtIn?: boolean
  apply: (e: Edit, duration: number) => Partial<Edit>
}

export const BUILTIN_WORKFLOWS: readonly SavedWorkflow[] = [
  {
    id: 'wf-short-916',
    name: 'YouTube Short / Reel (9:16)',
    description: '9:16 Auto Reframe · Kinetic Pop captions · -14 LUFS',
    builtIn: true,
    apply: (e) => ({
      frame: { ...e.frame, ratio: '9:16', mode: 'Auto' },
      captions: true,
      style: 60,
      audioFx: { ...(e.audioFx ?? DEFAULT_AUDIO_FX), lufsTarget: -14, noiseReduction: true },
    }),
  },
  {
    id: 'wf-cinema-35mm',
    name: '35mm Cinema Film',
    description: 'Kodak 500T LUT · Halation · Subtle Grain · 2.39:1 Bars',
    builtIn: true,
    apply: (e) => ({
      colorGrade: createColorPreset('kodak-500t'),
      visuals: { ...(e.visuals ?? DEFAULT_VISUAL_EFFECTS), overlayId: 'film-bars', overlayOpacity: 0.9 },
    }),
  },
  {
    id: 'wf-podcast-clean',
    name: 'Podcast Studio Cleanup',
    description: 'Noise Reduction · Studio Mic FX · -16 LUFS · Captions',
    builtIn: true,
    apply: (e) => ({
      captions: true,
      audioFx: {
        ...(e.audioFx ?? DEFAULT_AUDIO_FX),
        noiseReduction: true,
        noiseStrength: 0.72,
        lufsTarget: -16,
        voiceEffect: 'studio',
      },
    }),
  },
  {
    id: 'wf-beat-montage',
    name: 'Beat-Sync Montage',
    description: 'Hero Speed Ramp · Cross Dissolve · Teal & Orange Look',
    builtIn: true,
    apply: (e) => ({
      speedRamp: createSpeedRampPreset('montage'),
      colorGrade: createColorPreset('teal-orange'),
      visuals: {
        ...(e.visuals ?? DEFAULT_VISUAL_EFFECTS),
        transitionIn: 'whip-left',
        transitionOut: 'cross-dissolve',
        transitionDuration: 0.45,
      },
    }),
  },
  {
    id: 'wf-behind-subject',
    name: 'Captions Behind Subject',
    description: 'Subject Cutout + Captions Behind Subject + Crisp Clarity',
    builtIn: true,
    apply: (e) => ({
      captions: true,
      visuals: {
        ...(e.visuals ?? DEFAULT_VISUAL_EFFECTS),
        bgRemoval: true,
        captionsBehindSubject: true,
        filterId: 'crisp-clarity',
        filterStrength: 0.55,
      },
    }),
  },
] as const

// Deterministic local Edit-by-Prompt interpreter (100% free, instant, 1-step Ctrl+Z undo)
export function parseLocalDirectorPrompt(prompt: string, e: Edit, duration: number): DirectorActionResult | null {
  const q = prompt.toLowerCase().trim()
  if (!q) return null

  const patch: Partial<Edit> = {}
  const notes: string[] = []

  if (/\b(9:16|vertical|tiktok|reel|short|shorts)\b/.test(q)) {
    patch.frame = { ...e.frame, ratio: '9:16', mode: 'Auto' }
    notes.push('Reframed to 9:16 Auto')
  } else if (/\b(1:1|square)\b/.test(q)) {
    patch.frame = { ...e.frame, ratio: '1:1', mode: 'Auto' }
    notes.push('Reframed to 1:1 Square')
  } else if (/\b(4:5|portrait|instagram)\b/.test(q)) {
    patch.frame = { ...e.frame, ratio: '4:5', mode: 'Auto' }
    notes.push('Reframed to 4:5 Portrait')
  } else if (/\b(16:9|youtube|landscape|widescreen)\b/.test(q)) {
    patch.frame = { ...e.frame, ratio: '16:9', mode: 'Auto' }
    notes.push('Reframed to 16:9 Landscape')
  }

  if (/\b(warm|35mm|kodak|film|cinematic|cinema)\b/.test(q)) {
    patch.colorGrade = createColorPreset(q.includes('warm') || q.includes('amber') ? 'gold-chrome' : 'kodak-500t')
    notes.push('Applied 35mm film color grade')
  } else if (/\b(teal|orange|blockbuster)\b/.test(q)) {
    patch.colorGrade = createColorPreset('teal-orange')
    notes.push('Applied Teal & Orange look')
  } else if (/\b(noir|black and white|b&w|monochrome)\b/.test(q)) {
    patch.colorGrade = createColorPreset('noir-tri-x')
    notes.push('Applied Tri-X Monochrome look')
  } else if (/\b(cyber|neon|tokyo)\b/.test(q)) {
    patch.colorGrade = createColorPreset('cyberpunk')
    notes.push('Applied Tokyo Neon look')
  } else if (/\b(cold|nordic|cool|moonlight)\b/.test(q)) {
    patch.colorGrade = createColorPreset('nordic-cold')
    notes.push('Applied Nordic Cold look')
  } else if (/\b(reset color|clean color|remove grade)\b/.test(q)) {
    patch.colorGrade = createColorPreset('none')
    notes.push('Reset color grade')
  }

  if (/\b(speed ramp|montage|hero slow|slowmo|slow mo|bullet time)\b/.test(q)) {
    const preset = q.includes('bullet')
      ? 'bullet-time'
      : q.includes('hero') || q.includes('slow')
        ? 'hero-slowmo'
        : 'montage'
    patch.speedRamp = createSpeedRampPreset(preset)
    notes.push(`Enabled ${preset} speed ramp`)
  }

  if (/\b(behind subject|cutout|remove background|green screen|chroma)\b/.test(q)) {
    const baseVis = patch.visuals ?? e.visuals ?? DEFAULT_VISUAL_EFFECTS
    patch.visuals = {
      ...baseVis,
      bgRemoval: !q.includes('chroma') && !q.includes('green screen'),
      captionsBehindSubject: q.includes('behind') || q.includes('caption'),
      chromaKey:
        q.includes('chroma') || q.includes('green screen')
          ? { ...baseVis.chromaKey, enabled: true }
          : baseVis.chromaKey,
    }
    notes.push(q.includes('chroma') || q.includes('green') ? 'Enabled Green Screen Chroma Key' : 'Enabled Subject Cutout')
  }

  if (/\b(whip|dissolve|fade|glitch|zoom in|transition)\b/.test(q)) {
    const baseVis = patch.visuals ?? e.visuals ?? DEFAULT_VISUAL_EFFECTS
    const tr = q.includes('whip')
      ? 'whip-left'
      : q.includes('glitch')
        ? 'glitch-cut'
        : q.includes('zoom')
          ? 'zoom-in'
          : 'cross-dissolve'
    patch.visuals = { ...baseVis, transitionIn: tr, transitionOut: 'cross-dissolve' }
    notes.push(`Added ${tr} transition`)
  }

  if (/\b(stabilize|steady|flicker|skin smooth)\b/.test(q)) {
    const baseVis = patch.visuals ?? e.visuals ?? DEFAULT_VISUAL_EFFECTS
    patch.visuals = {
      ...baseVis,
      stabilization: q.includes('stabiliz') || q.includes('steady') ? 0.55 : baseVis.stabilization,
      flickerRemoval: q.includes('flicker') ? 'auto' : baseVis.flickerRemoval,
      skinSmooth: q.includes('skin') ? 0.35 : baseVis.skinSmooth,
    }
    notes.push('Applied visual enhancement')
  }

  if (/\b(lufs|normalize|loudness|denoise|noise|studio mic|clean audio|podcast)\b/.test(q)) {
    const baseAudio = patch.audioFx ?? e.audioFx ?? DEFAULT_AUDIO_FX
    const lufs: -14 | -16 | -23 | 0 = q.includes('23') ? -23 : q.includes('16') || q.includes('podcast') ? -16 : -14
    patch.audioFx = {
      ...baseAudio,
      noiseReduction: q.includes('noise') || q.includes('clean') || q.includes('podcast') ? true : baseAudio.noiseReduction,
      lufsTarget: q.includes('lufs') || q.includes('normaliz') || q.includes('loud') || q.includes('podcast') ? lufs : baseAudio.lufsTarget,
      voiceEffect: q.includes('studio') || q.includes('podcast') ? 'studio' : baseAudio.voiceEffect,
    }
    notes.push(`Updated audio chain (${lufs} LUFS)`)
  }

  if (/\b(mute)\b/.test(q) && !/\bunmute\b/.test(q)) {
    patch.muted = true
    notes.push('Muted audio')
  } else if (/\b(unmute)\b/.test(q)) {
    patch.muted = false
    notes.push('Unmuted audio')
  }

  const trimMatch = q.match(/(?:first|trim to)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?/)
  if (trimMatch) {
    const sec = clamp(Number(trimMatch[1]), 0.5, duration)
    patch.range = { start: 0, end: sec }
    notes.push(`Trimmed to first ${sec}s`)
  }

  const titleMatch = prompt.match(/title[:\s]+["']?([^"'\n]{2,60})["']?/i)
  if (titleMatch) {
    patch.title = titleMatch[1].trim()
    notes.push(`Set title "${patch.title}"`)
  }

  const matchedAssets: AssetSearchHit[] = []

  if (/\b(sfx|whoosh|riser|impact|sound effect|daedal|wyzowl|soundza|earshot|barty)\b/.test(q)) {
    const sfxHit = findBestAsset(q, ['sfx'])
    if (sfxHit) {
      matchedAssets.push(sfxHit)
      notes.push(`Matched SFX [${sfxHit.id}]`)
    }
  }

  if (/\b(lut|2383|2393|3510|3513|portra|hp5|slay|tri-x|mmode)\b/.test(q)) {
    const lutHit = findBestAsset(q, ['lut'])
    if (lutHit) {
      matchedAssets.push(lutHit)
      notes.push(`Matched LUT [${lutHit.id}]`)
    }
  }

  if (/\b(lower third|stat counter|vox|word slam|bar chart|callout|chapter card|motion template)\b/.test(q)) {
    const motionHit = findBestAsset(q, ['motion'])
    if (motionHit) {
      matchedAssets.push(motionHit)
      notes.push(`Matched Motion Template [${motionHit.id}]`)
    }
  }

  if (/\b(halation|pro-mist|vhs|crt|anamorphic|god rays|halftone|redaction)\b/.test(q)) {
    const filterHit = findBestAsset(q, ['filter'])
    if (filterHit) {
      matchedAssets.push(filterHit)
      notes.push(`Matched Shader Filter [${filterHit.id}]`)
    }
  }

  if (/\b(hide captions|captions off|no captions)\b/.test(q)) {
    patch.captions = false
    notes.push('Hidden captions')
  } else if (/\b(show captions|captions on|enable captions)\b/.test(q)) {
    patch.captions = true
    notes.push('Enabled captions')
  }

  if (!notes.length) return null
  return {
    summary: notes.join(' · '),
    patch,
    ...(matchedAssets.length ? { matchedAssets } : {}),
  }
}

const CHAT_BASES: Record<string, string> = {
  OpenAI: 'https://api.openai.com/v1',
  Groq: 'https://api.groq.com/openai/v1',
  OpenRouter: 'https://openrouter.ai/api/v1',
  Gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
}

async function callByokChat(provider: Provider, system: string, user: string, signal?: AbortSignal): Promise<string> {
  if (!provider.key.trim() && provider.name !== 'Ollama') {
    throw new Error('Add a free Groq, Gemini Free, or OpenRouter key in BYOK Settings first.')
  }
  const base = CHAT_BASES[provider.name] || provider.endpoint.replace(/\/$/, '')
  if (!base) throw new Error('Select Groq, Gemini, OpenRouter, or OpenAI in BYOK Settings.')
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(provider.key ? { Authorization: `Bearer ${provider.key.trim()}` } : {}),
    },
    body: JSON.stringify({
      model: provider.model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  })
  if (!res.ok) throw new Error(`Provider returned HTTP ${res.status}. Check your API key and model.`)
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return data.choices?.[0]?.message?.content?.trim() || ''
}

// AI Video Translator (Captions + Time-Matched Script for Groq Orpheus Audio Dubbing — NO AI Lip-Sync)
export async function translateWordsByok(
  words: Word[],
  targetLang: string,
  provider: Provider,
  signal?: AbortSignal,
): Promise<{ words: Word[]; fullText: string }> {
  if (!words.length) throw new Error('Generate or import captions first so Qlipix can translate them.')
  const langLabel = languages[targetLang] || targetLang
  const joined = words.map((w) => w.text).join(' ')
  const raw = await callByokChat(
    provider,
    `Translate the transcript cleanly into ${langLabel}. Keep phrasing concise so spoken timing matches the original clip length. Return ONLY the translated text without quotes or notes.`,
    joined,
    signal,
  )
  const tokens = raw.split(/\s+/).filter(Boolean)
  if (!tokens.length) throw new Error('Translation returned empty text.')
  const totalStart = words[0].start
  const totalEnd = words[words.length - 1].end
  const span = Math.max(0.5, totalEnd - totalStart)
  const translatedWords: Word[] = tokens.map((text, idx) => ({
    text,
    start: Number((totalStart + (idx / tokens.length) * span).toFixed(3)),
    end: Number((totalStart + ((idx + 1) / tokens.length) * span).toFixed(3)),
  }))
  return { words: translatedWords, fullText: tokens.join(' ') }
}

export type ScriptScene = {
  index: number
  narration: string
  brollQuery: string
  durationSec: number
}

// Script-to-Video Assembly (Free BYOK LLM or Smart Local Storyboard -> Timed Words + Clips)
export async function assembleScriptStoryboard(
  topicOrScript: string,
  totalDuration: number,
  provider?: Provider,
  signal?: AbortSignal,
): Promise<{ scenes: ScriptScene[]; words: Word[]; narrationText: string }> {
  const clean = topicOrScript.trim()
  if (!clean) throw new Error('Enter a topic or paste a script to assemble.')

  let scenes: ScriptScene[] = []
  if (provider && (provider.key.trim() || provider.name === 'Ollama')) {
    try {
      const reply = await callByokChat(
        provider,
        `Break the user's video idea/script into 3 to 5 punchy scenes totaling ~${Math.round(totalDuration)} seconds. Return ONLY a JSON array of objects: [{"narration":"...","brollQuery":"...","durationSec":5}].`,
        clean,
        signal,
      )
      const jsonMatch = reply.match(/\[[\s\S]*\]/)
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Partial<ScriptScene>[]
        scenes = parsed
          .filter((s) => s.narration)
          .slice(0, 6)
          .map((s, idx) => ({
            index: idx + 1,
            narration: String(s.narration).trim(),
            brollQuery: String(s.brollQuery || 'cinematic abstract').trim(),
            durationSec: clamp(Number(s.durationSec) || 5, 2, 15),
          }))
      }
    } catch {
      /* fallback cleanly to local storyboard split below */
    }
  }

  if (!scenes.length) {
    const sentences = clean
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const parts = sentences.length >= 2 ? sentences.slice(0, 6) : [
      `${clean} — here is what matters most.`,
      `First, focus on the core visual story and pacing.`,
      `Next, layer clean captions and cinematic color grading.`,
      `Export crisp 4K video straight from your browser.`,
    ]
    const perScene = Math.max(2, totalDuration / parts.length)
    scenes = parts.map((line, idx) => ({
      index: idx + 1,
      narration: line,
      brollQuery: line.split(/\s+/).slice(0, 3).join(' '),
      durationSec: Number(perScene.toFixed(1)),
    }))
  }

  const narrationText = scenes.map((s) => s.narration).join(' ')
  const tokens = narrationText.split(/\s+/).filter(Boolean)
  const span = Math.max(2, totalDuration)
  const words: Word[] = tokens.map((text, idx) => ({
    text,
    start: Number(((idx / tokens.length) * span).toFixed(3)),
    end: Number((((idx + 1) / tokens.length) * span).toFixed(3)),
  }))

  return { scenes, words, narrationText }
}
