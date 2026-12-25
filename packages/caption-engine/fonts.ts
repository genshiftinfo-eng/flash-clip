export interface CaptionFontFaceDescriptor {
  family: string
  file: string
  weight?: string
  style?: 'normal' | 'italic'
}

/**
 * Authentic commercial-free SIL Open Font License font faces shared identically
 * between browser `document.fonts` and WebCodecs Worker `self.fonts` OffscreenCanvas export.
 */
export const CAPTION_FONT_FACES: readonly CaptionFontFaceDescriptor[] = [
  // Editorial Serifs
  { family: 'Instrument Serif', file: 'InstrumentSerif.woff2', weight: '400', style: 'normal' },
  { family: 'Instrument Serif', file: 'InstrumentSerifItalic.woff2', weight: '400', style: 'italic' },
  { family: 'Playfair Display', file: 'Playfair.woff2', weight: '400 900', style: 'normal' },
  { family: 'Playfair Display', file: 'PlayfairItalic.woff2', weight: '400 900', style: 'italic' },
  { family: 'Newsreader', file: 'Newsreader.woff2', weight: '400 800', style: 'normal' },
  { family: 'Newsreader', file: 'NewsreaderItalic.woff2', weight: '400 800', style: 'italic' },

  // High-Craft Grotesques
  { family: 'Bricolage Grotesque', file: 'BricolageMedium.woff2', weight: '500', style: 'normal' },
  { family: 'Bricolage Grotesque', file: 'BricolageExtraBold.woff2', weight: '700 800', style: 'normal' },
  { family: 'Syne', file: 'SyneBold.woff2', weight: '700', style: 'normal' },
  { family: 'Syne', file: 'Syne.woff2', weight: '800', style: 'normal' },
  { family: 'Plus Jakarta Sans', file: 'PlusJakartaMedium.woff2', weight: '500', style: 'normal' },
  { family: 'Plus Jakarta Sans', file: 'PlusJakarta.woff2', weight: '700 800', style: 'normal' },
  { family: 'Space Grotesk', file: 'SpaceGroteskMedium.woff2', weight: '500', style: 'normal' },
  { family: 'Space Grotesk', file: 'SpaceGrotesk.woff2', weight: '700', style: 'normal' },

  // Display / Condensed / Street
  { family: 'Anton', file: 'Anton.woff2', weight: '400', style: 'normal' },
  { family: 'Bebas Neue', file: 'BebasNeue.woff2', weight: '400', style: 'normal' },
  { family: 'Oswald', file: 'Oswald.woff2', weight: '700', style: 'normal' },
  { family: 'Rubik Mono One', file: 'RubikMonoOne.woff2', weight: '400', style: 'normal' },
  { family: 'Chakra Petch', file: 'ChakraPetch.woff2', weight: '700', style: 'normal' },

  // Technical Monospace
  { family: 'JetBrains Mono', file: 'Mono.woff2', weight: '100 800', style: 'normal' },

  // Legacy & multilingual runtime faces preserved for classic presets
  { family: 'Mono', file: 'Mono.woff2', weight: '100 800', style: 'normal' },
  { family: 'Playfair', file: 'Playfair.woff2', weight: '400 900', style: 'normal' },
  { family: 'Condensed', file: 'Condensed.woff2', weight: '800', style: 'normal' },
  { family: 'BebasNeue', file: 'BebasNeue.woff2', weight: '400', style: 'normal' },
  { family: 'SpaceGrotesk', file: 'SpaceGrotesk.woff2', weight: '700', style: 'normal' },
  { family: 'PlusJakarta', file: 'PlusJakarta.woff2', weight: '800', style: 'normal' },
  { family: 'DMSerif', file: 'DMSerif.woff2', weight: '400', style: 'normal' },
  { family: 'Nastaliq', file: 'Nastaliq.woff2', weight: '400 700', style: 'normal' },
  { family: 'Bengali', file: 'Bengali.woff2', weight: '100 900', style: 'normal' },
  { family: 'Devanagari', file: 'Devanagari.woff2', weight: '100 900', style: 'normal' },
]

const loadedSets = new WeakMap<FontFaceSet, Promise<void>>()

/**
 * Preloads all bundled SIL OFL caption fonts into `document.fonts` or Worker `self.fonts`.
 * Deduplicated per FontFaceSet so preview and WebCodecs export render identical glyphs.
 */
export function loadAllCaptionFonts(
  fontSet: FontFaceSet | undefined,
  runtimeBase = '/runtime/',
): Promise<void> {
  if (!fontSet || typeof FontFace === 'undefined') return Promise.resolve()
  const existing = loadedSets.get(fontSet)
  if (existing) return existing

  const base = runtimeBase.endsWith('/') ? runtimeBase : `${runtimeBase}/`
  const promise = Promise.all(
    CAPTION_FONT_FACES.map(async (desc) => {
      try {
        const face = new FontFace(desc.family, `url(${base}${desc.file})`, {
          weight: desc.weight ?? '400',
          style: desc.style ?? 'normal',
        })
        const loaded = await face.load()
        fontSet.add(loaded)
      } catch {
        /* ignore offline or unavailable optional face */
      }
    }),
  ).then(() => undefined)

  loadedSets.set(fontSet, promise)
  return promise
}
