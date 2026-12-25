import { clamp, type BlendMode, type VisualEffects } from '../shared/model'

export const DEFAULT_VISUAL_EFFECTS: VisualEffects = {
  bgRemoval: false,
  bgThreshold: 0.45,
  captionsBehindSubject: false,
  chromaKey: {
    enabled: false,
    color: '#00c853',
    similarity: 0.35,
    smoothness: 0.12,
    spill: 0.55,
  },
  mask: {
    shape: 'none',
    invert: false,
    feather: 0,
    x: 0.5,
    y: 0.5,
    scale: 0.72,
    text: 'QLIPIX',
    trackMatte: 'none',
  },
  motionTrack: {
    enabled: false,
    x: 0.5,
    y: 0.42,
    label: 'Tracked Callout',
    points: [],
  },
  transitionIn: 'none',
  transitionOut: 'none',
  transitionDuration: 0.6,
  blendMode: 'normal',
  opacity: 1,
  stabilization: 0,
  flickerRemoval: 'off',
  skinSmooth: 0,
  filterId: 'none',
  filterStrength: 0.75,
  overlayId: 'none',
  overlayOpacity: 0.45,
  motionTemplateId: 'none',
  stickers: [],
}

// 17 Real Blend Modes
export const BLEND_MODES: readonly { id: BlendMode; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'darken', label: 'Darken' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'color-dodge', label: 'Color Dodge' },
  { id: 'color-burn', label: 'Color Burn' },
  { id: 'hard-light', label: 'Hard Light' },
  { id: 'soft-light', label: 'Soft Light' },
  { id: 'difference', label: 'Difference' },
  { id: 'exclusion', label: 'Exclusion' },
  { id: 'hue', label: 'Hue' },
  { id: 'saturation', label: 'Saturation' },
  { id: 'color', label: 'Color' },
  { id: 'luminosity', label: 'Luminosity' },
  { id: 'plus-lighter', label: 'Add (Linear Dodge)' },
] as const

// 40 Real Video Transitions
export type TransitionSpec = {
  id: string
  name: string
  category: 'Dissolve' | 'Motion' | 'Wipe' | 'Zoom' | 'Light' | 'Glitch'
}

export const TRANSITIONS_40: readonly TransitionSpec[] = [
  { id: 'none', name: 'None', category: 'Dissolve' },
  { id: 'cross-dissolve', name: 'Cross Dissolve', category: 'Dissolve' },
  { id: 'dip-black', name: 'Dip to Black', category: 'Dissolve' },
  { id: 'dip-white', name: 'Dip to White', category: 'Dissolve' },
  { id: 'film-dissolve', name: 'Film Dissolve', category: 'Dissolve' },
  { id: 'blur-dissolve', name: 'Blur Dissolve', category: 'Dissolve' },
  { id: 'luma-fade', name: 'Luma Fade', category: 'Dissolve' },
  { id: 'whip-left', name: 'Whip Pan Left', category: 'Motion' },
  { id: 'whip-right', name: 'Whip Pan Right', category: 'Motion' },
  { id: 'whip-up', name: 'Whip Pan Up', category: 'Motion' },
  { id: 'whip-down', name: 'Whip Pan Down', category: 'Motion' },
  { id: 'slide-left', name: 'Slide Left', category: 'Motion' },
  { id: 'slide-right', name: 'Slide Right', category: 'Motion' },
  { id: 'slide-up', name: 'Slide Up', category: 'Motion' },
  { id: 'slide-down', name: 'Slide Down', category: 'Motion' },
  { id: 'push-left', name: 'Push Left', category: 'Motion' },
  { id: 'push-right', name: 'Push Right', category: 'Motion' },
  { id: 'spin-cw', name: 'Spin Clockwise', category: 'Motion' },
  { id: 'spin-ccw', name: 'Spin Counter-CW', category: 'Motion' },
  { id: 'flip-x', name: '3D Flip Horizontal', category: 'Motion' },
  { id: 'flip-y', name: '3D Flip Vertical', category: 'Motion' },
  { id: 'zoom-in', name: 'Zoom In Punch', category: 'Zoom' },
  { id: 'zoom-out', name: 'Zoom Out Pull', category: 'Zoom' },
  { id: 'zoom-blur', name: 'Zoom Blur', category: 'Zoom' },
  { id: 'zoom-rotate', name: 'Zoom Rotate', category: 'Zoom' },
  { id: 'elastic-pop', name: 'Elastic Pop', category: 'Zoom' },
  { id: 'wipe-left', name: 'Linear Wipe Left', category: 'Wipe' },
  { id: 'wipe-right', name: 'Linear Wipe Right', category: 'Wipe' },
  { id: 'wipe-up', name: 'Linear Wipe Up', category: 'Wipe' },
  { id: 'wipe-down', name: 'Linear Wipe Down', category: 'Wipe' },
  { id: 'barn-doors', name: 'Barn Doors', category: 'Wipe' },
  { id: 'iris-circle', name: 'Iris Circle', category: 'Wipe' },
  { id: 'iris-diamond', name: 'Diamond Wipe', category: 'Wipe' },
  { id: 'clock-wipe', name: 'Clock Sweep', category: 'Wipe' },
  { id: 'split-vertical', name: 'Split Curtain', category: 'Wipe' },
  { id: 'flash-exposure', name: 'Exposure Flash', category: 'Light' },
  { id: 'film-burn', name: '35mm Film Burn', category: 'Light' },
  { id: 'light-sweep', name: 'Anamorphic Sweep', category: 'Light' },
  { id: 'glitch-cut', name: 'Digital Glitch', category: 'Glitch' },
  { id: 'rgb-split', name: 'RGB Chromatic Split', category: 'Glitch' },
  { id: 'scan-drop', name: 'VHS Tracking Drop', category: 'Glitch' },
] as const

// 41 Real Video Filters (Film, Retro, Light, Lens, Glitch, Stylize)
export type FilterSpec = {
  id: string
  name: string
  category: 'Film' | 'Retro' | 'Light' | 'Lens' | 'Glitch' | 'Stylize'
  css: (s: number) => string
}

