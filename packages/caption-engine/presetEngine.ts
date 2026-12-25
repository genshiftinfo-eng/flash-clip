import type { Edit, OcclusionMode } from '../shared/model'

export type LayoutEngineId =
  | 'karaoke-2line'
  | 'focal-pop'
  | 'editorial-cinema'
  | 'two-tier-punch'
  | 'ig-story-gooey'
  | 'spatial-4corner'
  | 'swiss-bento'
  | 'vocal-behind-subject'

export type ActiveWordShaderId =
  | 'sliding-pill'
  | 'spring-scale-accent'
  | 'karaoke-gradient-wipe'
  | 'frosted-blur-focus'
  | 'hand-drawn-svg-underline'

export type SurfaceMaterialId =
  | 'frosted-glass-specular'
  | 'gooey-merged-pill'
  | 'brutalist-hard-card'
  | 'double-sticker-stroke'
  | 'blend-difference'

export type PresetCategory =
  | 'Editorial'
  | 'Kinetic'
  | 'Brutalist'
  | 'Cinema'
  | 'Social'
  | 'Swiss'
  | 'Street'
  | 'Spatial'

export type TypographyPairSpec = {
  id: string
  label: string
  primaryFont: string
  primaryWeight: number
  primaryStyle: 'normal' | 'italic'
  connectorFont: string
  connectorWeight: number
  heroFont: string
  heroWeight: number
  heroStyle: 'normal' | 'italic'
  trackingEm: number
  heroTrackingEm: number
  textTransform: 'none' | 'uppercase' | 'lowercase' | 'hero-upper'
}

export type ShadowLayer = {
  x: number
  y: number
  blur: number
  color: string
}

export type StudioPaletteSpec = {
  id: string
  label: string
  primaryText: string
  inactiveText: string
  heroAccent: string
  pillSurface: string
  pillText: string
  strokeOuter: string
  strokeInner: string
  shadowStack: {
    structural: ShadowLayer
    ambient: ShadowLayer
  }
}

export type CaptionPresetConfig = {
  id: string
  name: string
  category: PresetCategory
  flagship: boolean
  layoutEngine: LayoutEngineId
  activeWordShader: ActiveWordShaderId
  typographyPair: TypographyPairSpec
  surfaceMaterial: SurfaceMaterialId
  palette: StudioPaletteSpec
  occlusionMode?: OcclusionMode
}

const DEFAULT_SHADOW_STACK = {
  structural: { x: 0, y: 3, blur: 0, color: 'rgba(0, 0, 0, 0.9)' },
  ambient: { x: 0, y: 14, blur: 28, color: 'rgba(0, 0, 0, 0.45)' },
} as const

/**
 * Curated Commercial-Free SIL OFL Typography Pairs.
 * Zero Arial, Helvetica, Impact, Comic Sans, Roboto, or Inter.
 */
