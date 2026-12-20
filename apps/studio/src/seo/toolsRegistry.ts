import type { Tool } from '../common'

export type ToolCategory = 'Export' | 'Captions' | 'Timing' | 'Audio' | 'Color' | 'Trim'

export interface ToolFaq {
  q: string
  a: string
}

export interface ToolStep {
  name: string
  text: string
}

export interface ToolEntry {
  slug: string
  name: string
  shortName: string
  title: string
  description: string
  keywords: string[]
  railTab: Tool
  inspectorTarget: string
  category: ToolCategory
  tier: 'Core' | 'Pro Engine'
  tagline: string
  dropzonePrompt: string
  sampleWithCaptions?: boolean
  howToSteps: ToolStep[]
  benefits: string[]
  faqs: ToolFaq[]
  relatedSlugs: string[]
}

export const SITE_NAME = 'Flash Clip Studio'
export const SITE_DEFAULT_TITLE = 'Flash Clip Studio — Local GPU Video Editor, 4K60 Export & Captions'
export const SITE_DEFAULT_DESCRIPTION =
  'Trim, reframe, caption, color grade, and export 4K 60fps video 100% locally in your browser. Zero uploads, zero watermarks, hardware WebCodecs.'

export const TOOLS_REGISTRY: readonly ToolEntry[] = [
  {
    slug: 'free-4k-60fps-video-exporter-no-watermark',
    name: 'Free 4K 60fps & Alpha Video Exporter',
    shortName: '4K60 & Alpha Export',
    title: 'Free 4K 60fps Video Exporter (No Watermark) | Flash Clip',
    description:
      'Export 4K 60fps MP4 (H.264/HEVC) and transparent alpha WebM (VP9) videos locally with hardware WebCodecs. Zero uploads, zero watermarks, no login.',
    keywords: [
      'export 4k 60fps video online free no watermark',
      'transparent background video exporter webm',
      'webcodecs 4k video exporter browser',
      'free local mp4 exporter no upload',
    ],
    railTab: 'Exports',
    inspectorTarget: 'pro-export',
    category: 'Export',
    tier: 'Pro Engine',
    tagline: 'Hardware-accelerated 4K60 MP4 and transparent VP9 WebM encoding with zero watermarks.',
    dropzonePrompt: 'Drop video to export in 4K 60fps or Alpha WebM',
    howToSteps: [
      {
        name: 'Load your video locally',
        text: 'Drop any MP4, MOV, MKV, or WebM clip into Flash Clip Studio or click Load sample project. Media never leaves your device.',
      },
      {
        name: 'Select resolution, FPS, and codec',
        text: 'Open Export and choose 4K Ultra HD 60fps, 1080p Social High-Bitrate, or Transparent WebM Alpha with hardware WebCodecs.',
      },
      {
        name: 'Render and download directly',
        text: 'Flash Clip streams encoded chunks through OPFS on your device and validates tracks before instant local download.',
      },
    ],
    benefits: [
      'True 3840x2160 60fps output with zero watermarks and zero account gates.',
      'Hardware WebCodecs probing automatically picks the fastest supported GPU profile.',
      'Streams directly to Origin Private File System (OPFS) so large 4K renders avoid browser RAM crashes.',
      'Validates output track metadata and duration before marking an export ready.',
    ],
    faqs: [
      {
        q: 'Does Flash Clip upload my 4K footage to a server?',
        a: 'No. Decoding, compositing, and muxing run 100% locally inside a browser Web Worker using WebCodecs and WebGL2. Zero megabytes are uploaded.',
      },
      {
        q: 'Is there a watermark or paywall on 4K 60fps exports?',
        a: 'Never. Every resolution up to 4K 60fps and transparent VP9 WebM is completely free with no watermark and no sign-in.',
      },
      {
        q: 'Which formats and codecs are supported?',
        a: 'Flash Clip supports MP4 (H.264 / HEVC), WebM (VP9 including alpha overlays), fast stream copy MP4, M4A (AAC), and WAV (PCM).',
      },
    ],
    relatedSlugs: ['video-trimmer', 'kinetic-animated-captions-maker', 'analog-film-halation-3d-lut-color-grading'],
  },
  {
    slug: 'kinetic-animated-captions-maker',
    name: 'Kinetic Animated Captions Maker',
    shortName: 'Kinetic Captions',
    title: 'Kinetic Animated Captions Maker Free Online | Flash Clip',
    description:
      'Create word-by-word kinetic animated subtitles, neon highlight boxes, and custom local font captions synced frame-for-frame to 60fps export.',
    keywords: [
      'capcut pro animated captions free online',
      'hormozi word by word glowing subtitles',
      'kinetic typography captions video editor',
      'srt vtt burned in animated subtitles browser',
    ],
    railTab: 'Captions',
    inspectorTarget: 'kinetic-captions',
    category: 'Captions',
    tier: 'Pro Engine',
    tagline: 'Deterministic word-level kinetic subtitles, custom fonts, and SRT/VTT sync.',
    dropzonePrompt: 'Drop video to generate kinetic animated captions',
    sampleWithCaptions: true,
    howToSteps: [
      {
        name: 'Transcribe locally or import SRT/VTT',
        text: 'Use on-device Whisper transcription, paste timed text, or import an existing SRT or WebVTT subtitle file.',
      },
      {
        name: 'Pick a kinetic animation style',
        text: 'Choose from 72+ studio typography presets and kinetic word-pop, highlight pill, or karaoke styles.',
      },
      {
        name: 'Fine-tune position and export burned-in',
        text: 'Drag captions directly on the preview frame, adjust phrase length or size, and export with 1:1 frame-exact parity.',
      },
    ],
    benefits: [
      'Pure timestamp math f(t) guarantees zero drift between live preview and 60fps offline export.',
      'Supports Latin, Nastaliq Urdu, Bengali, Devanagari, and custom local font files.',
      'Click any word in the transcript to seek, edit timing, or trim by spoken phrase.',
      'Export clean SRT and WebVTT files or burn captions straight into 4K video.',
    ],
    faqs: [
      {
        q: 'Why do exported captions match the preview frame-for-frame?',
        a: 'Flash Clip renders captions using stateless mathematical functions of the exact media timestamp rather than CSS animations or timers.',
      },
      {
        q: 'Can I transcribe speech without paying for an API key?',
        a: 'Yes. Select Local Whisper in Captions to run speech recognition entirely on your device using WebAssembly and ONNX Runtime.',
      },
      {
        q: 'Can I import and export SRT or WebVTT files?',
        a: 'Yes. You can import timed SRT/VTT files, adjust millisecond sync offsets, and export word-level or phrase-grouped subtitles.',
      },
    ],
    relatedSlugs: ['ai-clips', 'cut-quiet-pauses', 'free-4k-60fps-video-exporter-no-watermark'],
  },
  {
    slug: 'curve-speed-ramp-motion-blur-editor',
    name: 'Curve Speed Ramp & Optical Motion Blur',
    shortName: 'Curve Speed Ramp',
    title: 'Online Curve Speed Ramp & Motion Blur Editor | Flash Clip',
    description:
      'Build smooth Bezier velocity speed ramps (0.1x to 8x) with pitch-preserved audio and GPU optical shutter motion blur right in your browser.',
    keywords: [
      'online curve speed ramp video editor',
      'capcut velocity edit with motion blur free',
      'bezier speed graph video editor browser',
      'optical shutter angle motion blur online',
    ],
    railTab: 'Trim',
    inspectorTarget: 'speed-ramp',
    category: 'Timing',
    tier: 'Pro Engine',
    tagline: 'Monotonic Bezier velocity curves (0.1x to 8x) with directional shutter motion blur.',
    dropzonePrompt: 'Drop video to apply curve speed ramps and motion blur',
    howToSteps: [
      {
        name: 'Select your target clip range',
        text: 'Mark exact In and Out points on the frame-accurate timeline or select a saved clip.',
      },
      {
        name: 'Apply a velocity curve preset or custom graph',
        text: 'Pick Montage, Hero Slow-Mo, Bullet Time, or Flash Whip, or drag Bezier nodes in the Pro velocity curve editor.',
      },
      {
        name: 'Enable shutter angle motion blur and export',
        text: 'Toggle directional frame-accumulation blur and pitch preservation, then render at 60fps with full hardware speed.',
      },
    ],
    benefits: [
      'Smooth cubic-Bezier velocity transitions eliminate harsh abrupt speed jumps.',
      'Optical shutter angle blur scales automatically with instantaneous playback velocity.',
      'Pitch-preserved audio stretching keeps voices and music natural during slow-mo.',
      'Full Undo/Redo support for every curve keyframe adjustment.',
    ],
    faqs: [
      {
        q: 'Does speed ramping distort the audio pitch?',
        a: 'With pitch preservation enabled, Flash Clip uses time-stretching DSP so slowed or sped-up clips retain their natural musical key and voice pitch.',
      },
      {
        q: 'How does optical shutter motion blur work in the browser?',
        a: 'A multi-sample WebGL2 directional accumulation pass blends adjacent frames proportionally to velocity and your chosen shutter angle (0 to 360 degrees).',
      },
    ],
    relatedSlugs: ['auto-beat-sync-audio-ducking-editor', 'video-trimmer', 'free-4k-60fps-video-exporter-no-watermark'],
  },
  {
    slug: 'auto-beat-sync-audio-ducking-editor',
    name: 'Auto Beat-Sync & Sidechain Audio Ducking',
    shortName: 'Beat Sync & Ducking',
    title: 'Auto Beat Detection & Audio Ducking Editor | Flash Clip',
    description:
      'Detect exact BPM and beat markers on your timeline with magnetic snapping, plus automatic sidechain audio ducking for voiceovers locally.',
    keywords: [
      'auto beat detection video editor online',
      'automatic audio ducking background music',
      'bpm beat snap video timeline browser',
      'sidechain compressor audio ducking web',
    ],
    railTab: 'Audio',
    inspectorTarget: 'beat-ducking',
    category: 'Audio',
    tier: 'Pro Engine',
    tagline: 'Off-thread spectral-flux beat markers with magnetic snapping and RMS voice ducking.',
    dropzonePrompt: 'Drop video to detect beats or auto-duck background audio',
    howToSteps: [
      {
        name: 'Scan audio track off the main thread',
        text: 'Open the Audio inspector and run Auto-Detect Beats to calculate BPM and place beat markers on the bottom timeline ruler.',
      },
      {
        name: 'Snap cuts and trim handles to the beat',
        text: 'Drag trim brackets or split points to lock magnetically onto major bass hits, bars, or every beat.',
      },
      {
        name: 'Configure sidechain ducking and export',
        text: 'Enable Auto-Duck Music Under Voice and fine-tune threshold, reduction, attack, and release for both preview and export.',
      },
    ],
    benefits: [
      'Non-blocking Web Worker beat analysis keeps the 60fps timeline responsive.',
      'Crisp monochrome beat markers overlay directly on the zoomable timeline ruler.',
      'Sample-accurate RMS envelope ducking matches between live playback and final MP4/WebM export.',
      'One-click audio extraction to lossless WAV or AAC M4A.',
    ],
    faqs: [
      {
        q: 'Does beat detection freeze the browser on long videos?',
        a: 'No. PCM audio decoding and spectral-flux onset tracking run off the main UI thread inside a Web Worker.',
      },
      {
        q: 'Can I extract just the audio track from my video?',
        a: 'Yes. Click Extract audio in the Audio inspector to export directly to M4A (AAC) or uncompressed WAV.',
      },
    ],
    relatedSlugs: ['cut-quiet-pauses', 'curve-speed-ramp-motion-blur-editor', 'video-trimmer'],
  },
  {
    slug: 'analog-film-halation-3d-lut-color-grading',
    name: 'Analog Film Halation, Bloom & 3D LUT Studio',
    shortName: 'Halation & 3D LUTs',
    title: 'Apply .CUBE 3D LUT & Analog Film Halation Online | Flash Clip',
    description:
      'Grade video with hardware-accelerated WebGL2 3D .cube LUTs, physically modeled analog film halation, highlight bloom, and split-screen compare.',
    keywords: [
      'apply cube lut to video online free',
      'analog film halation bloom effect browser',
      '3d lut color grading webgl2 video editor',
      'kodak 500t halation video filter online',
    ],
    railTab: 'Frame',
    inspectorTarget: 'color-studio',
    category: 'Color',
    tier: 'Pro Engine',
    tagline: 'Hardware WebGL2 3D .cube LUT interpolation, 3-pass film halation, bloom, and live Before/After wipe.',
    dropzonePrompt: 'Drop video to apply 3D .cube LUTs and analog film halation',
    howToSteps: [
      {
        name: 'Load your clip in Frame & Color Studio',
        text: 'Import footage or load the built-in Lunar Orbit sample to inspect color transformations immediately.',
      },
      {
        name: 'Apply a cinema look or drop any .cube LUT',
        text: 'Select a built-in cinema preset or load your own Adobe IRIDAS .cube 3D LUT file directly onto the GPU.',
      },
      {
        name: 'Dial in halation, bloom, and compare live',
        text: 'Use the Split-Screen Before/After vertical wipe to inspect red-orange emulsion scatter and highlight bloom before exporting in 4K.',
      },
    ],
    benefits: [
      'Hardware trilinear WebGL2 3D textures grade 4K frames in under a millisecond.',
      'Multi-pass separable Gaussian halation and bloom render identically in preview and export.',
      'Interactive Split-Screen Before/After wipe lets you verify grading accuracy in real time.',
      'Combines seamlessly with Auto aspect-ratio reframing (9:16, 4:5, 1:1, 21:9) and video overlays.',
    ],
    faqs: [
      {
        q: 'Which .cube LUT sizes are supported?',
        a: 'Flash Clip supports standard 17x17x17, 33x33x33, and 65x65x65 Adobe IRIDAS .cube 3D LUT files with native WebGL2 hardware interpolation.',
      },
      {
        q: 'What is analog film halation?',
        a: 'Halation is the warm red-orange glow seen around high-contrast light sources on 35mm motion picture film caused by light scattering back through the film base.',
      },
    ],
    relatedSlugs: ['free-4k-60fps-video-exporter-no-watermark', 'video-trimmer', 'kinetic-animated-captions-maker'],
  },
  {
    slug: 'video-trimmer',
    name: 'Frame-Accurate Video Trimmer & Sequence Builder',
    shortName: 'Video Trimmer',
    title: 'Frame-Accurate Local Video Trimmer & Splitter | Flash Clip',
    description:
      'Trim, split, reorder, and join video clips to the exact frame locally in your browser with waveform preview, keyboard shortcuts, and fast copy.',
    keywords: [
      'frame accurate video trimmer online free',
      'split and join video clips browser no upload',
      'fast lossless stream copy video cutter',
      'local mp4 video trimmer keyboard shortcuts',
    ],
    railTab: 'Trim',
    inspectorTarget: 'trim-clip',
    category: 'Trim',
    tier: 'Core',
    tagline: 'Sub-frame precision In/Out markers, clip splitting, reordering, and lossless stream copy.',
    dropzonePrompt: 'Drop video to trim, split, and build a sequence',
    howToSteps: [
      {
        name: 'Drop video onto the timeline',
        text: 'Flash Clip builds thumbnails and a 2048-bin audio waveform locally in seconds.',
      },
      {
        name: 'Set In/Out points or split clips',
        text: 'Drag the white trim handles, enter exact HH:MM:SS.mmm timecodes, or press I, O, and S on your keyboard.',
      },
      {
        name: 'Export single clip, batch, or joined sequence',
        text: 'Choose fast stream copy for instant cuts or re-encode joined clips into one seamless MP4 or WebM file.',
      },
    ],
    benefits: [
      'True packet-level frame stepping using WebCodecs frame timestamp lookup.',
      'Save multiple ranges, reorder clips, and export as a batch or joined sequence.',
      'Full keyboard workflow (Space, Arrow keys, I/O, S, A, Ctrl+Z) with 100-step Undo/Redo.',
      'Optional lossless MP4 Stream Copy exports trims almost instantaneously.',
    ],
    faqs: [
      {
        q: 'What is the difference between MP4 and Fast stream copy?',
        a: 'Fast stream copy remuxes original video/audio packets without re-encoding for instant speed, while precise MP4 re-encodes to exact frame boundaries with captions and framing.',
      },
      {
        q: 'Can I join multiple saved clips into one video?',
        a: 'Yes. Save two or more clips in the Trim inspector, open Export, and select Joined clips under Range.',
      },
    ],
    relatedSlugs: ['cut-quiet-pauses', 'ai-clips', 'free-4k-60fps-video-exporter-no-watermark'],
  },
  {
    slug: 'cut-quiet-pauses',
    name: 'Cut Quiet Pauses & Automatic Silence Remover',
    shortName: 'Cut Quiet Pauses',
    title: 'Automatic Silence Remover & Pause Cutter Online | Flash Clip',
    description:
      'Automatically detect and remove dead air and silent pauses from talking-head videos and podcasts locally using real audio peak analysis.',
    keywords: [
      'remove silence from video online free',
      'auto cut quiet pauses talking head video',
      'jump cut silence remover local browser',
      'podcast video dead air remover free',
    ],
    railTab: 'Trim',
    inspectorTarget: 'pause-cuts',
    category: 'Trim',
    tier: 'Core',
    tagline: 'Waveform-driven jump-cut silence removal with adjustable threshold and breathing room.',
    dropzonePrompt: 'Drop video to automatically cut quiet pauses',
    howToSteps: [
      {
        name: 'Open Cut quiet pauses in the Trim panel',
        text: 'Flash Clip immediately analyzes the audio waveform peaks inside your selected range.',
      },
      {
        name: 'Adjust silence threshold and minimum pause',
        text: 'Preview the visual cut plan bar to see exactly how much dead air will be removed while preserving natural breathing room.',
      },
      {
        name: 'Add trimmed clips and export joined sequence',
        text: 'Click Add trimmed clips to populate your clip list, review cuts, and export as Joined clips.',
      },
    ],
    benefits: [
      'Real-time visual cut plan preview before modifying your clip list.',
      'Automatic edge padding prevents clipped consonants or harsh audio pops.',
      'Runs 100% locally on decoded waveform peaks with zero upload wait.',
      'Every batch cut is completely reversible with a single Ctrl+Z Undo.',
    ],
    faqs: [
      {
        q: 'Will cutting pauses chop off the start or end of words?',
        a: 'Flash Clip adds conservative breathing room padding on both sides of every detected speech segment so transitions stay natural.',
      },
      {
        q: 'Can I review or delete individual cuts before exporting?',
        a: 'Yes. Cut quiet pauses saves each audible segment into Saved clips where you can preview, rename, reorder, or remove any clip before joining.',
      },
    ],
    relatedSlugs: ['video-trimmer', 'ai-clips', 'auto-beat-sync-audio-ducking-editor'],
  },
  {
    slug: 'ai-clips',
    name: 'Local Highlight & AI Clip Finder',
    shortName: 'AI Clips',
    title: 'AI Video Clip Finder & Auto Reframe 9:16 | Flash Clip',
    description:
      'Find high-energy highlight clips from long videos on-device using audio dynamics and transcript pacing, then auto-reframe to 9:16 vertical.',
    keywords: [
      'ai video clip generator free local',
      'long video to shorts clips online no watermark',
      'auto reframe 9:16 vertical highlights browser',
      'find best clips from podcast video free',
    ],
    railTab: 'AI Clips',
    inspectorTarget: 'ai-clips',
    category: 'Trim',
    tier: 'Core',
    tagline: 'On-device signal highlight finder plus optional bring-your-own-key transcript analysis.',
    dropzonePrompt: 'Drop long-form video to extract highlight clips',
    howToSteps: [
      {
        name: 'Import a long video or podcast',
        text: 'Drop your recording into Flash Clip Studio and optionally generate a local Whisper transcript.',
      },
      {
        name: 'Choose On device or optional AI provider',
        text: 'Set desired clip count and target duration in seconds to score dynamic speech and loudness windows.',
      },
      {
        name: 'Auto-reframe to 9:16 and export batch',
        text: 'Flash Clip saves top segments to Saved clips and activates Auto horizontal subject tracking for vertical shorts.',
      },
    ],
    benefits: [
      'On-device mode works completely offline with zero API keys or subscription fees.',
      'Automatically switches framing to 9:16 Auto subject-tracking mode for Shorts and Reels.',
      'Supports optional BYOK providers (in memory only, never stored) when semantic prompt scoring is desired.',
      'Batch-export all discovered clips in one click.',
    ],
    faqs: [
      {
        q: 'Does AI Clips require an OpenAI or Gemini API key?',
        a: 'No. On-device mode uses local audio dynamics, pause boundaries, and optional local Whisper word density with zero external calls.',
      },
      {
        q: 'Are API keys ever stored if I choose an external provider?',
        a: 'No. External provider keys exist strictly in tab memory and are never saved to localStorage, IndexedDB, or edit list exports.',
      },
    ],
    relatedSlugs: ['kinetic-animated-captions-maker', 'cut-quiet-pauses', 'free-4k-60fps-video-exporter-no-watermark'],
  },
] as const