export const FILTERS_41: readonly FilterSpec[] = [
  { id: 'none', name: 'Original', category: 'Film', css: () => '' },
  { id: 'cinema-soft', name: 'Cinema Soft', category: 'Film', css: (s) => `contrast(${1 + s * 0.14}) saturate(${1 - s * 0.12}) brightness(${1 + s * 0.04})` },
  { id: 'kodak-warm', name: 'Kodak Warm', category: 'Film', css: (s) => `sepia(${s * 0.28}) saturate(${1 + s * 0.25}) contrast(${1 + s * 0.12})` },
  { id: 'fuji-cool', name: 'Fuji Cool', category: 'Film', css: (s) => `hue-rotate(${-s * 12}deg) saturate(${1 + s * 0.18}) contrast(${1 + s * 0.1})` },
  { id: 'super-8', name: 'Super 8mm', category: 'Film', css: (s) => `sepia(${s * 0.36}) contrast(${1 + s * 0.22}) saturate(${1 - s * 0.15})` },
  { id: 'bw-silver', name: 'Silver B&W', category: 'Film', css: (s) => `grayscale(${s}) contrast(${1 + s * 0.32})` },
  { id: 'noir-crisp', name: 'Noir Crisp', category: 'Film', css: (s) => `grayscale(${s}) contrast(${1 + s * 0.55}) brightness(${1 - s * 0.1})` },
  { id: 'matte-fade', name: 'Matte Fade', category: 'Film', css: (s) => `contrast(${1 - s * 0.18}) brightness(${1 + s * 0.1}) saturate(${1 - s * 0.2})` },
  { id: 'teal-orange', name: 'Teal & Orange', category: 'Film', css: (s) => `contrast(${1 + s * 0.2}) saturate(${1 + s * 0.35}) hue-rotate(${-s * 8}deg)` },
  { id: 'vhs-94', name: 'VHS 1994', category: 'Retro', css: (s) => `saturate(${1 + s * 0.3}) contrast(${1 + s * 0.16}) sepia(${s * 0.18}) blur(${s * 0.5}px)` },
  { id: 'camcorder', name: 'MiniDV Cam', category: 'Retro', css: (s) => `contrast(${1 + s * 0.25}) saturate(${1 + s * 0.15}) hue-rotate(${s * 6}deg)` },
  { id: 'polaroid', name: 'Instant Polaroid', category: 'Retro', css: (s) => `sepia(${s * 0.32}) brightness(${1 + s * 0.08}) contrast(${1 - s * 0.08})` },
  { id: 'vintage-70s', name: '1970s Warmth', category: 'Retro', css: (s) => `sepia(${s * 0.45}) saturate(${1 + s * 0.2}) brightness(${1 + s * 0.05})` },
  { id: 'crt-phosphor', name: 'CRT Phosphor', category: 'Retro', css: (s) => `contrast(${1 + s * 0.3}) saturate(${1 + s * 0.4}) hue-rotate(${s * 14}deg)` },
  { id: 'sepia-archive', name: 'Sepia Archive', category: 'Retro', css: (s) => `sepia(${s * 0.85}) contrast(${1 + s * 0.1})` },
  { id: 'faded-print', name: 'Faded Print', category: 'Retro', css: (s) => `sepia(${s * 0.22}) contrast(${1 - s * 0.14}) brightness(${1 + s * 0.12})` },
  { id: 'sun-flare', name: 'Golden Flare', category: 'Light', css: (s) => `brightness(${1 + s * 0.18}) saturate(${1 + s * 0.3}) sepia(${s * 0.2})` },
  { id: 'dream-mist', name: 'Pro-Mist Dream', category: 'Light', css: (s) => `brightness(${1 + s * 0.12}) contrast(${1 - s * 0.12}) blur(${s * 0.7}px)` },
  { id: 'neon-glow', name: 'Neon Boost', category: 'Light', css: (s) => `saturate(${1 + s * 0.85}) contrast(${1 + s * 0.22}) brightness(${1 + s * 0.06})` },
  { id: 'high-key', name: 'High Key Studio', category: 'Light', css: (s) => `brightness(${1 + s * 0.24}) contrast(${1 - s * 0.06}) saturate(${1 - s * 0.08})` },
  { id: 'low-key', name: 'Low Key Shadow', category: 'Light', css: (s) => `brightness(${1 - s * 0.22}) contrast(${1 + s * 0.35})` },
  { id: 'moonlight', name: 'Moonlight Blue', category: 'Light', css: (s) => `brightness(${1 - s * 0.14}) saturate(${1 - s * 0.25}) hue-rotate(${-s * 24}deg)` },
  { id: 'sunset-amber', name: 'Sunset Amber', category: 'Light', css: (s) => `sepia(${s * 0.38}) saturate(${1 + s * 0.55}) hue-rotate(${-s * 10}deg)` },
  { id: 'soft-focus', name: 'Soft Focus', category: 'Lens', css: (s) => `blur(${s * 1.4}px) brightness(${1 + s * 0.06})` },
  { id: 'tilt-blur', name: 'Tilt-Shift Soft', category: 'Lens', css: (s) => `contrast(${1 + s * 0.18}) saturate(${1 + s * 0.28}) blur(${s * 0.45}px)` },
  { id: 'crisp-clarity', name: 'Crisp Clarity', category: 'Lens', css: (s) => `contrast(${1 + s * 0.28}) saturate(${1 + s * 0.14})` },
  { id: 'anamorphic-cool', name: 'Anamorphic Blue', category: 'Lens', css: (s) => `contrast(${1 + s * 0.2}) hue-rotate(${-s * 16}deg) saturate(${1 + s * 0.2})` },
  { id: 'macro-vivid', name: 'Macro Vivid', category: 'Lens', css: (s) => `saturate(${1 + s * 0.5}) contrast(${1 + s * 0.18})` },
  { id: 'lens-haze', name: 'Backlit Haze', category: 'Lens', css: (s) => `contrast(${1 - s * 0.22}) brightness(${1 + s * 0.15})` },
  { id: 'rgb-shift', name: 'RGB Chromatic', category: 'Glitch', css: (s) => `hue-rotate(${s * 28}deg) saturate(${1 + s * 0.7}) contrast(${1 + s * 0.25})` },
  { id: 'cyber-glitch', name: 'Cyber Glitch', category: 'Glitch', css: (s) => `hue-rotate(${-s * 45}deg) saturate(${1 + s * 0.9}) contrast(${1 + s * 0.32})` },
  { id: 'acid-invert', name: 'Solar Invert', category: 'Glitch', css: (s) => `invert(${s * 0.85}) hue-rotate(${s * 180}deg)` },
  { id: 'datamosh-hue', name: 'Datamosh Shift', category: 'Glitch', css: (s) => `hue-rotate(${s * 95}deg) contrast(${1 + s * 0.35}) saturate(${1 + s * 0.6})` },
  { id: 'thermal-cam', name: 'Thermal IR', category: 'Glitch', css: (s) => `hue-rotate(${s * 150}deg) saturate(${1 + s * 1.4}) contrast(${1 + s * 0.4})` },
  { id: 'night-vision', name: 'Night Vision', category: 'Glitch', css: (s) => `sepia(${s}) hue-rotate(${s * 78}deg) saturate(${1 + s * 1.2}) contrast(${1 + s * 0.25})` },
  { id: 'comic-pop', name: 'Comic Pop', category: 'Stylize', css: (s) => `contrast(${1 + s * 0.65}) saturate(${1 + s * 0.75})` },
  { id: 'duotone-ice', name: 'Duotone Ice', category: 'Stylize', css: (s) => `grayscale(${s * 0.8}) sepia(${s * 0.5}) hue-rotate(${s * 180}deg) saturate(${1 + s * 0.8})` },
  { id: 'duotone-rose', name: 'Duotone Rose', category: 'Stylize', css: (s) => `grayscale(${s * 0.7}) sepia(${s * 0.6}) hue-rotate(${-s * 45}deg) saturate(${1 + s * 0.8})` },
  { id: 'pastel-air', name: 'Pastel Air', category: 'Stylize', css: (s) => `brightness(${1 + s * 0.14}) contrast(${1 - s * 0.16}) saturate(${1 - s * 0.12})` },
  { id: 'emerald-noir', name: 'Emerald Matrix', category: 'Stylize', css: (s) => `hue-rotate(${s * 42}deg) contrast(${1 + s * 0.26}) saturate(${1 - s * 0.15})` },
  { id: 'crimson-drama', name: 'Crimson Drama', category: 'Stylize', css: (s) => `hue-rotate(${-s * 22}deg) contrast(${1 + s * 0.35}) saturate(${1 + s * 0.45})` },
  { id: 'editorial-clean', name: 'Editorial Clean', category: 'Stylize', css: (s) => `contrast(${1 + s * 0.12}) saturate(${1 - s * 0.08}) brightness(${1 + s * 0.05})` },
] as const