export const TYPOGRAPHY_PAIRS: Record<string, TypographyPairSpec> = {
  jakartaInstrument: {
    id: 'jakartaInstrument',
    label: 'Plus Jakarta × Instrument Serif',
    primaryFont: 'Plus Jakarta Sans',
    primaryWeight: 800,
    primaryStyle: 'normal',
    connectorFont: 'Plus Jakarta Sans',
    connectorWeight: 500,
    heroFont: 'Instrument Serif',
    heroWeight: 400,
    heroStyle: 'italic',
    trackingEm: -0.03,
    heroTrackingEm: -0.015,
    textTransform: 'none',
  },
  bricolagePlayfair: {
    id: 'bricolagePlayfair',
    label: 'Bricolage × Playfair Italic',
    primaryFont: 'Bricolage Grotesque',
    primaryWeight: 800,
    primaryStyle: 'normal',
    connectorFont: 'Bricolage Grotesque',
    connectorWeight: 500,
    heroFont: 'Playfair Display',
    heroWeight: 900,
    heroStyle: 'italic',
    trackingEm: -0.03,
    heroTrackingEm: -0.02,
    textTransform: 'none',
  },
  syneNewsreader: {
    id: 'syneNewsreader',
    label: 'Syne × Newsreader Italic',
    primaryFont: 'Syne',
    primaryWeight: 800,
    primaryStyle: 'normal',
    connectorFont: 'Plus Jakarta Sans',
    connectorWeight: 500,
    heroFont: 'Newsreader',
    heroWeight: 700,
    heroStyle: 'italic',
    trackingEm: -0.03,
    heroTrackingEm: -0.01,
    textTransform: 'none',
  },
  spaceInstrument: {
    id: 'spaceInstrument',
    label: 'Space Grotesk × Instrument Serif',
    primaryFont: 'Space Grotesk',
    primaryWeight: 700,
    primaryStyle: 'normal',
    connectorFont: 'Space Grotesk',
    connectorWeight: 500,
    heroFont: 'Instrument Serif',
    heroWeight: 400,
    heroStyle: 'italic',
    trackingEm: -0.025,
    heroTrackingEm: -0.01,
    textTransform: 'none',
  },
  antonJakarta: {
    id: 'antonJakarta',
    label: 'Anton Display × Jakarta',
    primaryFont: 'Anton',
    primaryWeight: 400,
    primaryStyle: 'normal',
    connectorFont: 'Plus Jakarta Sans',
    connectorWeight: 500,
    heroFont: 'Anton',
    heroWeight: 400,
    heroStyle: 'normal',
    trackingEm: -0.01,
    heroTrackingEm: 0.01,
    textTransform: 'uppercase',
  },
  bebasInstrument: {
    id: 'bebasInstrument',
    label: 'Bebas Neue × Instrument Italic',
    primaryFont: 'Bebas Neue',
    primaryWeight: 400,
    primaryStyle: 'normal',
    connectorFont: 'Space Grotesk',
    connectorWeight: 500,
    heroFont: 'Instrument Serif',
    heroWeight: 400,
    heroStyle: 'italic',
    trackingEm: 0.02,
    heroTrackingEm: -0.01,
    textTransform: 'uppercase',
  },
  oswaldPlayfair: {
    id: 'oswaldPlayfair',
    label: 'Oswald × Playfair Black',
    primaryFont: 'Oswald',
    primaryWeight: 700,
    primaryStyle: 'normal',
    connectorFont: 'Bricolage Grotesque',
    connectorWeight: 500,
    heroFont: 'Playfair Display',
    heroWeight: 900,
    heroStyle: 'italic',
    trackingEm: -0.015,
    heroTrackingEm: -0.02,
    textTransform: 'hero-upper',
  },
  rubikBricolage: {
    id: 'rubikBricolage',
    label: 'Bricolage × Rubik Mono One',
    primaryFont: 'Bricolage Grotesque',
    primaryWeight: 800,
    primaryStyle: 'normal',
    connectorFont: 'Bricolage Grotesque',
    connectorWeight: 500,
    heroFont: 'Rubik Mono One',
    heroWeight: 400,
    heroStyle: 'normal',
    trackingEm: -0.03,
    heroTrackingEm: 0.04,
    textTransform: 'hero-upper',
  },
  chakraMono: {
    id: 'chakraMono',
    label: 'Chakra Petch × JetBrains Mono',
    primaryFont: 'Chakra Petch',
    primaryWeight: 700,
    primaryStyle: 'normal',
    connectorFont: 'Space Grotesk',
    connectorWeight: 500,
    heroFont: 'JetBrains Mono',
    heroWeight: 700,
    heroStyle: 'normal',
    trackingEm: -0.01,
    heroTrackingEm: 0.06,
    textTransform: 'uppercase',
  },
  jetbrainsInstrument: {
    id: 'jetbrainsInstrument',
    label: 'JetBrains Mono × Instrument Serif',
    primaryFont: 'JetBrains Mono',
    primaryWeight: 700,
    primaryStyle: 'normal',
    connectorFont: 'JetBrains Mono',
    connectorWeight: 500,
    heroFont: 'Instrument Serif',
    heroWeight: 400,
    heroStyle: 'italic',
    trackingEm: 0.06,
    heroTrackingEm: -0.01,
    textTransform: 'none',
  },
  newsreaderBricolage: {
    id: 'newsreaderBricolage',
    label: 'Newsreader × Bricolage 800',
    primaryFont: 'Newsreader',
    primaryWeight: 700,
    primaryStyle: 'normal',
    connectorFont: 'Plus Jakarta Sans',
    connectorWeight: 500,
    heroFont: 'Bricolage Grotesque',
    heroWeight: 800,
    heroStyle: 'normal',
    trackingEm: -0.015,
    heroTrackingEm: -0.03,
    textTransform: 'none',
  },
  playfairSyne: {
    id: 'playfairSyne',
    label: 'Playfair Display × Syne 800',
    primaryFont: 'Playfair Display',
    primaryWeight: 900,
    primaryStyle: 'italic',
    connectorFont: 'Plus Jakarta Sans',
    connectorWeight: 500,
    heroFont: 'Syne',
    heroWeight: 800,
    heroStyle: 'normal',
    trackingEm: -0.02,
    heroTrackingEm: -0.03,
    textTransform: 'none',
  },
}

/**
 * Curated Studio Colorways — strictly bans raw RGB primaries (#FF0000, #00FF00, #0000FF, #FFFF00).
 */
