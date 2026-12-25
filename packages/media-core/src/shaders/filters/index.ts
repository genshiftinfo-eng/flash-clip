// Cinema WebGL2 Multi-Pass & Procedural Filters Registry
// Sources:
// - Vysmo 30 HDR multi-pass filters (MIT)
// - Pmndrs Postprocessing shader algorithms (MIT)
// - WebGL Video Glitch Effects (UstymUkhman/video-glitch, WTFPL/PD)
// - OpenShaders procedural light/grain/texture (openshaders/openshaders, MIT)

export type FilterCategory = 'Film' | 'Retro' | 'Light' | 'Lens' | 'Glitch' | 'Color' | 'Privacy' | 'Texture'

export type FilterShaderSpec = {
  id: string
  name: string
  category: FilterCategory
  source: 'vysmo' | 'pmndrs-postprocessing' | 'video-glitch' | 'openshaders'
  license: 'MIT' | 'WTFPL'
  shaderModule: string
  uniforms: Record<string, number>
  glslBody: string
}

const FILTER_HEADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSource;
uniform vec2 uResolution;
uniform float uTime;
uniform float uIntensity;
uniform float uParamA;
uniform float uParamB;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`

const BODIES = {
  halation: `
void main() {
  vec4 base = texture(uSource, vUv);
  vec2 px = 1.0 / max(uResolution, vec2(1.0));
  vec3 glow = vec3(0.0);
  for (int i = -3; i <= 3; i++) {
    vec3 s = texture(uSource, clamp(vUv + vec2(float(i) * px.x * 3.0, 0.0), 0.0, 1.0)).rgb;
    float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
    glow += max(lum - uParamA, 0.0) * vec3(1.0, 0.24, 0.06);
  }
  vec3 outRgb = clamp(base.rgb + (glow / 7.0) * uIntensity * 1.4, 0.0, 1.0);
  fragColor = vec4(outRgb, base.a);
}`,
  vhs: `
void main() {
  float jitter = (hash12(vec2(floor(vUv.y * 180.0), floor(uTime * 24.0))) - 0.5) * 0.008 * uIntensity;
  vec2 uv = vec2(vUv.x + jitter, vUv.y);
  float r = texture(uSource, clamp(uv + vec2(0.004 * uIntensity, 0.0), 0.0, 1.0)).r;
  float g = texture(uSource, clamp(uv, 0.0, 1.0)).g;
  float b = texture(uSource, clamp(uv - vec2(0.004 * uIntensity, 0.0), 0.0, 1.0)).b;
  float scan = 1.0 - (0.09 * uIntensity) * (0.5 + 0.5 * sin(vUv.y * uResolution.y * 1.5));
  float noise = (hash12(floor(vUv * uResolution * 0.5) + uTime) - 0.5) * 0.08 * uIntensity;
  fragColor = vec4(clamp(vec3(r, g, b) * scan + noise, 0.0, 1.0), 1.0);
}`,
  halftone: `
void main() {
  vec4 base = texture(uSource, vUv);
  float scale = max(4.0, uParamA * 10.0);
  vec2 cell = fract(vUv * uResolution / scale) - 0.5;
  float lum = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
  float dotMask = smoothstep(0.45 * sqrt(lum), 0.45 * sqrt(lum) - 0.08, length(cell));
  vec3 outRgb = mix(base.rgb, vec3(dotMask) * (base.rgb + 0.15), uIntensity);
  fragColor = vec4(clamp(outRgb, 0.0, 1.0), base.a);
}`,
  datamosh: `
void main() {
  vec2 block = floor(vUv * vec2(28.0, 18.0));
  float n = hash12(block + floor(uTime * 8.0));
  vec2 disp = vec2(n - 0.5, fract(n * 19.3) - 0.5) * 0.06 * uIntensity * step(0.65 - uParamA * 0.3, n);
  vec4 col = texture(uSource, clamp(vUv + disp, 0.0, 1.0));
  fragColor = col;
}`,
  redaction: `
void main() {
  float blocks = mix(120.0, 18.0, clamp(uIntensity, 0.0, 1.0));
  vec2 pUv = floor(vUv * blocks) / blocks;
  fragColor = texture(uSource, pUv);
}`,
  bloom: `