// 24 Real Procedural Visual Overlays
export const OVERLAYS_24: readonly { id: string; name: string; kind: string; gradient: string }[] = [
  { id: 'none', name: 'None', kind: 'Clean', gradient: 'none' },
  { id: 'leak-warm', name: 'Warm Light Leak', kind: 'Light', gradient: 'radial-gradient(circle at 12% 22%, rgba(255,140,66,0.58), transparent 55%)' },
  { id: 'leak-magenta', name: 'Magenta Leak', kind: 'Light', gradient: 'radial-gradient(circle at 86% 18%, rgba(255,64,160,0.52), transparent 52%)' },
  { id: 'leak-cyan', name: 'Anamorphic Flare', kind: 'Light', gradient: 'linear-gradient(90deg, transparent 5%, rgba(92,188,255,0.42) 50%, transparent 95%)' },
  { id: 'leak-gold', name: 'Golden Horizon', kind: 'Light', gradient: 'linear-gradient(0deg, rgba(255,184,77,0.45) 0%, transparent 48%)' },
  { id: 'leak-prism', name: 'Prism Rainbow', kind: 'Light', gradient: 'linear-gradient(125deg, rgba(255,88,88,0.28), rgba(255,220,88,0.22), rgba(88,210,255,0.28))' },
  { id: 'leak-sunset', name: 'Sunset Edge', kind: 'Light', gradient: 'radial-gradient(circle at 92% 82%, rgba(255,94,58,0.55), transparent 56%)' },
  { id: 'vhs-lines', name: 'VHS Scanlines', kind: 'Retro', gradient: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.09) 0px, rgba(255,255,255,0.09) 1px, transparent 1px, transparent 4px)' },
  { id: 'crt-grid', name: 'CRT Aperture', kind: 'Retro', gradient: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, transparent 2px, transparent 4px)' },
  { id: 'film-bars', name: '2.39:1 Cinema Bars', kind: 'Frame', gradient: 'linear-gradient(180deg, #000 0%, #000 11%, transparent 11%, transparent 89%, #000 89%, #000 100%)' },
  { id: 'split-bars', name: '1.85:1 Matte Bars', kind: 'Frame', gradient: 'linear-gradient(180deg, #000 0%, #000 6%, transparent 6%, transparent 94%, #000 94%, #000 100%)' },
  { id: 'rec-frame', name: 'Viewfinder Corners', kind: 'Frame', gradient: 'radial-gradient(circle, transparent 62%, rgba(0,0,0,0.42) 100%)' },
  { id: 'vignette-deep', name: 'Cinema Vignette', kind: 'Frame', gradient: 'radial-gradient(ellipse at center, transparent 48%, rgba(0,0,0,0.72) 100%)' },
  { id: 'vignette-white', name: 'Dream White Edge', kind: 'Frame', gradient: 'radial-gradient(ellipse at center, transparent 52%, rgba(255,255,255,0.42) 100%)' },
  { id: 'dust-fine', name: '35mm Dust & Halos', kind: 'Film', gradient: 'radial-gradient(circle at 24% 38%, rgba(255,255,255,0.22) 0 2px, transparent 3px), radial-gradient(circle at 74% 66%, rgba(255,255,255,0.18) 0 2px, transparent 3px)' },
  { id: 'bokeh-warm', name: 'Warm Bokeh', kind: 'Atmosphere', gradient: 'radial-gradient(circle at 20% 30%, rgba(255,214,140,0.34) 0 18%, transparent 22%), radial-gradient(circle at 78% 70%, rgba(255,176,120,0.28) 0 22%, transparent 26%)' },
  { id: 'bokeh-cool', name: 'City Night Bokeh', kind: 'Atmosphere', gradient: 'radial-gradient(circle at 18% 72%, rgba(110,180,255,0.34) 0 16%, transparent 20%), radial-gradient(circle at 82% 28%, rgba(168,132,255,0.3) 0 18%, transparent 22%)' },
  { id: 'fog-bottom', name: 'Low Studio Mist', kind: 'Atmosphere', gradient: 'linear-gradient(0deg, rgba(220,232,248,0.36) 0%, transparent 45%)' },
  { id: 'rain-streaks', name: 'Rain Streaks', kind: 'Atmosphere', gradient: 'repeating-linear-gradient(108deg, rgba(200,224,255,0.12) 0 1px, transparent 1px 18px)' },
  { id: 'duotone-sky', name: 'Sky Wash', kind: 'Color', gradient: 'linear-gradient(180deg, rgba(141,181,253,0.34) 0%, rgba(178,206,255,0.08) 100%)' },
  { id: 'duotone-sunset', name: 'Coral Dusk', kind: 'Color', gradient: 'linear-gradient(135deg, rgba(255,107,107,0.3) 0%, rgba(78,84,200,0.32) 100%)' },
  { id: 'emerald-tint', name: 'Emerald Haze', kind: 'Color', gradient: 'linear-gradient(160deg, rgba(16,185,129,0.26) 0%, transparent 65%)' },
  { id: 'halftone-dots', name: 'Editorial Halftone', kind: 'Graphic', gradient: 'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)' },
  { id: 'grid-guide', name: 'Blueprint Grid', kind: 'Graphic', gradient: 'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)' },
  { id: 'burn-corner', name: 'Edge Burn', kind: 'Film', gradient: 'radial-gradient(circle at 0% 100%, rgba(255,96,32,0.54), transparent 46%)' },
] as const

