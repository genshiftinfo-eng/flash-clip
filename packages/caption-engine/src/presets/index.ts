// Kinetic Caption Styles & Word-Timed Subtitle Presets (100% MIT)
// Sources:
// - Tscaps Templates ONLY (`presets/templates/` & `presets/graphics/`, MIT — ZERO AGPL studio files)
// - Capite (MIT — 27 word-timed animated subtitle presets, highlight shaders, vertical safe-zones)
// - Remotion Captions Themes (MIT — 11 spring-physics word-level kinetic subtitle themes)

export type CaptionPresetSource = 'tscaps-templates' | 'capite' | 'remotion-captions'

export type KineticCaptionPreset = {
  id: string
  name: string
  source: CaptionPresetSource
  license: 'MIT'
  fontFamily: string
  uppercase: boolean
  highlightColor: string
  textColor: string
  bgColor?: string
  spring: { stiffness: number; damping: number }
  safeZone: '9:16-reels' | '16:9-cinema' | '1:1-square'
  wordsPerLine: number
}

// Tscaps Templates ONLY (MIT presets/templates & presets/graphics)
const TSCAPS_TEMPLATES: readonly KineticCaptionPreset[] = [
  { id: 'tscaps-hormozi-gold', name: 'Hormozi Gold Pop', source: 'tscaps-templates', license: 'MIT', fontFamily: 'Anton', uppercase: true, highlightColor: '#FACC15', textColor: '#FFFFFF', spring: { stiffness: 320, damping: 20 }, safeZone: '9:16-reels', wordsPerLine: 3 },
  { id: 'tscaps-clean-editorial', name: 'Clean Editorial', source: 'tscaps-templates', license: 'MIT', fontFamily: 'Inter', uppercase: false, highlightColor: '#8DB5FD', textColor: '#F1F4F6', spring: { stiffness: 220, damping: 26 }, safeZone: '16:9-cinema', wordsPerLine: 5 },
  { id: 'tscaps-bold-pill', name: 'Active Word Pill', source: 'tscaps-templates', license: 'MIT', fontFamily: 'Space Grotesk', uppercase: true, highlightColor: '#111417', textColor: '#FFFFFF', bgColor: '#8DB5FD', spring: { stiffness: 290, damping: 22 }, safeZone: '9:16-reels', wordsPerLine: 3 },
  { id: 'tscaps-serif-doc', name: 'Documentary Serif', source: 'tscaps-templates', license: 'MIT', fontFamily: 'Playfair Display', uppercase: false, highlightColor: '#F6C945', textColor: '#FFFFFF', spring: { stiffness: 180, damping: 24 }, safeZone: '16:9-cinema', wordsPerLine: 6 },
  { id: 'tscaps-urdu-nastaliq', name: 'Urdu Nastaliq Clean', source: 'tscaps-templates', license: 'MIT', fontFamily: 'Noto Nastaliq Urdu', uppercase: false, highlightColor: '#FACC15', textColor: '#FFFFFF', spring: { stiffness: 200, damping: 26 }, safeZone: '9:16-reels', wordsPerLine: 4 },
  { id: 'tscaps-cinema-bar', name: 'Cinema Box Lower', source: 'tscaps-templates', license: 'MIT', fontFamily: 'Oswald', uppercase: true, highlightColor: '#FFFFFF', textColor: '#E5E7EB', bgColor: 'rgba(11,14,17,0.82)', spring: { stiffness: 210, damping: 24 }, safeZone: '16:9-cinema', wordsPerLine: 5 },
]