export function getToolBySlug(slug: string | null | undefined): ToolEntry | undefined {
  if (!slug) return undefined
  const clean = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, '')
  return TOOLS_REGISTRY.find((t) => t.slug === clean)
}

export function resolveToolSlugFromLocation(pathname: string, search: string): string | null {
  const params = new URLSearchParams(search || '')
  const querySlug = params.get('tool')
  if (querySlug && getToolBySlug(querySlug)) return querySlug.trim().toLowerCase()
  const match = /^\/tools\/([^/?#]+)\/?$/i.exec(pathname || '')
  if (match && getToolBySlug(match[1])) return match[1].toLowerCase()
  return null
}

export function buildToolJsonLd(tool: ToolEntry, origin: string) {
  const base = origin.replace(/\/+$/, '')
  const url = `${base}/tools/${tool.slug}`
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: `${tool.name} — ${SITE_NAME}`,
        url,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Web Browser (Chrome, Edge, Safari, Firefox)',
        description: tool.description,
        featureList: tool.benefits,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        publisher: {
          '@type': 'Organization',
          name: SITE_NAME,
          url: base,
        },
      },
      {
        '@type': 'HowTo',
        name: `How to use ${tool.name} in ${SITE_NAME}`,
        description: tool.description,
        totalTime: 'PT1M',
        tool: [{ '@type': 'HowToTool', name: SITE_NAME }],
        step: tool.howToSteps.map((s, idx) => ({
          '@type': 'HowToStep',
          position: idx + 1,
          name: s.name,
          text: s.text,
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: tool.faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: f.a,
          },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: base + '/' },
          { '@type': 'ListItem', position: 2, name: 'Tools', item: base + '/tools' },
          { '@type': 'ListItem', position: 3, name: tool.shortName, item: url },
        ],
      },
    ],
  }
}

export function buildHubJsonLd(origin: string) {
  const base = origin.replace(/\/+$/, '')
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: `${SITE_NAME} — Video Editing Tools Directory`,
        url: `${base}/tools`,
        description: SITE_DEFAULT_DESCRIPTION,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: TOOLS_REGISTRY.length,
          itemListElement: TOOLS_REGISTRY.map((tool, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: tool.name,
            description: tool.tagline,
            url: `${base}/tools/${tool.slug}`,
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: base + '/' },
          { '@type': 'ListItem', position: 2, name: 'Tools', item: `${base}/tools` },
        ],
      },
    ],
  }
}
