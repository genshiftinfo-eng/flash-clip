// Optional Paid-BYOK Generative Adapter (Isolated from Free Local / Free BYOK Tier)
// Supports user-supplied Fal.ai, Replicate, Paid Gemini, or HeyGen keys for:
// 1. Text-to-Video & Image-to-Video
// 2. AI Avatars
// 3. AI Stickers & Image Generator (Free tier uses the 60 bundled MIT animated SVG stickers)

export type PaidProviderId = 'fal' | 'replicate' | 'paid-gemini' | 'heygen'

export type PaidGenerativeKeys = {
  fal: string
  replicate: string
  paidGemini: string
  heygen: string
}

const STORAGE_KEY = 'qlipix-paid-byok-keys'

export function loadPaidKeys(): PaidGenerativeKeys {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (!raw) return { fal: '', replicate: '', paidGemini: '', heygen: '' }
    const parsed = JSON.parse(raw) as Partial<PaidGenerativeKeys>
    return {
      fal: parsed.fal || '',
      replicate: parsed.replicate || '',
      paidGemini: parsed.paidGemini || '',
      heygen: parsed.heygen || '',
    }
  } catch {
    return { fal: '', replicate: '', paidGemini: '', heygen: '' }
  }
}

export function savePaidKeys(keys: PaidGenerativeKeys) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(keys))
    }
  } catch {
    /* ignore restricted storage */
  }
}

export type PaidJobRequest = {
  kind: 'text-to-video' | 'image-to-video' | 'ai-avatar' | 'ai-sticker'
  provider: PaidProviderId
  prompt: string
  imageUrl?: string
  avatarId?: string
}

export type PaidJobResult = {
  status: 'completed' | 'queued'
  provider: PaidProviderId
  outputUrl?: string
  requestId?: string
  message: string
}

export async function runPaidByokJob(
  req: PaidJobRequest,
  keys: PaidGenerativeKeys,
  signal?: AbortSignal,
): Promise<PaidJobResult> {
  const prompt = req.prompt.trim()
  if (!prompt) throw new Error('Enter a prompt first.')

  if (req.provider === 'fal') {
    if (!keys.fal.trim()) {
      throw new Error('Add a Paid Fal.ai API key under Paid Generative Keys to run this model.')
    }
    const endpoint =
      req.kind === 'ai-sticker'
        ? 'https://fal.run/fal-ai/flux/schnell'
        : req.kind === 'image-to-video'
          ? 'https://fal.run/fal-ai/kling-video/v1.6/standard/image-to-video'
          : 'https://fal.run/fal-ai/kling-video/v1.6/standard/text-to-video'
    const res = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Key ${keys.fal.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        ...(req.imageUrl ? { image_url: req.imageUrl } : {}),
      }),
    })
    if (!res.ok) throw new Error(`Fal.ai returned HTTP ${res.status}. Verify your key and credits.`)
    const data = (await res.json()) as { video?: { url?: string }; images?: { url?: string }[]; request_id?: string }
    const url = data.video?.url || data.images?.[0]?.url
    return {
      status: url ? 'completed' : 'queued',
      provider: 'fal',
      outputUrl: url,
      requestId: data.request_id,
      message: url ? 'Generated asset ready.' : 'Submitted to Fal.ai queue.',
    }
  }

  if (req.provider === 'heygen') {
    if (!keys.heygen.trim()) {
      throw new Error('Add a Paid HeyGen API key under Paid Generative Keys to generate AI Avatars.')
    }
    const res = await fetch('https://api.heygen.com/v2/video/generate', {
      method: 'POST',
      signal,
      headers: {
        'X-Api-Key': keys.heygen.trim(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        video_inputs: [
          {
            character: { type: 'avatar', avatar_id: req.avatarId || 'Angela-inblackskirt-20220820' },
            voice: { type: 'text', input_text: prompt },
          },
        ],
      }),
    })
    if (!res.ok) throw new Error(`HeyGen returned HTTP ${res.status}. Verify your Paid HeyGen key.`)
    const data = (await res.json()) as { data?: { video_id?: string } }
    return {
      status: 'queued',
      provider: 'heygen',
      requestId: data.data?.video_id,
      message: 'HeyGen avatar render queued.',
    }
  }

  if (req.provider === 'paid-gemini') {
    if (!keys.paidGemini.trim()) {
      throw new Error('Add a Paid Gemini (Veo / Imagen) API key under Paid Generative Keys.')
    }
    const model = req.kind === 'ai-sticker' ? 'imagen-3.0-generate-002' : 'veo-2.0-generate-001'
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${encodeURIComponent(keys.paidGemini.trim())}`,
      {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instances: [{ prompt }] }),
      },
    )
    if (!res.ok) throw new Error(`Paid Gemini returned HTTP ${res.status}. Check billing & model access.`)
    const data = (await res.json()) as { predictions?: { bytesBase64Encoded?: string }[] }
    const b64 = data.predictions?.[0]?.bytesBase64Encoded
    return {
      status: b64 ? 'completed' : 'queued',
      provider: 'paid-gemini',
      outputUrl: b64 ? `data:image/png;base64,${b64}` : undefined,
      message: b64 ? 'Generated image ready.' : 'Submitted to Paid Gemini.',
    }
  }

  if (!keys.replicate.trim()) {
    throw new Error('Add a Paid Replicate API token under Paid Generative Keys.')
  }
  const res = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${keys.replicate.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      version: req.kind === 'ai-sticker' ? 'black-forest-labs/flux-schnell' : 'minimax/video-01',
      input: { prompt, ...(req.imageUrl ? { first_frame_image: req.imageUrl } : {}) },
    }),
  })
  if (!res.ok) throw new Error(`Replicate returned HTTP ${res.status}. Check your API token and billing.`)
  const data = (await res.json()) as { id?: string }
  return {
    status: 'queued',
    provider: 'replicate',
    requestId: data.id,
    message: 'Replicate prediction queued.',
  }
}