export const STUDIO_PALETTES: Record<string, StudioPaletteSpec> = {
  acidObsidian: {
    id: 'acidObsidian',
    label: 'Acid Chartreuse',
    primaryText: '#F4F0EA',
    inactiveText: 'rgba(244, 240, 234, 0.56)',
    heroAccent: '#D4FF00',
    pillSurface: 'rgba(14, 14, 18, 0.72)',
    pillText: '#111215',
    strokeOuter: '#0B0C0F',
    strokeInner: '#F4F0EA',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  cyberObsidian: {
    id: 'cyberObsidian',
    label: 'Cyber Cyan',
    primaryText: '#F3F6FA',
    inactiveText: 'rgba(243, 246, 250, 0.54)',
    heroAccent: '#00F0FF',
    pillSurface: 'rgba(14, 14, 18, 0.72)',
    pillText: '#0A0D12',
    strokeOuter: '#070A0F',
    strokeInner: '#E4F9FF',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  editorialOat: {
    id: 'editorialOat',
    label: 'Editorial Oat',
    primaryText: '#F4F0EA',
    inactiveText: 'rgba(244, 240, 234, 0.58)',
    heroAccent: '#E8C88B',
    pillSurface: 'rgba(18, 17, 15, 0.76)',
    pillText: '#141311',
    strokeOuter: '#12100E',
    strokeInner: '#F4F0EA',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  vermilionPunch: {
    id: 'vermilionPunch',
    label: 'Vermilion Punch',
    primaryText: '#F8F6F2',
    inactiveText: 'rgba(248, 246, 242, 0.54)',
    heroAccent: '#FF3B1D',
    pillSurface: 'rgba(14, 14, 18, 0.74)',
    pillText: '#FFFFFF',
    strokeOuter: '#0D0C0E',
    strokeInner: '#F8F6F2',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  paperInk: {
    id: 'paperInk',
    label: 'Gallery Paper',
    primaryText: '#141518',
    inactiveText: 'rgba(20, 21, 24, 0.48)',
    heroAccent: '#FF3B1D',
    pillSurface: '#F4F0EA',
    pillText: '#F4F0EA',
    strokeOuter: '#141518',
    strokeInner: '#F4F0EA',
    shadowStack: {
      structural: { x: 0, y: 3, blur: 0, color: 'rgba(14, 14, 18, 0.88)' },
      ambient: { x: 0, y: 14, blur: 28, color: 'rgba(0, 0, 0, 0.35)' },
    },
  },
  cobaltChalk: {
    id: 'cobaltChalk',
    label: 'Cobalt Studio',
    primaryText: '#F4F6FA',
    inactiveText: 'rgba(244, 246, 250, 0.54)',
    heroAccent: '#4C8BFF',
    pillSurface: 'rgba(12, 16, 26, 0.76)',
    pillText: '#FFFFFF',
    strokeOuter: '#090D16',
    strokeInner: '#DCE8FF',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  signalMint: {
    id: 'signalMint',
    label: 'Signal Mint',
    primaryText: '#F2F7F4',
    inactiveText: 'rgba(242, 247, 244, 0.54)',
    heroAccent: '#5CF2A7',
    pillSurface: 'rgba(12, 18, 16, 0.74)',
    pillText: '#09110D',
    strokeOuter: '#080E0B',
    strokeInner: '#E7FFF2',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  amberFoil: {
    id: 'amberFoil',
    label: 'Amber Foil',
    primaryText: '#FAF5EC',
    inactiveText: 'rgba(250, 245, 236, 0.54)',
    heroAccent: '#FFB545',
    pillSurface: 'rgba(18, 14, 10, 0.76)',
    pillText: '#140F08',
    strokeOuter: '#120D08',
    strokeInner: '#FFF4DE',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  roseEditorial: {
    id: 'roseEditorial',
    label: 'Velvet Rose',
    primaryText: '#FAF2F4',
    inactiveText: 'rgba(250, 242, 244, 0.54)',
    heroAccent: '#FF5C8A',
    pillSurface: 'rgba(18, 12, 16, 0.75)',
    pillText: '#FFFFFF',
    strokeOuter: '#120B0F',
    strokeInner: '#FFE4EC',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  irisGlass: {
    id: 'irisGlass',
    label: 'Iris Specular',
    primaryText: '#F5F3FA',
    inactiveText: 'rgba(245, 243, 250, 0.54)',
    heroAccent: '#B59BFF',
    pillSurface: 'rgba(15, 13, 22, 0.74)',
    pillText: '#0D0B14',
    strokeOuter: '#0B0912',
    strokeInner: '#EDE8FF',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  monochromeChalk: {
    id: 'monochromeChalk',
    label: 'Cinema Chalk',
    primaryText: '#F4F0EA',
    inactiveText: 'rgba(244, 240, 234, 0.52)',
    heroAccent: '#FFFFFF',
    pillSurface: 'rgba(14, 14, 18, 0.72)',
    pillText: '#111215',
    strokeOuter: '#0A0B0E',
    strokeInner: '#F4F0EA',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
  tangerinePress: {
    id: 'tangerinePress',
    label: 'Tangerine Press',
    primaryText: '#F6F3EE',
    inactiveText: 'rgba(246, 243, 238, 0.54)',
    heroAccent: '#FF7A2F',
    pillSurface: 'rgba(16, 13, 12, 0.76)',
    pillText: '#120E0B',
    strokeOuter: '#0F0C0A',
    strokeInner: '#FFF1E7',
    shadowStack: DEFAULT_SHADOW_STACK,
  },
}

export const CURATED_ACCENT_SWATCHES = [
  { label: 'Acid Chartreuse', value: '#D4FF00' },
  { label: 'Cyber Cyan', value: '#00F0FF' },
  { label: 'Editorial Oat', value: '#F4F0EA' },
  { label: 'Vermilion Punch', value: '#FF3B1D' },
  { label: 'Amber Foil', value: '#FFB545' },
  { label: 'Signal Mint', value: '#5CF2A7' },
  { label: 'Velvet Rose', value: '#FF5C8A' },
  { label: 'Iris Specular', value: '#B59BFF' },
] as const

type FlagshipSeed = {
  id: string
  name: string
  category: PresetCategory
  layoutEngine: LayoutEngineId
  activeWordShader: ActiveWordShaderId
  typography: keyof typeof TYPOGRAPHY_PAIRS
  surfaceMaterial: SurfaceMaterialId
  palette: keyof typeof STUDIO_PALETTES
}

const FLAGSHIP_SEEDS: readonly FlagshipSeed[] = [
  // 1–6: Editorial & Magazine
  {
    id: 'vogue-editorial-cut',
    name: 'Vogue Editorial Cut',
    category: 'Editorial',
    layoutEngine: 'two-tier-punch',
    activeWordShader: 'spring-scale-accent',
    typography: 'jakartaInstrument',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'editorialOat',
  },
  {
    id: 'oat-magazine-underline',
    name: 'Oat Magazine Stroke',
    category: 'Editorial',
    layoutEngine: 'editorial-cinema',
    activeWordShader: 'hand-drawn-svg-underline',
    typography: 'bricolagePlayfair',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'editorialOat',
  },
  {
    id: 'monocle-essay-focus',
    name: 'Monocle Essay Focus',
    category: 'Editorial',
    layoutEngine: 'editorial-cinema',
    activeWordShader: 'frosted-blur-focus',
    typography: 'newsreaderBricolage',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'monochromeChalk',
  },
  {
    id: 'syne-serif-contrast',
    name: 'Syne Serif Contrast',
    category: 'Editorial',
    layoutEngine: 'two-tier-punch',
    activeWordShader: 'karaoke-gradient-wipe',
    typography: 'syneNewsreader',
    surfaceMaterial: 'double-sticker-stroke',
    palette: 'amberFoil',
  },
  {
    id: 'velvet-italic-pull',
    name: 'Velvet Italic Pull',
    category: 'Editorial',
    layoutEngine: 'karaoke-2line',
    activeWordShader: 'hand-drawn-svg-underline',
    typography: 'playfairSyne',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'roseEditorial',
  },
  {
    id: 'gallery-paper-quote',
    name: 'Gallery Paper Quote',
    category: 'Editorial',
    layoutEngine: 'editorial-cinema',
    activeWordShader: 'sliding-pill',
    typography: 'spaceInstrument',
    surfaceMaterial: 'brutalist-hard-card',
    palette: 'paperInk',
  },

  // 7–12: Kinetic & High-Retention
  {
    id: 'acid-zine-pop',
    name: 'Acid Zine Pop',
    category: 'Kinetic',
    layoutEngine: 'focal-pop',
    activeWordShader: 'spring-scale-accent',
    typography: 'bricolagePlayfair',
    surfaceMaterial: 'double-sticker-stroke',
    palette: 'acidObsidian',
  },
  {
    id: 'obsidian-sliding-pill',
    name: 'Obsidian Sliding Pill',
    category: 'Kinetic',
    layoutEngine: 'karaoke-2line',
    activeWordShader: 'sliding-pill',
    typography: 'jakartaInstrument',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'acidObsidian',
  },
  {
    id: 'cyber-gradient-sweep',
    name: 'Cyber Gradient Sweep',
    category: 'Kinetic',
    layoutEngine: 'karaoke-2line',
    activeWordShader: 'karaoke-gradient-wipe',
    typography: 'spaceInstrument',
    surfaceMaterial: 'double-sticker-stroke',
    palette: 'cyberObsidian',
  },
  {
    id: 'mint-harmonic-punch',
    name: 'Mint Harmonic Punch',
    category: 'Kinetic',
    layoutEngine: 'two-tier-punch',
    activeWordShader: 'spring-scale-accent',
    typography: 'jakartaInstrument',
    surfaceMaterial: 'double-sticker-stroke',
    palette: 'signalMint',
  },
  {
    id: 'vermilion-reel-pop',
    name: 'Vermilion Reel Pop',
    category: 'Kinetic',
    layoutEngine: 'focal-pop',
    activeWordShader: 'spring-scale-accent',
    typography: 'antonJakarta',
    surfaceMaterial: 'double-sticker-stroke',
    palette: 'vermilionPunch',
  },
  {
    id: 'iris-focus-rack',
    name: 'Iris Focus Rack',
    category: 'Kinetic',
    layoutEngine: 'karaoke-2line',
    activeWordShader: 'frosted-blur-focus',
    typography: 'bricolagePlayfair',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'irisGlass',
  },

  // 13–17: Social & IG Story Gooey
  {
    id: 'ig-gooey-obsidian',
    name: 'Story Gooey Obsidian',
    category: 'Social',
    layoutEngine: 'ig-story-gooey',
    activeWordShader: 'spring-scale-accent',
    typography: 'jakartaInstrument',
    surfaceMaterial: 'gooey-merged-pill',
    palette: 'acidObsidian',
  },
  {
    id: 'ig-gooey-oat',
    name: 'Story Gooey Paper',
    category: 'Social',
    layoutEngine: 'ig-story-gooey',
    activeWordShader: 'hand-drawn-svg-underline',
    typography: 'bricolagePlayfair',
    surfaceMaterial: 'gooey-merged-pill',
    palette: 'paperInk',
  },
  {
    id: 'ig-gooey-cobalt',
    name: 'Story Gooey Cobalt',
    category: 'Social',
    layoutEngine: 'ig-story-gooey',
    activeWordShader: 'sliding-pill',
    typography: 'spaceInstrument',
    surfaceMaterial: 'gooey-merged-pill',
    palette: 'cobaltChalk',
  },
  {
    id: 'ig-gooey-rose',
    name: 'Story Gooey Velvet',
    category: 'Social',
    layoutEngine: 'ig-story-gooey',
    activeWordShader: 'karaoke-gradient-wipe',
    typography: 'syneNewsreader',
    surfaceMaterial: 'gooey-merged-pill',
    palette: 'roseEditorial',
  },
  {
    id: 'ig-gooey-amber',
    name: 'Story Gooey Amber',
    category: 'Social',
    layoutEngine: 'ig-story-gooey',
    activeWordShader: 'spring-scale-accent',
    typography: 'oswaldPlayfair',
    surfaceMaterial: 'gooey-merged-pill',
    palette: 'amberFoil',
  },

  // 18–22: Brutalist & Print Zine
  {
    id: 'brutalist-issue-01',
    name: 'Brutalist Issue 01',
    category: 'Brutalist',
    layoutEngine: 'two-tier-punch',
    activeWordShader: 'sliding-pill',
    typography: 'rubikBricolage',
    surfaceMaterial: 'brutalist-hard-card',
    palette: 'acidObsidian',
  },
  {
    id: 'vermilion-print-card',
    name: 'Vermilion Print Card',
    category: 'Brutalist',
    layoutEngine: 'karaoke-2line',
    activeWordShader: 'spring-scale-accent',
    typography: 'antonJakarta',
    surfaceMaterial: 'brutalist-hard-card',
    palette: 'vermilionPunch',
  },
  {
    id: 'rubik-tape-slab',
    name: 'Rubik Tape Slab',
    category: 'Brutalist',
    layoutEngine: 'focal-pop',
    activeWordShader: 'sliding-pill',
    typography: 'rubikBricolage',
    surfaceMaterial: 'brutalist-hard-card',
    palette: 'paperInk',
  },
  {
    id: 'tangerine-press-cut',
    name: 'Tangerine Press Cut',
    category: 'Brutalist',
    layoutEngine: 'two-tier-punch',
    activeWordShader: 'hand-drawn-svg-underline',
    typography: 'oswaldPlayfair',
    surfaceMaterial: 'brutalist-hard-card',
    palette: 'tangerinePress',
  },
  {
    id: 'difference-zine-invert',
    name: 'Difference Invert Cut',
    category: 'Brutalist',
    layoutEngine: 'focal-pop',
    activeWordShader: 'spring-scale-accent',
    typography: 'syneNewsreader',
    surfaceMaterial: 'blend-difference',
    palette: 'monochromeChalk',
  },

  // 23–26: Swiss & Technical Bento
  {
    id: 'swiss-bento-grid',
    name: 'Swiss Bento 04',
    category: 'Swiss',
    layoutEngine: 'swiss-bento',
    activeWordShader: 'sliding-pill',
    typography: 'jetbrainsInstrument',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'editorialOat',
  },
  {
    id: 'chakra-telemetry-hud',
    name: 'Chakra Telemetry HUD',
    category: 'Swiss',
    layoutEngine: 'swiss-bento',
    activeWordShader: 'karaoke-gradient-wipe',
    typography: 'chakraMono',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'cyberObsidian',
  },
  {
    id: 'zurich-paper-bento',
    name: 'Zurich Paper Bento',
    category: 'Swiss',
    layoutEngine: 'swiss-bento',
    activeWordShader: 'hand-drawn-svg-underline',
    typography: 'spaceInstrument',
    surfaceMaterial: 'brutalist-hard-card',
    palette: 'paperInk',
  },
  {
    id: 'mono-dispatch-mint',
    name: 'Mono Dispatch Mint',
    category: 'Swiss',
    layoutEngine: 'swiss-bento',
    activeWordShader: 'frosted-blur-focus',
    typography: 'jetbrainsInstrument',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'signalMint',
  },

  // 27–30: Cinema & Vocal Behind Subject
  {
    id: 'chiaroscuro-behind',
    name: 'Chiaroscuro Behind',
    category: 'Cinema',
    layoutEngine: 'vocal-behind-subject',
    activeWordShader: 'frosted-blur-focus',
    typography: 'bebasInstrument',
    surfaceMaterial: 'double-sticker-stroke',
    palette: 'editorialOat',
  },
  {
    id: 'monolith-behind-acid',
    name: 'Monolith Behind Acid',
    category: 'Cinema',
    layoutEngine: 'vocal-behind-subject',
    activeWordShader: 'karaoke-gradient-wipe',
    typography: 'antonJakarta',
    surfaceMaterial: 'blend-difference',
    palette: 'acidObsidian',
  },
  {
    id: 'a24-cinema-whisper',
    name: 'A24 Cinema Whisper',
    category: 'Cinema',
    layoutEngine: 'editorial-cinema',
    activeWordShader: 'frosted-blur-focus',
    typography: 'newsreaderBricolage',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'editorialOat',
  },
  {
    id: 'noir-behind-subject',
    name: 'Noir Behind Subject',
    category: 'Cinema',
    layoutEngine: 'vocal-behind-subject',
    activeWordShader: 'spring-scale-accent',
    typography: 'playfairSyne',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'monochromeChalk',
  },

  // 31–33: Street & Condensed Display
  {
    id: 'anton-street-sticker',
    name: 'Anton Street Sticker',
    category: 'Street',
    layoutEngine: 'two-tier-punch',
    activeWordShader: 'spring-scale-accent',
    typography: 'antonJakarta',
    surfaceMaterial: 'double-sticker-stroke',
    palette: 'acidObsidian',
  },
  {
    id: 'bebas-court-wipe',
    name: 'Bebas Court Wipe',
    category: 'Street',
    layoutEngine: 'karaoke-2line',
    activeWordShader: 'karaoke-gradient-wipe',
    typography: 'bebasInstrument',
    surfaceMaterial: 'double-sticker-stroke',
    palette: 'tangerinePress',
  },
  {
    id: 'oswald-broadcast-cut',
    name: 'Oswald Broadcast Cut',
    category: 'Street',
    layoutEngine: 'focal-pop',
    activeWordShader: 'hand-drawn-svg-underline',
    typography: 'oswaldPlayfair',
    surfaceMaterial: 'brutalist-hard-card',
    palette: 'cobaltChalk',
  },

  // 34–36: Spatial 4-Corner Editorial
  {
    id: 'spatial-4corner-oat',
    name: 'Spatial 4-Corner Oat',
    category: 'Spatial',
    layoutEngine: 'spatial-4corner',
    activeWordShader: 'hand-drawn-svg-underline',
    typography: 'jakartaInstrument',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'editorialOat',
  },
  {
    id: 'spatial-4corner-cyber',
    name: 'Spatial 4-Corner HUD',
    category: 'Spatial',
    layoutEngine: 'spatial-4corner',
    activeWordShader: 'sliding-pill',
    typography: 'chakraMono',
    surfaceMaterial: 'frosted-glass-specular',
    palette: 'cyberObsidian',
  },
  {
    id: 'spatial-4corner-invert',
    name: 'Spatial 4-Corner Invert',
    category: 'Spatial',
    layoutEngine: 'spatial-4corner',
    activeWordShader: 'frosted-blur-focus',
    typography: 'syneNewsreader',
    surfaceMaterial: 'blend-difference',
    palette: 'monochromeChalk',
  },
]

function instantiateFlagship(seed: FlagshipSeed): CaptionPresetConfig {
  return {
    id: seed.id,
    name: seed.name,
    category: seed.category,
    flagship: true,
    layoutEngine: seed.layoutEngine,
    activeWordShader: seed.activeWordShader,
    typographyPair: TYPOGRAPHY_PAIRS[seed.typography],
    surfaceMaterial: seed.surfaceMaterial,
    palette: STUDIO_PALETTES[seed.palette],
  }
}

/** 36 flagship hand-tuned agency-grade motion caption presets */
export const PREMIUM_PRESETS: readonly CaptionPresetConfig[] = FLAGSHIP_SEEDS.map(instantiateFlagship)

type CuratedRecipe = {
  category: PresetCategory
  prefix: string
  layouts: readonly LayoutEngineId[]
  shaders: readonly ActiveWordShaderId[]
  typographies: readonly (keyof typeof TYPOGRAPHY_PAIRS)[]
  materials: readonly SurfaceMaterialId[]
  palettes: readonly (keyof typeof STUDIO_PALETTES)[]
}

const CURATED_RECIPES: readonly CuratedRecipe[] = [
  {
    category: 'Editorial',
    prefix: 'Atelier',
    layouts: ['editorial-cinema', 'two-tier-punch'],
    shaders: ['hand-drawn-svg-underline', 'frosted-blur-focus', 'spring-scale-accent'],
    typographies: ['jakartaInstrument', 'bricolagePlayfair', 'newsreaderBricolage', 'playfairSyne'],
    materials: ['frosted-glass-specular', 'double-sticker-stroke'],
    palettes: ['editorialOat', 'amberFoil', 'roseEditorial', 'monochromeChalk'],
  },
  {
    category: 'Kinetic',
    prefix: 'Pulse',
    layouts: ['karaoke-2line', 'focal-pop', 'two-tier-punch'],
    shaders: ['sliding-pill', 'spring-scale-accent', 'karaoke-gradient-wipe'],
    typographies: ['jakartaInstrument', 'bricolagePlayfair', 'spaceInstrument', 'syneNewsreader'],
    materials: ['frosted-glass-specular', 'double-sticker-stroke'],
    palettes: ['acidObsidian', 'cyberObsidian', 'signalMint', 'vermilionPunch', 'irisGlass'],
  },
  {
    category: 'Social',
    prefix: 'Story',
    layouts: ['ig-story-gooey', 'karaoke-2line'],
    shaders: ['spring-scale-accent', 'sliding-pill', 'hand-drawn-svg-underline'],
    typographies: ['jakartaInstrument', 'bricolagePlayfair', 'spaceInstrument'],
    materials: ['gooey-merged-pill', 'frosted-glass-specular'],
    palettes: ['editorialOat', 'acidObsidian', 'cobaltChalk', 'roseEditorial', 'paperInk', 'signalMint'],
  },
  {
    category: 'Brutalist',
    prefix: 'Print',
    layouts: ['two-tier-punch', 'focal-pop', 'karaoke-2line'],
    shaders: ['sliding-pill', 'spring-scale-accent', 'hand-drawn-svg-underline'],
    typographies: ['rubikBricolage', 'antonJakarta', 'oswaldPlayfair', 'syneNewsreader'],
    materials: ['brutalist-hard-card', 'blend-difference'],
    palettes: ['acidObsidian', 'vermilionPunch', 'paperInk', 'tangerinePress', 'monochromeChalk'],
  },
  {
    category: 'Swiss',
    prefix: 'Grid',
    layouts: ['swiss-bento', 'editorial-cinema'],
    shaders: ['sliding-pill', 'karaoke-gradient-wipe', 'frosted-blur-focus'],
    typographies: ['jetbrainsInstrument', 'chakraMono', 'spaceInstrument'],
    materials: ['frosted-glass-specular', 'brutalist-hard-card'],
    palettes: ['cyberObsidian', 'editorialOat', 'signalMint', 'cobaltChalk', 'paperInk'],
  },
  {
    category: 'Cinema',
    prefix: 'Frame',
    layouts: ['vocal-behind-subject', 'editorial-cinema'],
    shaders: ['frosted-blur-focus', 'karaoke-gradient-wipe', 'spring-scale-accent'],
    typographies: ['bebasInstrument', 'playfairSyne', 'newsreaderBricolage', 'antonJakarta'],
    materials: ['frosted-glass-specular', 'double-sticker-stroke', 'blend-difference'],
    palettes: ['editorialOat', 'monochromeChalk', 'amberFoil', 'irisGlass'],
  },
  {
    category: 'Street',
    prefix: 'Block',
    layouts: ['focal-pop', 'two-tier-punch', 'karaoke-2line'],
    shaders: ['spring-scale-accent', 'karaoke-gradient-wipe', 'hand-drawn-svg-underline'],
    typographies: ['antonJakarta', 'bebasInstrument', 'oswaldPlayfair', 'rubikBricolage'],
    materials: ['double-sticker-stroke', 'brutalist-hard-card'],
    palettes: ['acidObsidian', 'vermilionPunch', 'tangerinePress', 'cyberObsidian', 'amberFoil'],
  },
  {
    category: 'Spatial',
    prefix: 'Corner',
    layouts: ['spatial-4corner', 'swiss-bento'],
    shaders: ['hand-drawn-svg-underline', 'sliding-pill', 'frosted-blur-focus'],
    typographies: ['jakartaInstrument', 'chakraMono', 'syneNewsreader', 'jetbrainsInstrument'],
    materials: ['frosted-glass-specular', 'blend-difference'],
    palettes: ['editorialOat', 'cyberObsidian', 'monochromeChalk', 'irisGlass', 'cobaltChalk'],
  },
]

const SHADER_SHORT: Record<ActiveWordShaderId, string> = {
  'sliding-pill': 'Glide',
  'spring-scale-accent': 'Snap',
  'karaoke-gradient-wipe': 'Sweep',
  'frosted-blur-focus': 'Focus',
  'hand-drawn-svg-underline': 'Brush',
}

const MATERIAL_SHORT: Record<SurfaceMaterialId, string> = {
  'frosted-glass-specular': 'Glass',
  'gooey-merged-pill': 'Gooey',
  'brutalist-hard-card': 'Slab',
  'double-sticker-stroke': 'Cutout',
  'blend-difference': 'Invert',
}

const LAYOUT_SHORT: Record<LayoutEngineId, string> = {
  'karaoke-2line': 'Duo',
  'focal-pop': 'Focal',
  'editorial-cinema': 'Cinema',
  'two-tier-punch': 'Tier',
  'ig-story-gooey': 'Story',
  'spatial-4corner': 'Corner',
  'swiss-bento': 'Bento',
  'vocal-behind-subject': 'Behind',
}

function signatureOf(c: CaptionPresetConfig): string {
  return [
    c.layoutEngine,
    c.activeWordShader,
    c.typographyPair.id,
    c.surfaceMaterial,
    c.palette.id,
  ].join('|')
}

function isAestheticallyCompatible(
  layout: LayoutEngineId,
  shader: ActiveWordShaderId,
  material: SurfaceMaterialId,
  paletteId: keyof typeof STUDIO_PALETTES,
): boolean {
  // Never mix blend-difference with dark ink paper palette
  if (material === 'blend-difference' && paletteId === 'paperInk') return false
  // Gooey pill material belongs on compact or multi-line story/karaoke layouts
  if (material === 'gooey-merged-pill' && (layout === 'vocal-behind-subject' || layout === 'spatial-4corner')) {
    return false
  }
  // Behind-subject monumental captions shouldn't use heavy opaque brutalist slabs
  if (layout === 'vocal-behind-subject' && material === 'brutalist-hard-card') return false
  // Sliding pill works cleanly on non-gooey, non-invert cards
  if (shader === 'sliding-pill' && material === 'blend-difference') return false
  return true
}

let cachedCatalog: readonly CaptionPresetConfig[] | null = null

/**
 * Deterministic curating generator returning all 36 hand-tuned flagship presets
 * plus 96+ curated non-clashing combinatorial templates (132 distinct studio presets).
 */
export function buildCuratedPresetCatalog(targetCount = 132): readonly CaptionPresetConfig[] {
  if (cachedCatalog && cachedCatalog.length >= targetCount && targetCount === 132) {
    return cachedCatalog
  }

  const catalog: CaptionPresetConfig[] = [...PREMIUM_PRESETS]
  const seenSig = new Set<string>(catalog.map(signatureOf))
  const seenNames = new Set<string>(catalog.map((p) => p.name))

  const perRecipeTarget = Math.ceil((targetCount - catalog.length) / CURATED_RECIPES.length) + 2

  for (const recipe of CURATED_RECIPES) {
    let addedForRecipe = 0
    for (let step = 0; step < 48 && addedForRecipe < perRecipeTarget && catalog.length < targetCount; step++) {
      const layout = recipe.layouts[step % recipe.layouts.length]
      const shader = recipe.shaders[(step + Math.floor(step / recipe.layouts.length)) % recipe.shaders.length]
      const typoKey = recipe.typographies[(step * 3 + 1) % recipe.typographies.length]
      const material = recipe.materials[(step + 1) % recipe.materials.length]
      const paletteKey = recipe.palettes[(step * 2 + Math.floor(step / 3)) % recipe.palettes.length]

      if (!isAestheticallyCompatible(layout, shader, material, paletteKey)) continue

      const palette = STUDIO_PALETTES[paletteKey]
      const typographyPair = TYPOGRAPHY_PAIRS[typoKey]

      const baseName = `${recipe.prefix} ${palette.label.split(' ')[0]} ${SHADER_SHORT[shader]}`
      const candidateName = seenNames.has(baseName)
        ? `${recipe.prefix} ${LAYOUT_SHORT[layout]} ${MATERIAL_SHORT[material]} ${palette.label.split(' ')[0]}`
        : baseName

      if (seenNames.has(candidateName)) continue

      const id = candidateName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')

      const config: CaptionPresetConfig = {
        id,
        name: candidateName,
        category: recipe.category,
        flagship: false,
        layoutEngine: layout,
        activeWordShader: shader,
        typographyPair,
        surfaceMaterial: material,
        palette,
        ...(layout === 'vocal-behind-subject' ? { occlusionMode: 'auto-hero-behind' as OcclusionMode } : {}),
      }

      const sig = signatureOf(config)
      if (seenSig.has(sig)) continue

      seenSig.add(sig)
      seenNames.add(candidateName)
      catalog.push(config)
      addedForRecipe++
    }
  }

  if (targetCount === 132) {
    cachedCatalog = catalog
  }
  return catalog
}

export const CURATED_PRESET_CATALOG: readonly CaptionPresetConfig[] = buildCuratedPresetCatalog(132)

const PRESET_BY_ID = new Map<string, CaptionPresetConfig>(
  CURATED_PRESET_CATALOG.map((p) => [p.id, p]),
)

export function getMotionPresetById(id?: string): CaptionPresetConfig | undefined {
  if (!id) return undefined
  return PRESET_BY_ID.get(id)
}

export const LAYOUT_ENGINE_LABELS: Record<LayoutEngineId, string> = {
  'karaoke-2line': 'Karaoke 2-Line',
  'focal-pop': 'Focal Pop',
  'editorial-cinema': 'Editorial Cinema',
  'two-tier-punch': 'Two-Tier Punch',
  'ig-story-gooey': 'IG Story Gooey',
  'spatial-4corner': 'Spatial 4-Corner',
  'swiss-bento': 'Swiss Bento',
  'vocal-behind-subject': 'Behind Subject',
}

export const ACTIVE_SHADER_LABELS: Record<ActiveWordShaderId, string> = {
  'sliding-pill': 'Sliding Pill',
  'spring-scale-accent': 'Spring Scale',
  'karaoke-gradient-wipe': 'Gradient Wipe',
  'frosted-blur-focus': 'Frosted Focus',
  'hand-drawn-svg-underline': 'Hand-Drawn Underline',
}

export const SURFACE_MATERIAL_LABELS: Record<SurfaceMaterialId, string> = {
  'frosted-glass-specular': 'Frosted Specular Glass',
  'gooey-merged-pill': 'Gooey Merged Pill',
  'brutalist-hard-card': 'Brutalist Hard Card',
  'double-sticker-stroke': 'Double Sticker Stroke',
  'blend-difference': 'Blend Difference',
}

export const OCCLUSION_MODE_LABELS: Record<OcclusionMode, string> = {
  none: 'Off (Foreground)',
  'auto-hero-behind': 'Auto Hero Behind (Vocal Echo)',
  'behind-subject': 'Always Behind Subject',
}

export function resolveOcclusionMode(
  edit: Edit,
  preset?: CaptionPresetConfig,
): OcclusionMode {
  const override = edit.motionPresetOverrides?.occlusionMode
  if (override) return override
  const effectiveLayout =
    (edit.motionPresetOverrides?.layoutEngine as LayoutEngineId | undefined) || preset?.layoutEngine
  if (preset?.occlusionMode) return preset.occlusionMode
  if (effectiveLayout === 'vocal-behind-subject') return 'auto-hero-behind'
  if (edit.visuals?.captionsBehindSubject) return 'behind-subject'
  if (edit.words.some((w) => w.behindSubject)) return 'auto-hero-behind'
  return 'none'
}