// 60 Bundled MIT Animated SVG Stickers (100% Free Local — Zero Paid Keys)
export type SvgSticker = {
  id: string
  name: string
  category: 'Callouts' | 'Badges' | 'Reactions' | 'Arrows' | 'Shapes' | 'Creator'
  svg: string
}

const makeSticker = (
  id: string,
  name: string,
  category: SvgSticker['category'],
  body: string,
  viewBox = '0 0 64 64',
): SvgSticker => ({
  id,
  name,
  category,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none">${body}</svg>`,
})

export const SVG_STICKERS_60: readonly SvgSticker[] = [
  // Arrows (10)
  makeSticker('arrow-right', 'Arrow Right', 'Arrows', '<path d="M10 32h40m0 0-14-14m14 14-14 14" stroke="#F1F4F6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('arrow-left', 'Arrow Left', 'Arrows', '<path d="M54 32H14m0 0 14-14M14 32l14 14" stroke="#F1F4F6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('arrow-up', 'Arrow Up', 'Arrows', '<path d="M32 54V14m0 0L18 28m14-14 14 14" stroke="#8DB5FD" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('arrow-down', 'Arrow Down', 'Arrows', '<path d="M32 10v40m0 0 14-14M32 50 18 36" stroke="#8DB5FD" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('arrow-curve', 'Curved Pointer', 'Arrows', '<path d="M12 48C14 24 30 16 50 20m0 0-10-8m10 8-9 9" stroke="#FDE047" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('arrow-loop', 'Loop Arrow', 'Arrows', '<path d="M16 44c6-20 26-26 32-12 4 10-8 16-14 8" stroke="#6EE7B7" stroke-width="4.5" stroke-linecap="round"/>'),
  makeSticker('arrow-double', 'Double Chevron', 'Arrows', '<path d="M16 18l14 14-14 14M34 18l14 14-14 14" stroke="#F1F4F6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('arrow-diag', 'Diagonal Trend', 'Arrows', '<path d="M14 50 50 14m0 0H26m24 0v24" stroke="#6EE7B7" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('arrow-bounce', 'Tap Down', 'Arrows', '<path d="M32 12v34m-12-10 12 12 12-12" stroke="#F97316" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('arrow-circle', 'Refresh Loop', 'Arrows', '<path d="M48 24a18 18 0 1 0 2 14m-2-14h-10m10 0V14" stroke="#8DB5FD" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  // Badges (10)
  makeSticker('badge-new', 'NEW Tag', 'Badges', '<rect x="4" y="18" width="56" height="28" rx="14" fill="#1D1F23" stroke="#F1F4F6" stroke-width="2.5"/><text x="32" y="37" text-anchor="middle" fill="#F1F4F6" font-size="14" font-family="Inter,sans-serif" font-weight="700">NEW</text>'),
  makeSticker('badge-live', 'LIVE Dot', 'Badges', '<rect x="4" y="18" width="56" height="28" rx="14" fill="#EF4444"/><circle cx="17" cy="32" r="4" fill="#FFF"/><text x="38" y="37" text-anchor="middle" fill="#FFF" font-size="12" font-family="Inter,sans-serif" font-weight="700">LIVE</text>'),
  makeSticker('badge-pro', 'PRO Stamp', 'Badges', '<rect x="6" y="18" width="52" height="28" rx="8" fill="#8DB5FD"/><text x="32" y="37" text-anchor="middle" fill="#111417" font-size="14" font-family="Inter,sans-serif" font-weight="700">PRO</text>'),
  makeSticker('badge-4k', '4K UHD', 'Badges', '<rect x="8" y="18" width="48" height="28" rx="7" fill="#111417" stroke="#8DB5FD" stroke-width="2.5"/><text x="32" y="37" text-anchor="middle" fill="#F1F4F6" font-size="14" font-family="Inter,sans-serif" font-weight="700">4K</text>'),
  makeSticker('badge-rec', 'REC Indicator', 'Badges', '<circle cx="16" cy="32" r="7" fill="#EF4444"/><text x="41" y="37" text-anchor="middle" fill="#F1F4F6" font-size="14" font-family="Inter,sans-serif" font-weight="700">REC</text>'),
  makeSticker('badge-tip', 'TIP Pill', 'Badges', '<rect x="8" y="18" width="48" height="28" rx="14" fill="#FDE047"/><text x="32" y="37" text-anchor="middle" fill="#111417" font-size="13" font-family="Inter,sans-serif" font-weight="700">TIP</text>'),
  makeSticker('badge-top', 'TOP 1', 'Badges', '<rect x="6" y="18" width="52" height="28" rx="8" fill="#6EE7B7"/><text x="32" y="37" text-anchor="middle" fill="#111417" font-size="13" font-family="Inter,sans-serif" font-weight="700">#1</text>'),
  makeSticker('badge-free', 'FREE Tag', 'Badges', '<rect x="4" y="18" width="56" height="28" rx="8" fill="#F1F4F6"/><text x="32" y="37" text-anchor="middle" fill="#111417" font-size="13" font-family="Inter,sans-serif" font-weight="700">FREE</text>'),
  makeSticker('badge-hot', 'HOT Badge', 'Badges', '<rect x="8" y="18" width="48" height="28" rx="14" fill="#F97316"/><text x="32" y="37" text-anchor="middle" fill="#FFF" font-size="13" font-family="Inter,sans-serif" font-weight="700">HOT</text>'),
  makeSticker('badge-save', 'SAVE Pill', 'Badges', '<rect x="4" y="18" width="56" height="28" rx="14" fill="#3B82F6"/><text x="32" y="37" text-anchor="middle" fill="#FFF" font-size="12" font-family="Inter,sans-serif" font-weight="700">SAVE</text>'),
  // Reactions (10)
  makeSticker('react-star', 'Gold Star', 'Reactions', '<path d="m32 8 7.4 15 16.6 2.4-12 11.7 2.8 16.5L32 45.8 17.2 53.6 20 37.1 8 25.4 24.6 23 32 8Z" fill="#FACC15"/>'),
  makeSticker('react-heart', 'Pulse Heart', 'Reactions', '<path d="M32 54S10 40.5 10 23.5A11.5 11.5 0 0 1 32 18a11.5 11.5 0 0 1 22 5.5C54 40.5 32 54 32 54Z" fill="#F43F5E"/>'),
  makeSticker('react-bolt', 'Lightning Bolt', 'Reactions', '<path d="M36 6 14 36h16l-4 22 24-30H34l2-22Z" fill="#FDE047"/>'),
  makeSticker('react-fire', 'Flame', 'Reactions', '<path d="M34 8c4 10-4 15-4 21 0 4 3 6 6 6 5 0 8-5 8-12 6 6 8 13 8 19a20 20 0 1 1-40 0c0-13 10-24 22-34Z" fill="#FB923C"/>'),
  makeSticker('react-check', 'Verified Check', 'Reactions', '<circle cx="32" cy="32" r="24" fill="#22C55E"/><path d="m20 33 8 8 16-18" stroke="#FFF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('react-cross', 'Alert Cross', 'Reactions', '<circle cx="32" cy="32" r="24" fill="#EF4444"/><path d="m22 22 20 20m0-20L22 42" stroke="#FFF" stroke-width="5" stroke-linecap="round"/>'),
  makeSticker('react-crown', 'Crown', 'Reactions', '<path d="M10 46 14 20l12 12 6-16 6 16 12-12 4 26H10Z" fill="#FACC15"/>'),
  makeSticker('react-spark', 'Four-Point Spark', 'Reactions', '<path d="M32 6c2 16 10 24 26 26-16 2-24 10-26 26-2-16-10-24-26-26 16-2 24-10 26-26Z" fill="#8DB5FD"/>'),
  makeSticker('react-smile', 'Happy Face', 'Reactions', '<circle cx="32" cy="32" r="24" fill="#FACC15"/><circle cx="23" cy="27" r="3" fill="#111417"/><circle cx="41" cy="27" r="3" fill="#111417"/><path d="M21 38c3 6 19 6 22 0" stroke="#111417" stroke-width="3.5" stroke-linecap="round"/>'),
  makeSticker('react-trophy', 'Trophy', 'Reactions', '<path d="M18 12h28v14a14 14 0 0 1-28 0V12Zm14 28v10m-10 0h20" stroke="#FACC15" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  // Callouts (10)
  makeSticker('call-bubble', 'Speech Bubble', 'Callouts', '<path d="M10 14h44a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H26l-12 8v-8h-4a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4Z" fill="#F1F4F6"/>'),
  makeSticker('call-circle', 'Focus Ring', 'Callouts', '<circle cx="32" cy="32" r="24" stroke="#EF4444" stroke-width="5" stroke-dasharray="10 6"/>'),
  makeSticker('call-underline', 'Hand Underline', 'Callouts', '<path d="M6 40c16-6 36-6 52-2" stroke="#FDE047" stroke-width="6" stroke-linecap="round"/>'),
  makeSticker('call-bracket', 'Corner Bracket', 'Callouts', '<path d="M10 22V10h12M54 22V10H42M10 42v12h12M54 42v12H42" stroke="#F1F4F6" stroke-width="4" stroke-linecap="round"/>'),
  makeSticker('call-target', 'Crosshair Target', 'Callouts', '<circle cx="32" cy="32" r="18" stroke="#8DB5FD" stroke-width="3.5"/><path d="M32 6v12m0 28v12M6 32h12m28 0h12" stroke="#8DB5FD" stroke-width="3.5" stroke-linecap="round"/>'),
  makeSticker('call-pin', 'Map Pin', 'Callouts', '<path d="M32 56s16-14 16-28a16 16 0 1 0-32 0c0 14 16 28 16 28Z" fill="#EF4444"/><circle cx="32" cy="28" r="6" fill="#FFF"/>'),
  makeSticker('call-quote', 'Quote Marks', 'Callouts', '<path d="M14 28h12v14H14V28Zm0 0c0-8 4-12 10-14m14 14h12v14H38V28Zm0 0c0-8 4-12 10-14" stroke="#8DB5FD" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('call-alert', 'Info Burst', 'Callouts', '<circle cx="32" cy="32" r="24" fill="#F59E0B"/><path d="M32 20v15m0 7v2" stroke="#111417" stroke-width="5" stroke-linecap="round"/>'),
  makeSticker('call-tag', 'Price Tag', 'Callouts', '<path d="M10 32 32 10h22v22L32 54 10 32Z" stroke="#6EE7B7" stroke-width="4" stroke-linejoin="round"/><circle cx="43" cy="21" r="3" fill="#6EE7B7"/>'),
  makeSticker('call-flag', 'Chapter Flag', 'Callouts', '<path d="M16 54V12h28l-6 11 6 11H16" stroke="#F1F4F6" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'),
  // Shapes (10)
  makeSticker('shape-circle', 'Minimal Ring', 'Shapes', '<circle cx="32" cy="32" r="23" stroke="#F1F4F6" stroke-width="4.5"/>'),
  makeSticker('shape-square', 'Rounded Frame', 'Shapes', '<rect x="10" y="10" width="44" height="44" rx="10" stroke="#8DB5FD" stroke-width="4.5"/>'),
  makeSticker('shape-triangle', 'Play Triangle', 'Shapes', '<path d="M18 12 52 32 18 52V12Z" fill="#F1F4F6"/>'),
  makeSticker('shape-diamond', 'Diamond', 'Shapes', '<path d="M32 8 56 32 32 56 8 32 32 8Z" stroke="#6EE7B7" stroke-width="4.5"/>'),
  makeSticker('shape-hex', 'Hexagon', 'Shapes', '<path d="M32 6 54 19v26L32 58 10 45V19L32 6Z" stroke="#A78BFA" stroke-width="4.5"/>'),
  makeSticker('shape-wave', 'Sine Wave', 'Shapes', '<path d="M6 32c8-16 18-16 26 0s18 16 26 0" stroke="#8DB5FD" stroke-width="5" stroke-linecap="round"/>'),
  makeSticker('shape-dots', 'Dot Matrix', 'Shapes', '<circle cx="16" cy="20" r="4" fill="#F1F4F6"/><circle cx="32" cy="20" r="4" fill="#F1F4F6"/><circle cx="48" cy="20" r="4" fill="#F1F4F6"/><circle cx="16" cy="44" r="4" fill="#8DB5FD"/><circle cx="32" cy="44" r="4" fill="#8DB5FD"/><circle cx="48" cy="44" r="4" fill="#8DB5FD"/>'),
  makeSticker('shape-bars', 'Equalizer Bars', 'Shapes', '<rect x="10" y="28" width="8" height="24" rx="4" fill="#8DB5FD"/><rect x="28" y="12" width="8" height="40" rx="4" fill="#F1F4F6"/><rect x="46" y="22" width="8" height="30" rx="4" fill="#6EE7B7"/>'),
  makeSticker('shape-burst', 'Sunburst', 'Shapes', '<path d="M32 6v10m0 32v10M6 32h10m32 0h10M14 14l7 7m22 22 7 7M50 14l-7 7M21 43l-7 7" stroke="#FACC15" stroke-width="4" stroke-linecap="round"/>'),
  makeSticker('shape-ribbon', 'Progress Bar', 'Shapes', '<rect x="6" y="26" width="52" height="12" rx="6" fill="rgba(255,255,255,0.2)"/><rect x="6" y="26" width="34" height="12" rx="6" fill="#8DB5FD"/>'),
  // Creator (10)
  makeSticker('creator-sub', 'Subscribe Bell', 'Creator', '<path d="M32 10a14 14 0 0 0-14 14v12l-4 6h36l-4-6V24a14 14 0 0 0-14-14Zm-4 38a4 4 0 0 0 8 0" stroke="#FACC15" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('creator-mic', 'Podcast Mic', 'Creator', '<rect x="24" y="10" width="16" height="26" rx="8" stroke="#F1F4F6" stroke-width="4"/><path d="M16 30a16 16 0 0 0 32 0M32 46v10m-8 0h16" stroke="#F1F4F6" stroke-width="4" stroke-linecap="round"/>'),
  makeSticker('creator-cam', 'Cinema Camera', 'Creator', '<rect x="8" y="20" width="34" height="24" rx="5" stroke="#8DB5FD" stroke-width="4"/><path d="m42 28 14-8v24l-14-8" stroke="#8DB5FD" stroke-width="4" stroke-linejoin="round"/>'),
  makeSticker('creator-link', 'Link in Bio', 'Creator', '<path d="M26 38 38 26m-16 4-4 4a9 9 0 0 0 13 13l4-4m5-19 4-4a9 9 0 0 1 13 13l-4 4" stroke="#6EE7B7" stroke-width="4" stroke-linecap="round"/>'),
  makeSticker('creator-share', 'Share Arrow', 'Creator', '<path d="M38 14 54 28 38 42V33c-14 0-22 5-28 15 2-15 11-25 28-25v-9Z" fill="#8DB5FD"/>'),
  makeSticker('creator-clock', 'Timer Clock', 'Creator', '<circle cx="32" cy="34" r="20" stroke="#F1F4F6" stroke-width="4"/><path d="M32 22v12l8 5M26 8h12" stroke="#F1F4F6" stroke-width="4" stroke-linecap="round"/>'),
  makeSticker('creator-music', 'Music Note', 'Creator', '<path d="M24 46V16l24-4v30" stroke="#A78BFA" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19" cy="46" r="5" fill="#A78BFA"/><circle cx="43" cy="42" r="5" fill="#A78BFA"/>'),
  makeSticker('creator-cut', 'Clapperboard', 'Creator', '<rect x="10" y="20" width="44" height="32" rx="5" stroke="#F1F4F6" stroke-width="4"/><path d="M10 28h44M20 20l6 8M34 20l6 8" stroke="#F1F4F6" stroke-width="4"/>'),
  makeSticker('creator-vol', 'Sound On', 'Creator', '<path d="M12 26h10l12-10v32L22 38H12V26Zm30-4a12 12 0 0 1 0 20" stroke="#6EE7B7" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'),
  makeSticker('creator-part', 'Part 1/2', 'Creator', '<rect x="6" y="18" width="52" height="28" rx="8" fill="#1D1F23" stroke="#8DB5FD" stroke-width="2.5"/><text x="32" y="37" text-anchor="middle" fill="#F1F4F6" font-size="12" font-family="Inter,sans-serif" font-weight="700">PART 1</text>'),
] as const

// 30 Motion Graphics Templates (Lower Thirds, Title Cards, Callouts, Overlays)
export type MotionTemplateSpec = {
  id: string
  name: string
  category: 'Lower Third' | 'Title' | 'Social' | 'Editorial' | 'Tech'
  subtitle: string
}

export const MOTION_TEMPLATES_30: readonly MotionTemplateSpec[] = [
  { id: 'none', name: 'None', category: 'Title', subtitle: 'No motion graphic' },
  { id: 'lt-minimal', name: 'Apple Minimal Lower Third', category: 'Lower Third', subtitle: 'Clean glass bar · bottom-left' },
  { id: 'lt-news', name: 'Breaking Ticker', category: 'Lower Third', subtitle: 'Live broadcast ribbon' },
  { id: 'lt-podcast', name: 'Speaker Nameplate', category: 'Lower Third', subtitle: 'Guest name + role badge' },
  { id: 'lt-kinetic', name: 'Kinetic Line Reveal', category: 'Lower Third', subtitle: 'Slide-in accent rule' },
  { id: 'lt-doc', name: 'Documentary Date & Place', category: 'Lower Third', subtitle: 'Mono location stamp' },
  { id: 'lt-chapter', name: 'Chapter Pill', category: 'Lower Third', subtitle: 'Section 01 indicator' },
  { id: 'title-hero', name: 'Cinematic Center Title', category: 'Title', subtitle: 'Wide tracking display' },
  { id: 'title-split', name: 'Split Curtain Title', category: 'Title', subtitle: 'Horizontal mask reveal' },
  { id: 'title-editorial', name: 'Magazine Cover Title', category: 'Title', subtitle: 'Bold serif/sans contrast' },
  { id: 'title-box', name: 'Framed Box Intro', category: 'Title', subtitle: 'Architectural outline' },
  { id: 'title-type', name: 'Terminal Typewriter', category: 'Title', subtitle: 'Blinking cursor intro' },
  { id: 'title-stack', name: 'Vertical Stack Opener', category: 'Title', subtitle: 'Three-line kinetic stack' },
  { id: 'soc-subscribe', name: 'Subscribe & Bell Bar', category: 'Social', subtitle: 'Bottom pill prompt' },
  { id: 'soc-handle', name: 'Creator Handle Tag', category: 'Social', subtitle: '@username floating tag' },
  { id: 'soc-follow', name: 'Follow CTA Card', category: 'Social', subtitle: 'Short-form end card' },
  { id: 'soc-link', name: 'Link in Bio Pointer', category: 'Social', subtitle: 'Animated lower callout' },
  { id: 'soc-comment', name: 'Comment Prompt', category: 'Social', subtitle: 'Engagement question card' },
  { id: 'soc-part', name: 'Series Episode Badge', category: 'Social', subtitle: 'Top-left Ep. 01 badge' },
  { id: 'ed-quote', name: 'Pull Quote Frame', category: 'Editorial', subtitle: 'Highlight quote overlay' },
  { id: 'ed-stat', name: 'Big Number Metric', category: 'Editorial', subtitle: 'Data callout counter' },
  { id: 'ed-compare', name: 'Before / After Labels', category: 'Editorial', subtitle: 'Dual corner headers' },
  { id: 'ed-list', name: '3-Point Checklist', category: 'Editorial', subtitle: 'Tutorial step overlay' },
  { id: 'ed-credits', name: 'Rolling End Credits', category: 'Editorial', subtitle: 'Clean cinema outro' },
  { id: 'ed-timecode', name: 'SMPTE Timecode HUD', category: 'Editorial', subtitle: 'Live running TC stamp' },
  { id: 'tech-progress', name: 'Top Progress Line', category: 'Tech', subtitle: 'Playback completion bar' },
  { id: 'tech-countdown', name: '3-2-1 Countdown', category: 'Tech', subtitle: 'Kinetic opener timer' },
  { id: 'tech-waveform', name: 'Audio Spectrum Bar', category: 'Tech', subtitle: 'Reactive sound bars' },
  { id: 'tech-callout', name: 'Tracked Spec Pointer', category: 'Tech', subtitle: 'Product feature line' },
  { id: 'tech-rec-hud', name: 'Cinema Camera HUD', category: 'Tech', subtitle: 'REC · 4K · 24fps frame' },
  { id: 'tech-glass-card', name: 'Product Spec Card', category: 'Tech', subtitle: 'Floating frosted glass' },
] as const

export function getFilterCss(filterId: string, strength: number, skinSmooth = 0): string {
  const spec = FILTERS_41.find((f) => f.id === filterId)
  const parts: string[] = []
  if (spec && filterId !== 'none' && strength > 0.01) {
    const s = clamp(strength, 0, 1)
    const css = spec.css(s)
    if (css) parts.push(css)
  }
  if (skinSmooth > 0.01) {
    parts.push(`blur(${(skinSmooth * 0.65).toFixed(2)}px) contrast(${(1 - skinSmooth * 0.04).toFixed(3)})`)
  }
  return parts.join(' ')
}

export function getMaskClipPath(mask: VisualEffects['mask']): string | undefined {
  if (!mask || mask.shape === 'none') return undefined
  const cx = Math.round(mask.x * 100)
  const cy = Math.round(mask.y * 100)
  const r = Math.round(mask.scale * 50)
  if (mask.shape === 'circle') return `circle(${r}% at ${cx}% ${cy}%)`
  if (mask.shape === 'rect') {
    const insetX = Math.max(0, 50 - r)
    const insetY = Math.max(0, 50 - r)
    return `inset(${insetY}% ${insetX}% ${insetY}% ${insetX}%)`
  }
  if (mask.shape === 'rounded') {
    const inset = Math.max(0, 50 - r)
    return `inset(${inset}% round 24px)`
  }
  if (mask.shape === 'split') {
    return mask.invert ? `inset(0 0 0 ${cx}%)` : `inset(0 ${100 - cx}% 0 0)`
  }
  if (mask.shape === 'star') {
    return 'polygon(50% 6%, 61% 35%, 92% 35%, 67% 54%, 76% 85%, 50% 66%, 24% 85%, 33% 54%, 8% 35%, 39% 35%)'
  }
  return undefined
}

// Live transition evaluator for Viewer preview at playback time `t`
export function evaluateTransitionStyle(
  visuals: VisualEffects | undefined,
  t: number,
  start: number,
  end: number,
): { opacity: number; transform: string; filter: string; clipPath?: string } {
  if (!visuals) return { opacity: 1, transform: '', filter: '' }
  const dur = clamp(visuals.transitionDuration || 0.6, 0.15, 3)
  let progress = 1
  let activeId = 'none'

  if (visuals.transitionIn !== 'none' && t - start < dur) {
    progress = clamp((t - start) / dur, 0, 1)
    activeId = visuals.transitionIn
  } else if (visuals.transitionOut !== 'none' && end - t < dur) {
    progress = clamp((end - t) / dur, 0, 1)
    activeId = visuals.transitionOut
  }

  if (activeId === 'none' || progress >= 0.999) {
    return { opacity: visuals.opacity ?? 1, transform: '', filter: '' }
  }

  const p = progress
  const inv = 1 - p
  const baseOpacity = visuals.opacity ?? 1

  if (activeId === 'cross-dissolve' || activeId === 'film-dissolve' || activeId === 'luma-fade') {
    return { opacity: baseOpacity * p, transform: '', filter: '' }
  }
  if (activeId === 'dip-black') {
    return { opacity: baseOpacity, transform: '', filter: `brightness(${p.toFixed(3)})` }
  }
  if (activeId === 'dip-white' || activeId === 'flash-exposure') {
    return { opacity: baseOpacity, transform: '', filter: `brightness(${(1 + inv * 2.2).toFixed(3)})` }
  }
  if (activeId === 'blur-dissolve' || activeId === 'zoom-blur') {
    return {
      opacity: baseOpacity * p,
      transform: activeId === 'zoom-blur' ? `scale(${(1 + inv * 0.28).toFixed(3)})` : '',
      filter: `blur(${(inv * 12).toFixed(1)}px)`,
    }
  }
  if (activeId === 'whip-left' || activeId === 'slide-left' || activeId === 'push-left') {
    return {
      opacity: baseOpacity,
      transform: `translateX(${(inv * 100).toFixed(1)}%)`,
      filter: activeId === 'whip-left' ? `blur(${(inv * 6).toFixed(1)}px)` : '',
    }
  }
  if (activeId === 'whip-right' || activeId === 'slide-right' || activeId === 'push-right') {
    return {
      opacity: baseOpacity,
      transform: `translateX(${(-inv * 100).toFixed(1)}%)`,
      filter: activeId === 'whip-right' ? `blur(${(inv * 6).toFixed(1)}px)` : '',
    }
  }
  if (activeId === 'whip-up' || activeId === 'slide-up') {
    return { opacity: baseOpacity, transform: `translateY(${(inv * 100).toFixed(1)}%)`, filter: '' }
  }
  if (activeId === 'whip-down' || activeId === 'slide-down') {
    return { opacity: baseOpacity, transform: `translateY(${(-inv * 100).toFixed(1)}%)`, filter: '' }
  }
  if (activeId === 'zoom-in' || activeId === 'elastic-pop') {
    return { opacity: baseOpacity * Math.min(1, p * 1.4), transform: `scale(${(0.55 + p * 0.45).toFixed(3)})`, filter: '' }
  }
  if (activeId === 'zoom-out') {
    return { opacity: baseOpacity * Math.min(1, p * 1.4), transform: `scale(${(1.45 - p * 0.45).toFixed(3)})`, filter: '' }
  }
  if (activeId === 'spin-cw' || activeId === 'zoom-rotate') {
    return { opacity: baseOpacity * p, transform: `scale(${(0.7 + p * 0.3).toFixed(3)}) rotate(${(inv * 90).toFixed(1)}deg)`, filter: '' }
  }
  if (activeId === 'spin-ccw') {
    return { opacity: baseOpacity * p, transform: `scale(${(0.7 + p * 0.3).toFixed(3)}) rotate(${(-inv * 90).toFixed(1)}deg)`, filter: '' }
  }
  if (activeId === 'flip-x') {
    return { opacity: baseOpacity, transform: `scaleX(${Math.max(0.05, p).toFixed(3)})`, filter: '' }
  }
  if (activeId === 'flip-y') {
    return { opacity: baseOpacity, transform: `scaleY(${Math.max(0.05, p).toFixed(3)})`, filter: '' }
  }
  if (activeId === 'wipe-left') {
    return { opacity: baseOpacity, transform: '', filter: '', clipPath: `inset(0 0 0 ${(inv * 100).toFixed(1)}%)` }
  }
  if (activeId === 'wipe-right') {
    return { opacity: baseOpacity, transform: '', filter: '', clipPath: `inset(0 ${(inv * 100).toFixed(1)}% 0 0)` }
  }
  if (activeId === 'wipe-up') {
    return { opacity: baseOpacity, transform: '', filter: '', clipPath: `inset(${(inv * 100).toFixed(1)}% 0 0 0)` }
  }
  if (activeId === 'wipe-down') {
    return { opacity: baseOpacity, transform: '', filter: '', clipPath: `inset(0 0 ${(inv * 100).toFixed(1)}% 0)` }
  }
  if (activeId === 'barn-doors' || activeId === 'split-vertical') {
    const edge = (inv * 50).toFixed(1)
    return { opacity: baseOpacity, transform: '', filter: '', clipPath: `inset(0 ${edge}% 0 ${edge}%)` }
  }
  if (activeId === 'iris-circle' || activeId === 'clock-wipe') {
    return { opacity: baseOpacity, transform: '', filter: '', clipPath: `circle(${(p * 75).toFixed(1)}% at 50% 50%)` }
  }
  if (activeId === 'iris-diamond') {
    const r = p * 80
    return {
      opacity: baseOpacity,
      transform: '',
      filter: '',
      clipPath: `polygon(50% ${50 - r}%, ${50 + r}% 50%, 50% ${50 + r}%, ${50 - r}% 50%)`,
    }
  }
  if (activeId === 'film-burn' || activeId === 'light-sweep') {
    return { opacity: baseOpacity, transform: '', filter: `brightness(${(1 + inv * 1.4).toFixed(2)}) sepia(${(inv * 0.8).toFixed(2)}) saturate(${(1 + inv * 1.5).toFixed(2)})` }
  }
  if (activeId === 'glitch-cut' || activeId === 'rgb-split' || activeId === 'scan-drop') {
    return {
      opacity: baseOpacity,
      transform: `translateX(${(Math.sin(inv * 40) * inv * 14).toFixed(1)}px)`,
      filter: `hue-rotate(${(inv * 90).toFixed(0)}deg) contrast(${(1 + inv * 0.8).toFixed(2)})`,
    }
  }
  return { opacity: baseOpacity * p, transform: '', filter: '' }
}
