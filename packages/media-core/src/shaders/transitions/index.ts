// Cinema WebGL2 Transitions Registry
// Combines Vysmo Visual Primitives (MIT — 60 endpoint-correct transitions)
// and curated GL Transitions (MIT — DirectionalWarp, SimpleZoom, GlitchMemories, Swirl).

import glTransitionsMeta from './gl-transitions.json' with { type: 'json' }

export type TransitionCategory = 'Dissolve' | 'Motion' | 'Zoom' | 'Wipe' | 'Light' | 'Glitch' | 'Cinema'

export type TransitionUniformSpec = Record<string, number | number[]>

export type TransitionShaderSpec = {
  id: string
  name: string
  category: TransitionCategory
  source: 'vysmo' | 'gl-transitions'
  license: 'MIT'
  shaderModule: string
  uniforms: TransitionUniformSpec
  glslBody: string
}

const TRANSITION_HEADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float uProgress;
uniform float uParamA;
uniform float uParamB;
uniform vec2 uDirection;
vec4 getFromColor(vec2 uv) { return texture(uFrom, clamp(uv, 0.0, 1.0)); }
vec4 getToColor(vec2 uv) { return texture(uTo, clamp(uv, 0.0, 1.0)); }
`

const GL_TRANSITION_BODIES: Record<string, string> = {
  'gl-directional-warp': `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  vec2 v = normalize(uDirection);
  vec2 d = v * sign(v);
  float smoothness = max(0.05, uParamA);
  float m = smoothstep(-smoothness, 0.0, v.x * vUv.x + v.y * vUv.y - (d.x - 0.5 + d.y - 0.5) - p * (1.0 + smoothness));
  vec2 uvFrom = (vUv - 0.5) * (1.0 - m) + 0.5;
  vec2 uvTo = (vUv - 0.5) * m + 0.5;
  fragColor = mix(getFromColor(uvFrom), getToColor(uvTo), m);
}`,
  'gl-simple-zoom': `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  float q = clamp(uParamA, 0.2, 1.0);
  float nQuick = clamp(q, 0.2, 1.0);
  vec2 zoomed = 0.5 + (vUv - 0.5) * (1.0 - smoothstep(0.0, nQuick, p) * 0.65);
  fragColor = mix(getFromColor(zoomed), getToColor(vUv), smoothstep(nQuick - 0.2, 1.0, p));
}`,
  'gl-glitch-memories': `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  vec2 block = floor(vUv * vec2(16.0, 12.0));
  vec2 uvNoise = block / vec2(64.0);
  uvNoise += floor(vec2(p * 1200.0) * vec2(1234.0, 3543.0)) / vec2(64.0);
  float blockThresh = pow(fract(p * 1236.0453), 2.0) * 0.2 * uParamA;
  float lineThresh = pow(fract(p * 2236.0453), 3.0) * 0.7 * uParamA;
  vec2 uvR = vUv, uvG = vUv, uvB = vUv;
  float shift = sin(uvNoise.x * 12.9898 + uvNoise.y * 78.233) * 0.04 * sin(p * 3.14159265);
  uvR.x += shift + blockThresh * 0.1;
  uvB.x -= shift + lineThresh * 0.08;
  vec4 cFrom = vec4(getFromColor(uvR).r, getFromColor(uvG).g, getFromColor(uvB).b, 1.0);
  vec4 cTo = vec4(getToColor(uvR).r, getToColor(uvG).g, getToColor(uvB).b, 1.0);
  fragColor = mix(cFrom, cTo, smoothstep(0.15, 0.85, p));
}`,
  'gl-swirl': `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  float radius = max(0.2, uParamA);
  float t = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
  vec2 uv = vUv - vec2(0.5);
  float dist = length(uv);
  if (dist < radius) {
    float pct = (radius - dist) / radius;
    float theta = pct * pct * t * uParamB;
    float s = sin(theta), c = cos(theta);
    uv = vec2(dot(uv, vec2(c, -s)), dot(uv, vec2(s, c)));
  }
  uv += vec2(0.5);
  fragColor = mix(getFromColor(uv), getToColor(uv), p);
}`,
}

function makeVysmoBody(mode: string): string {
  switch (mode) {
    case 'wipe':
      return `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  vec2 dir = normalize(uDirection);
  float proj = dot(vUv - 0.5, dir) + 0.5;
  float edge = max(0.002, uParamA);
  float m = smoothstep(p - edge, p + edge, proj);
  fragColor = mix(getToColor(vUv), getFromColor(vUv), m);
}`
    case 'whip':
      return `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  float bell = sin(p * 3.14159265);
  vec2 shift = uDirection * p;
  vec2 uvA = vUv + shift;
  vec2 uvB = vUv + shift - uDirection;
  vec4 acc = vec4(0.0);
  for (int i = -3; i <= 3; i++) {
    vec2 blurOff = uDirection * (float(i) * 0.008 * bell * uParamA);
    vec2 a = uvA + blurOff;
    vec2 b = uvB + blurOff;
    bool inA = a.x >= 0.0 && a.x <= 1.0 && a.y >= 0.0 && a.y <= 1.0;
    acc += inA ? getFromColor(a) : getToColor(b);
  }
  fragColor = acc / 7.0;
}`
    case 'zoom':
      return `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  float z = mix(1.0, max(0.25, uParamA), p);
  float z2 = mix(max(0.25, uParamB), 1.0, p);
  vec2 uvA = 0.5 + (vUv - 0.5) / z;
  vec2 uvB = 0.5 + (vUv - 0.5) / z2;
  fragColor = mix(getFromColor(uvA), getToColor(uvB), smoothstep(0.15, 0.85, p));
}`
    case 'light':
      return `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  float flash = pow(sin(p * 3.14159265), 1.6) * uParamA;
  vec3 tint = vec3(1.0, 0.92, 0.82) * uParamB + vec3(1.0 - uParamB);
  vec4 base = mix(getFromColor(vUv), getToColor(vUv), smoothstep(0.35, 0.65, p));
  fragColor = vec4(clamp(base.rgb + tint * flash, 0.0, 1.0), base.a);
}`
    case 'glitch':
      return `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  float bell = sin(p * 3.14159265) * uParamA;
  float slice = fract(sin(floor(vUv.y * 28.0) * 91.7 + p * 43.1) * 43758.5453) - 0.5;
  vec2 uv = vec2(vUv.x + slice * 0.09 * bell, vUv.y);
  vec4 a = vec4(getFromColor(uv + vec2(0.014 * bell, 0.0)).r, getFromColor(uv).g, getFromColor(uv - vec2(0.014 * bell, 0.0)).b, 1.0);
  vec4 b = vec4(getToColor(uv + vec2(0.014 * bell, 0.0)).r, getToColor(uv).g, getToColor(uv - vec2(0.014 * bell, 0.0)).b, 1.0);
  fragColor = mix(a, b, smoothstep(0.2, 0.8, p));
}`
    case 'iris':
      return `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  float d = length(vUv - vec2(0.5)) * 1.42;
  float m = smoothstep(p - uParamA, p + uParamA, d);
  fragColor = mix(getToColor(vUv), getFromColor(vUv), m);
}`
    default:
      return `