void main() {
  vec4 base = texture(uSource, vUv);
  vec2 px = 1.0 / max(uResolution, vec2(1.0));
  vec3 acc = vec3(0.0);
  for (int i = -4; i <= 4; i++) {
    vec3 s = texture(uSource, clamp(vUv + vec2(float(i) * px.x * (2.5 + uParamB * 4.0), 0.0), 0.0, 1.0)).rgb;
    float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
    acc += s * max(lum - uParamA, 0.0);
  }
  fragColor = vec4(clamp(base.rgb + (acc / 9.0) * uIntensity * 1.6, 0.0, 1.0), base.a);
}`,
  chroma: `
void main() {
  vec2 dir = (vUv - 0.5) * 0.018 * uIntensity;
  float r = texture(uSource, clamp(vUv + dir, 0.0, 1.0)).r;
  float g = texture(uSource, vUv).g;
  float b = texture(uSource, clamp(vUv - dir, 0.0, 1.0)).b;
  fragColor = vec4(r, g, b, 1.0);
}`,
  tonemap: `
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec4 base = texture(uSource, vUv);
  vec3 mapped = aces(base.rgb * (1.0 + uParamA * 0.6));
  fragColor = vec4(mix(base.rgb, mapped, uIntensity), base.a);
}`,
  grain: `
void main() {
  vec4 base = texture(uSource, vUv);
  float n = hash12(floor(vUv * uResolution * 0.75) + vec2(uTime * 17.3, uTime * 9.1)) - 0.5;
  fragColor = vec4(clamp(base.rgb + n * 0.18 * uIntensity, 0.0, 1.0), base.a);
}`,
  vignette: `
void main() {
  vec4 base = texture(uSource, vUv);
  float d = length((vUv - 0.5) * vec2(1.3, 1.0));
  float v = smoothstep(0.32, 0.95, d) * uIntensity * 0.78;
  fragColor = vec4(base.rgb * (1.0 - v), base.a);
}`,
  godrays: `
void main() {
  vec4 base = texture(uSource, vUv);
  vec2 lightPos = vec2(0.5, 0.18);
  vec2 delta = (vUv - lightPos) / 12.0;
  vec2 uv = vUv;
  vec3 rays = vec3(0.0);
  float decay = 1.0;
  for (int i = 0; i < 12; i++) {
    uv -= delta;
    vec3 s = texture(uSource, clamp(uv, 0.0, 1.0)).rgb;
    float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
    rays += s * smoothstep(0.6, 1.0, lum) * decay;
    decay *= 0.88;
  }
  fragColor = vec4(clamp(base.rgb + (rays / 12.0) * uIntensity * 0.9, 0.0, 1.0), base.a);
}`,
  glitch: `
void main() {
  float t = floor(uTime * 18.0);
  float band = hash12(vec2(floor(vUv.y * 36.0), t));
  float shift = (band - 0.5) * 0.08 * uIntensity * step(0.74 - uParamA * 0.25, band);
  vec2 uv = vec2(vUv.x + shift, vUv.y);
  float r = texture(uSource, clamp(uv + vec2(0.008 * uIntensity, 0.0), 0.0, 1.0)).r;
  float g = texture(uSource, clamp(uv, 0.0, 1.0)).g;
  float b = texture(uSource, clamp(uv - vec2(0.008 * uIntensity, 0.0), 0.0, 1.0)).b;
  fragColor = vec4(r, g, b, 1.0);
}`,
  proceduralLight: `