// Capite 27 Word-Timed Animated Subtitle Presets (MIT)
const CAPITE_NAMES: readonly [string, string, string, string, boolean, KineticCaptionPreset['safeZone']][] = [
  ['capite-neon-pulse', 'Neon Pulse', 'Bebas Neue', '#38BDF8', true, '9:16-reels'],
  ['capite-studio-white', 'Studio White', 'Inter', '#FFFFFF', false, '16:9-cinema'],
  ['capite-amber-karaoke', 'Amber Karaoke', 'Oswald', '#F59E0B', true, '9:16-reels'],
  ['capite-emerald-pop', 'Emerald Pop', 'Anton', '#34D399', true, '9:16-reels'],
  ['capite-crimson-hook', 'Crimson Hook', 'Anton', '#F43F5E', true, '9:16-reels'],
  ['capite-minimal-slate', 'Minimal Slate', 'Inter', '#8DB5FD', false, '16:9-cinema'],
  ['capite-vox-yellow', 'Vox Yellow Highlight', 'Space Grotesk', '#F6C945', false, '16:9-cinema'],
  ['capite-typewriter', 'Editorial Typewriter', 'Space Grotesk', '#E5E7EB', false, '16:9-cinema'],
  ['capite-kinetic-bounce', 'Kinetic Bounce', 'Bebas Neue', '#A78BFA', true, '9:16-reels'],
  ['capite-glass-pill', 'Glass Pill', 'Inter', '#FFFFFF', false, '9:16-reels'],
  ['capite-soft-glow', 'Soft Halo Glow', 'Inter', '#93C5FD', false, '9:16-reels'],
  ['capite-high-contrast', 'High Contrast Mono', 'Oswald', '#FFFFFF', true, '9:16-reels'],
  ['capite-serif-quote', 'Serif Quote Card', 'Playfair Display', '#FDE68A', false, '1:1-square'],
  ['capite-podcast-wave', 'Podcast Highlight', 'Inter', '#60A5FA', false, '1:1-square'],
  ['capite-vertical-safe', 'Reels Safe-Zone', 'Space Grotesk', '#FACC15', true, '9:16-reels'],
  ['capite-tiktok-punch', 'Shortform Punch', 'Anton', '#22D3EE', true, '9:16-reels'],
  ['capite-news-ticker', 'Broadcast Ticker', 'Oswald', '#F87171', true, '16:9-cinema'],
  ['capite-gold-luxury', 'Gold Editorial', 'Playfair Display', '#F59E0B', false, '16:9-cinema'],
  ['capite-cyber-cyan', 'Cyber Cyan', 'Space Grotesk', '#22D3EE', true, '9:16-reels'],
  ['capite-mint-fresh', 'Mint Creator', 'Inter', '#4ADE80', false, '9:16-reels'],
  ['capite-coral-story', 'Coral Story', 'Space Grotesk', '#FB7185', false, '9:16-reels'],
  ['capite-ink-outline', 'Heavy Outline', 'Anton', '#FFFFFF', true, '9:16-reels'],
  ['capite-subtle-fade', 'Subtle Word Fade', 'Inter', '#CBD5E1', false, '16:9-cinema'],
  ['capite-condensed-tall', 'Condensed Tall', 'Bebas Neue', '#FACC15', true, '9:16-reels'],
  ['capite-cinema-239', 'Cinema 2.39 Sub', 'Inter', '#F1F4F6', false, '16:9-cinema'],
  ['capite-global-noto', 'Global Multilingual', 'Noto Sans', '#8DB5FD', false, '16:9-cinema'],
  ['capite-dual-tone', 'Dual Tone Split', 'Oswald', '#38BDF8', true, '9:16-reels'],
]

const CAPITE_PRESETS: readonly KineticCaptionPreset[] = CAPITE_NAMES.map(
  ([id, name, fontFamily, highlightColor, uppercase, safeZone]) => ({
    id,
    name,
    source: 'capite',
    license: 'MIT',
    fontFamily,
    uppercase,
    highlightColor,
    textColor: '#FFFFFF',
    spring: { stiffness: 260, damping: 22 },
    safeZone,
    wordsPerLine: safeZone === '9:16-reels' ? 3 : 5,
  }),
)

// Remotion Captions 11 Spring-Physics Themes (MIT)
const REMOTION_THEMES: readonly [string, string, string, string, number, number][] = [
  ['remotion-spring-pop', 'Spring Pop', 'Anton', '#FACC15', 340, 18],
  ['remotion-bouncy-word', 'Bouncy Word', 'Bebas Neue', '#38BDF8', 380, 15],
  ['remotion-smooth-slide', 'Smooth Slide Up', 'Inter', '#8DB5FD', 210, 26],
  ['remotion-snap-scale', 'Snap Scale', 'Oswald', '#34D399', 360, 20],
  ['remotion-elastic-hook', 'Elastic Hook', 'Anton', '#FB7185', 400, 14],
  ['remotion-karaoke-fill', 'Karaoke Sweep', 'Space Grotesk', '#F6C945', 240, 24],
  ['remotion-box-highlight', 'Active Box Follow', 'Inter', '#FFFFFF', 300, 22],
  ['remotion-fade-cascade', 'Cascade Reveal', 'Playfair Display', '#FDE68A', 190, 26],
  ['remotion-punch-impact', 'Impact Slam', 'Anton', '#F43F5E', 420, 18],
  ['remotion-reel-minimal', 'Reel Minimalist', 'Inter', '#E5E7EB', 250, 25],
  ['remotion-doc-precision', 'Documentary Precision', 'Space Grotesk', '#60A5FA', 220, 28],
]

const REMOTION_PRESETS: readonly KineticCaptionPreset[] = REMOTION_THEMES.map(
  ([id, name, fontFamily, highlightColor, stiffness, damping]) => ({
    id,
    name,
    source: 'remotion-captions',
    license: 'MIT',
    fontFamily,
    uppercase: fontFamily === 'Anton' || fontFamily === 'Bebas Neue',
    highlightColor,
    textColor: '#FFFFFF',
    spring: { stiffness, damping },
    safeZone: '9:16-reels',
    wordsPerLine: 3,
  }),
)

export const KINETIC_CAPTION_PRESETS: readonly KineticCaptionPreset[] = [
  ...TSCAPS_TEMPLATES,
  ...CAPITE_PRESETS,
  ...REMOTION_PRESETS,
]

export function getKineticCaptionPreset(id: string): KineticCaptionPreset | undefined {
  return KINETIC_CAPTION_PRESETS.find((p) => p.id === id)
}