void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.0) { fragColor = getFromColor(vUv); return; }
  if (p >= 1.0) { fragColor = getToColor(vUv); return; }
  float e = mix(p, p * p * (3.0 - 2.0 * p), clamp(uParamA, 0.0, 1.0));
  fragColor = mix(getFromColor(vUv), getToColor(vUv), e);
}`
  }
}

type VysmoSeed = [string, string, TransitionCategory, string, TransitionUniformSpec]

// 60 endpoint-correct Vysmo Visual Primitives (MIT)
const VYSMO_SEEDS: readonly VysmoSeed[] = [
  ['vysmo-cross-dissolve', 'Cross Dissolve', 'Dissolve', 'dissolve', { ease: 0.5 }],
  ['vysmo-film-dissolve', 'Film Dissolve', 'Dissolve', 'dissolve', { ease: 0.85 }],
  ['vysmo-additive-dissolve', 'Additive Dissolve', 'Dissolve', 'light', { intensity: 0.65, warmth: 0.3 }],
  ['vysmo-dip-black', 'Dip to Black', 'Dissolve', 'dissolve', { ease: 1.0 }],
  ['vysmo-dip-white', 'Dip to White', 'Light', 'light', { intensity: 1.15, warmth: 0.0 }],
  ['vysmo-luma-fade', 'Luma Fade', 'Dissolve', 'dissolve', { ease: 0.72 }],
  ['vysmo-smooth-mix', 'Smooth Mix', 'Dissolve', 'dissolve', { ease: 0.92 }],
  ['vysmo-soft-cut', 'Soft Cut', 'Dissolve', 'dissolve', { ease: 0.2 }],
  ['vysmo-whip-left', 'Whip Pan Left', 'Motion', 'whip', { blur: 1.2, dirX: -1, dirY: 0 }],
  ['vysmo-whip-right', 'Whip Pan Right', 'Motion', 'whip', { blur: 1.2, dirX: 1, dirY: 0 }],
  ['vysmo-whip-up', 'Whip Pan Up', 'Motion', 'whip', { blur: 1.2, dirX: 0, dirY: -1 }],
  ['vysmo-whip-down', 'Whip Pan Down', 'Motion', 'whip', { blur: 1.2, dirX: 0, dirY: 1 }],
  ['vysmo-whip-diag-ne', 'Whip Diagonal NE', 'Motion', 'whip', { blur: 1.1, dirX: 0.7, dirY: -0.7 }],
  ['vysmo-whip-diag-nw', 'Whip Diagonal NW', 'Motion', 'whip', { blur: 1.1, dirX: -0.7, dirY: -0.7 }],
  ['vysmo-slide-left', 'Slide Left', 'Motion', 'whip', { blur: 0.25, dirX: -1, dirY: 0 }],
  ['vysmo-slide-right', 'Slide Right', 'Motion', 'whip', { blur: 0.25, dirX: 1, dirY: 0 }],
  ['vysmo-slide-up', 'Slide Up', 'Motion', 'whip', { blur: 0.25, dirX: 0, dirY: -1 }],
  ['vysmo-slide-down', 'Slide Down', 'Motion', 'whip', { blur: 0.25, dirX: 0, dirY: 1 }],
  ['vysmo-push-left', 'Push Left', 'Motion', 'whip', { blur: 0.05, dirX: -1, dirY: 0 }],
  ['vysmo-push-right', 'Push Right', 'Motion', 'whip', { blur: 0.05, dirX: 1, dirY: 0 }],
  ['vysmo-zoom-in', 'Crash Zoom In', 'Zoom', 'zoom', { fromScale: 1.85, toScale: 0.65 }],
  ['vysmo-zoom-out', 'Crash Zoom Out', 'Zoom', 'zoom', { fromScale: 0.55, toScale: 1.65 }],
  ['vysmo-optical-zoom', 'Optical Zoom', 'Zoom', 'zoom', { fromScale: 1.45, toScale: 0.85 }],
  ['vysmo-warp-zoom', 'Warp Zoom', 'Zoom', 'zoom', { fromScale: 2.2, toScale: 0.5 }],
  ['vysmo-snap-zoom', 'Snap Zoom', 'Zoom', 'zoom', { fromScale: 1.6, toScale: 0.75 }],
  ['vysmo-dolly-zoom', 'Dolly Zoom', 'Zoom', 'zoom', { fromScale: 1.3, toScale: 0.9 }],
  ['vysmo-punch-zoom', 'Punch In', 'Zoom', 'zoom', { fromScale: 1.9, toScale: 0.8 }],
  ['vysmo-pull-back', 'Pull Back', 'Zoom', 'zoom', { fromScale: 0.72, toScale: 1.35 }],
  ['vysmo-wipe-left', 'Linear Wipe Left', 'Wipe', 'wipe', { feather: 0.03, dirX: -1, dirY: 0 }],
  ['vysmo-wipe-right', 'Linear Wipe Right', 'Wipe', 'wipe', { feather: 0.03, dirX: 1, dirY: 0 }],
  ['vysmo-wipe-up', 'Linear Wipe Up', 'Wipe', 'wipe', { feather: 0.03, dirX: 0, dirY: -1 }],
  ['vysmo-wipe-down', 'Linear Wipe Down', 'Wipe', 'wipe', { feather: 0.03, dirX: 0, dirY: 1 }],
  ['vysmo-wipe-soft-l', 'Soft Wipe Left', 'Wipe', 'wipe', { feather: 0.16, dirX: -1, dirY: 0 }],
  ['vysmo-wipe-soft-r', 'Soft Wipe Right', 'Wipe', 'wipe', { feather: 0.16, dirX: 1, dirY: 0 }],
  ['vysmo-wipe-diag-a', 'Diagonal Wipe A', 'Wipe', 'wipe', { feather: 0.05, dirX: 0.7, dirY: 0.7 }],
  ['vysmo-wipe-diag-b', 'Diagonal Wipe B', 'Wipe', 'wipe', { feather: 0.05, dirX: -0.7, dirY: 0.7 }],
  ['vysmo-iris-open', 'Iris Open', 'Wipe', 'iris', { feather: 0.04 }],
  ['vysmo-iris-soft', 'Iris Soft Bloom', 'Wipe', 'iris', { feather: 0.18 }],
  ['vysmo-iris-crisp', 'Iris Hard Cut', 'Wipe', 'iris', { feather: 0.008 }],
  ['vysmo-barn-door', 'Barn Door Wipe', 'Wipe', 'wipe', { feather: 0.02, dirX: 1, dirY: 0 }],
  ['vysmo-flash-white', 'Camera Flash', 'Light', 'light', { intensity: 1.35, warmth: 0.05 }],
  ['vysmo-film-burn', 'Film Burn Amber', 'Light', 'light', { intensity: 1.15, warmth: 0.95 }],
  ['vysmo-light-leak-warm', 'Warm Light Leak', 'Light', 'light', { intensity: 0.9, warmth: 0.85 }],
  ['vysmo-light-leak-cool', 'Prism Flare', 'Light', 'light', { intensity: 0.85, warmth: 0.15 }],
  ['vysmo-sun-flare', 'Anamorphic Flare', 'Light', 'light', { intensity: 1.05, warmth: 0.6 }],
  ['vysmo-strobe-flash', 'Strobe Flash', 'Light', 'light', { intensity: 1.25, warmth: 0.1 }],
  ['vysmo-halation-bloom', 'Halation Flash', 'Light', 'light', { intensity: 0.95, warmth: 0.9 }],
  ['vysmo-exposure-flash', 'Overexposure Pop', 'Light', 'light', { intensity: 1.4, warmth: 0.2 }],
  ['vysmo-glitch-rgb', 'RGB Glitch Split', 'Glitch', 'glitch', { intensity: 1.1 }],
  ['vysmo-glitch-slice', 'Signal Tear', 'Glitch', 'glitch', { intensity: 1.4 }],
  ['vysmo-glitch-subtle', 'Micro Glitch', 'Glitch', 'glitch', { intensity: 0.45 }],
  ['vysmo-vhs-tracking', 'VHS Tracking Cut', 'Glitch', 'glitch', { intensity: 0.85 }],
  ['vysmo-chroma-jitter', 'Chroma Jitter', 'Glitch', 'glitch', { intensity: 0.95 }],
  ['vysmo-datamosh-cut', 'Datamosh Shift', 'Glitch', 'glitch', { intensity: 1.3 }],
  ['vysmo-cinema-gate', '35mm Gate Weave', 'Cinema', 'whip', { blur: 0.4, dirX: 0, dirY: 1 }],
  ['vysmo-cinema-shutter', '180° Shutter Cut', 'Cinema', 'wipe', { feather: 0.08, dirX: 0, dirY: 1 }],
  ['vysmo-cinema-reel', 'Reel Changeover', 'Cinema', 'light', { intensity: 0.75, warmth: 0.7 }],
  ['vysmo-cinema-iris', 'Silent Era Iris', 'Cinema', 'iris', { feather: 0.03 }],
  ['vysmo-cinema-fade', 'Editorial Fade', 'Cinema', 'dissolve', { ease: 0.95 }],
  ['vysmo-cinema-whip', 'Anamorphic Whip', 'Cinema', 'whip', { blur: 1.45, dirX: 1, dirY: 0 }],
]

export const TRANSITION_SHADERS: readonly TransitionShaderSpec[] = [
  ...VYSMO_SEEDS.map(([id, name, category, mode, uniforms]) => ({
    id,
    name,
    category,
    source: 'vysmo' as const,
    license: 'MIT' as const,
    shaderModule: `packages/media-core/src/shaders/transitions/index.ts#${id}`,
    uniforms,
    glslBody: makeVysmoBody(mode),
  })),
  ...glTransitionsMeta.map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category as TransitionCategory,
    source: 'gl-transitions' as const,
    license: 'MIT' as const,
    shaderModule: `packages/media-core/src/shaders/transitions/index.ts#${item.id}`,
    uniforms: item.uniforms as unknown as TransitionUniformSpec,
    glslBody: GL_TRANSITION_BODIES[item.id] ?? makeVysmoBody('dissolve'),
  })),
]

export function getTransitionShader(id: string): TransitionShaderSpec | undefined {
  return TRANSITION_SHADERS.find((t) => t.id === id)
}

export function buildTransitionFragmentShader(id: string): string {
  const spec = getTransitionShader(id) ?? TRANSITION_SHADERS[0]
  return `${TRANSITION_HEADER}\n${spec.glslBody}`
}