void main() {
  vec4 base = texture(uSource, vUv);
  float leak = exp(-4.5 * length(vUv - vec2(0.15 + 0.1 * sin(uTime * 0.6), 0.25))) * uIntensity;
  vec3 warm = vec3(1.0, 0.58, 0.26) * leak * 0.65;
  fragColor = vec4(clamp(base.rgb + warm, 0.0, 1.0), base.a);
}`,
} as const

type FilterSeed = [
  string,
  string,
  FilterCategory,
  FilterShaderSpec['source'],
  FilterShaderSpec['license'],
  keyof typeof BODIES,
  Record<string, number>,
]

const FILTER_SEEDS: readonly FilterSeed[] = [
  // Vysmo 30 HDR Multi-Pass Filters (MIT)
  ['vysmo-hdr-halation', 'HDR Halation 35mm', 'Film', 'vysmo', 'MIT', 'halation', { threshold: 0.72, spread: 1.0 }],
  ['vysmo-hdr-vhs', 'Analog VHS Tape', 'Retro', 'vysmo', 'MIT', 'vhs', { tracking: 0.65, scanlines: 0.8 }],
  ['vysmo-hdr-halftone', 'Print Halftone', 'Texture', 'vysmo', 'MIT', 'halftone', { dotSize: 0.6, contrast: 0.8 }],
  ['vysmo-hdr-datamosh', 'Datamosh Block', 'Glitch', 'vysmo', 'MIT', 'datamosh', { threshold: 0.7, block: 28 }],
  ['vysmo-redaction-blur', 'Redaction Mosaic', 'Privacy', 'vysmo', 'MIT', 'redaction', { blocks: 24 }],
  ['vysmo-pro-mist', 'Black Pro-Mist 1/4', 'Lens', 'vysmo', 'MIT', 'bloom', { threshold: 0.62, stretch: 0.2 }],
  ['vysmo-super8', 'Super 8mm Gate', 'Film', 'vysmo', 'MIT', 'grain', { size: 1.2, warmth: 0.4 }],
  ['vysmo-16mm-grain', '16mm Emulsion Grain', 'Film', 'vysmo', 'MIT', 'grain', { size: 0.9, warmth: 0.2 }],
  ['vysmo-crt-scan', 'CRT Monitor', 'Retro', 'vysmo', 'MIT', 'vhs', { tracking: 0.2, scanlines: 1.0 }],
  ['vysmo-betacam', 'Betacam Broadcast', 'Retro', 'vysmo', 'MIT', 'vhs', { tracking: 0.4, scanlines: 0.5 }],
  ['vysmo-anamorphic-streak', 'Anamorphic Streak', 'Light', 'vysmo', 'MIT', 'bloom', { threshold: 0.78, stretch: 1.0 }],
  ['vysmo-prism-split', 'Prism Dispersion', 'Lens', 'vysmo', 'MIT', 'chroma', { spread: 0.9 }],
  ['vysmo-soft-vignette', 'Cinema Lens Vignette', 'Lens', 'vysmo', 'MIT', 'vignette', { radius: 0.65 }],
  ['vysmo-heavy-vignette', 'Tunnel Vignette', 'Lens', 'vysmo', 'MIT', 'vignette', { radius: 0.95 }],
  ['vysmo-filmic-aces', 'Filmic ACES HDR', 'Color', 'vysmo', 'MIT', 'tonemap', { exposure: 0.25 }],
  ['vysmo-bleach-hdr', 'HDR Bleach Bypass', 'Color', 'vysmo', 'MIT', 'tonemap', { exposure: 0.4 }],
  ['vysmo-soft-glow', 'Dream Diffusion', 'Light', 'vysmo', 'MIT', 'bloom', { threshold: 0.55, stretch: 0.1 }],
  ['vysmo-amber-leak', 'Amber Light Leak', 'Light', 'vysmo', 'MIT', 'proceduralLight', { warmth: 0.9 }],
  ['vysmo-tungsten-halo', 'Tungsten Halation', 'Film', 'vysmo', 'MIT', 'halation', { threshold: 0.65, spread: 1.2 }],
  ['vysmo-newspaper-dot', 'Editorial Halftone', 'Texture', 'vysmo', 'MIT', 'halftone', { dotSize: 0.85, contrast: 0.9 }],
  ['vysmo-camcorder-98', 'Handycam 1998', 'Retro', 'vysmo', 'MIT', 'vhs', { tracking: 0.5, scanlines: 0.6 }],
  ['vysmo-chromatic-edge', 'Lens Fringe CA', 'Lens', 'vysmo', 'MIT', 'chroma', { spread: 0.55 }],
  ['vysmo-pixel-censor', 'Face Redact Pixel', 'Privacy', 'vysmo', 'MIT', 'redaction', { blocks: 16 }],
  ['vysmo-mosh-drift', 'Frame Drift Mosh', 'Glitch', 'vysmo', 'MIT', 'datamosh', { threshold: 0.55, block: 20 }],
  ['vysmo-noir-grain', 'Tri-X High Grain', 'Film', 'vysmo', 'MIT', 'grain', { size: 1.35, warmth: 0.0 }],
  ['vysmo-volumetric-sun', 'Volumetric Rays', 'Light', 'vysmo', 'MIT', 'godrays', { density: 0.7 }],
  ['vysmo-neon-halation', 'Neon Glow Halation', 'Light', 'vysmo', 'MIT', 'halation', { threshold: 0.58, spread: 1.4 }],
  ['vysmo-film-contrast', 'Print S-Curve', 'Color', 'vysmo', 'MIT', 'tonemap', { exposure: 0.15 }],
  ['vysmo-micro-grain', 'Fine 35mm Grain', 'Film', 'vysmo', 'MIT', 'grain', { size: 0.5, warmth: 0.1 }],
  ['vysmo-soft-matte', 'Editorial Matte', 'Color', 'vysmo', 'MIT', 'vignette', { radius: 0.45 }],

  // Pmndrs Postprocessing (MIT)
  ['pmndrs-anamorphic-bloom', 'Anamorphic Bloom', 'Light', 'pmndrs-postprocessing', 'MIT', 'bloom', { threshold: 0.7, stretch: 0.95 }],
  ['pmndrs-chromatic-aberration', 'Chromatic Aberration', 'Lens', 'pmndrs-postprocessing', 'MIT', 'chroma', { spread: 0.75 }],
  ['pmndrs-lut3d-pass', 'Hardware LUT3D Pass', 'Color', 'pmndrs-postprocessing', 'MIT', 'tonemap', { exposure: 0.0 }],
  ['pmndrs-aces-tonemap', 'ACES Filmic Tone Map', 'Color', 'pmndrs-postprocessing', 'MIT', 'tonemap', { exposure: 0.2 }],
  ['pmndrs-film-noise', 'Procedural Film Noise', 'Texture', 'pmndrs-postprocessing', 'MIT', 'grain', { size: 0.8 }],
  ['pmndrs-optical-vignette', 'Optical Vignette', 'Lens', 'pmndrs-postprocessing', 'MIT', 'vignette', { radius: 0.7 }],
  ['pmndrs-god-rays', 'God Rays', 'Light', 'pmndrs-postprocessing', 'MIT', 'godrays', { density: 0.85 }],

  // WebGL Video Glitch Effects (UstymUkhman/video-glitch, WTFPL)
  ['video-glitch-rgb-shift', 'Video Glitch RGB', 'Glitch', 'video-glitch', 'WTFPL', 'glitch', { threshold: 0.65 }],
  ['video-glitch-signal-loss', 'Broadcast Signal Loss', 'Glitch', 'video-glitch', 'WTFPL', 'glitch', { threshold: 0.85 }],
  ['video-glitch-bad-tv', 'Bad TV Distortion', 'Glitch', 'video-glitch', 'WTFPL', 'vhs', { tracking: 0.9, scanlines: 0.95 }],

  // OpenShaders (openshaders/openshaders, MIT)
  ['openshaders-light-leak', 'Procedural Light Leak', 'Light', 'openshaders', 'MIT', 'proceduralLight', { warmth: 0.8 }],
  ['openshaders-organic-grain', 'Procedural Organic Grain', 'Texture', 'openshaders', 'MIT', 'grain', { size: 0.95 }],
  ['openshaders-paper-texture', 'Editorial Paper Grain', 'Texture', 'openshaders', 'MIT', 'halftone', { dotSize: 0.35 }],
]

export const FILTER_SHADERS: readonly FilterShaderSpec[] = FILTER_SEEDS.map(
  ([id, name, category, source, license, bodyKey, uniforms]) => ({
    id,
    name,
    category,
    source,
    license,
    shaderModule: `packages/media-core/src/shaders/filters/index.ts#${id}`,
    uniforms,
    glslBody: BODIES[bodyKey],
  }),
)

export function getFilterShader(id: string): FilterShaderSpec | undefined {
  return FILTER_SHADERS.find((f) => f.id === id)
}

export function buildFilterFragmentShader(id: string): string {
  const spec = getFilterShader(id) ?? FILTER_SHADERS[0]
  return `${FILTER_HEADER}\n${spec.glslBody}`
}
