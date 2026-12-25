// Unified Multi-Pass WebGL2 Cinema Compositor Bridge
// Pre-compiles shaders once at mount, uploads video/VideoFrame textures with zero leaks,
// supports framing, alpha matte preview, 21-tap Gaussian shutter motion blur (Step 3),
// hardware TEXTURE_3D .cube LUT trilinear grading, 3-pass separable Gaussian analog film
// halation + highlight bloom, organic 35mm grain, lens vignette, and live Before/After wipe (Step 5).

import type { ColorGrade } from '../shared/model'
import type { Lut3DData } from './colorStudio'

export type CompositorParams = {
  // Normalized placement box inside output viewport [0..1]
  boxX: number
  boxY: number
  boxW: number
  boxH: number
  // Preview checkerboard behind transparent areas (used in Alpha Overlay mode)
  alphaCheckerboard?: boolean
  // Hide base video so only transparent overlays/captions are previewed
  overlayOnly?: boolean
  // Cinematic blurred cover-fill backdrop behind Fit/uncropped foreground video ('Blur' framing mode)
  blurBackdrop?: boolean
  coverBoxX?: number
  coverBoxY?: number
  coverBoxW?: number
  coverBoxH?: number
  // Step 3 Optical Shutter Motion Blur (0 = off, up to 1.5 at high speed + 360deg shutter)
  motionBlur?: number
  // Step 5 Color Studio + Halation + Bloom + Before/After split wipe
  colorGrade?: ColorGrade
  splitWipe?: number // -1 = disabled, [0..1] = vertical split line (left = original, right = graded)
  timeSec?: number // deterministic time seed for film grain
  exposure?: number
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](
  vec2(-1.0, -1.0),
  vec2( 1.0, -1.0),
  vec2(-1.0,  1.0),
  vec2( 1.0,  1.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}
`

// Pass 1: Frame placement + 21-tap Gaussian Shutter Blur + Primary Color + Hardware 3D LUT
const BASE_FRAG_SRC = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSource;
uniform sampler3D uLut3D;
uniform vec4 uBox;
uniform vec4 uCoverBox;
uniform vec2 uResolution;
uniform int uAlphaChecker;
uniform int uOverlayOnly;
uniform int uBlurBackdrop;
uniform int uHasTexture;
uniform int uHasLut;
uniform float uLutSize;
uniform float uLutIntensity;
uniform float uMotionBlur;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uTemperature;
uniform int uGradeEnabled;

vec3 checker(vec2 uv) {
  vec2 cell = floor((uv * uResolution) / 14.0);
  float parity = mod(cell.x + cell.y, 2.0);
  return mix(vec3(0.08), vec3(0.14), parity);
}

vec4 sampleShutterAccum(vec2 uv, float blur) {
  if (blur <= 0.005) {
    return texture(uSource, uv);
  }
  vec2 fromCenter = uv - vec2(0.5);
  vec2 streakDir = normalize(vec2(1.0, 0.06) + fromCenter * 0.45);
  float spread = blur * 0.018;
  vec4 acc = vec4(0.0);
  float totalW = 0.0;
  const int HALF = 10;
  for (int i = -HALF; i <= HALF; i++) {
    float k = float(i) / float(HALF);
    float w = exp(-2.2 * k * k);
    vec2 sampleUv = clamp(uv + streakDir * (k * spread), vec2(0.001), vec2(0.999));
    acc += texture(uSource, sampleUv) * w;
    totalW += w;
  }
  return acc / max(totalW, 0.0001);
}

vec3 sampleBlurredCover(vec2 uv) {
  vec2 cUv = clamp((uv - uCoverBox.xy) / max(uCoverBox.zw, vec2(0.0001)), vec2(0.002), vec2(0.998));
  vec2 stepUv = vec2(0.018, 0.018);
  vec3 acc = texture(uSource, cUv).rgb * 0.20;
  acc += texture(uSource, clamp(cUv + vec2(stepUv.x, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.11;
  acc += texture(uSource, clamp(cUv - vec2(stepUv.x, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.11;
  acc += texture(uSource, clamp(cUv + vec2(0.0, stepUv.y), vec2(0.002), vec2(0.998))).rgb * 0.11;
  acc += texture(uSource, clamp(cUv - vec2(0.0, stepUv.y), vec2(0.002), vec2(0.998))).rgb * 0.11;
  acc += texture(uSource, clamp(cUv + vec2(stepUv.x, stepUv.y) * 1.4, vec2(0.002), vec2(0.998))).rgb * 0.09;
  acc += texture(uSource, clamp(cUv + vec2(-stepUv.x, stepUv.y) * 1.4, vec2(0.002), vec2(0.998))).rgb * 0.09;
  acc += texture(uSource, clamp(cUv + vec2(stepUv.x, -stepUv.y) * 1.4, vec2(0.002), vec2(0.998))).rgb * 0.09;
  acc += texture(uSource, clamp(cUv + vec2(-stepUv.x, -stepUv.y) * 1.4, vec2(0.002), vec2(0.998))).rgb * 0.09;
  return acc * 0.58;
}

vec3 applyPrimaryAndLut(vec3 rgb) {
  vec3 c = rgb * exp2(uExposure);
  // Filmic mid-grey contrast pivot at 0.5
  c = (c - 0.5) * (1.0 + uContrast * 1.45) + 0.5;
  // Subtle warm/cool color temperature shift
  c.r *= 1.0 + uTemperature * 0.14;
  c.g *= 1.0 + uTemperature * 0.03;
  c.b *= 1.0 - uTemperature * 0.14;
  // Saturation around Rec.709 luminance
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, 1.0 + uSaturation);
  c = clamp(c, 0.0, 1.0);

  if (uHasLut == 1 && uLutIntensity > 0.001 && uLutSize >= 2.0) {
    vec3 coord = (c * (uLutSize - 1.0) + 0.5) / uLutSize;
    vec3 lutRgb = texture(uLut3D, coord).rgb;
    c = mix(c, lutRgb, uLutIntensity);
  }
  return clamp(c, 0.0, 1.0);
}

void main() {
  if (uOverlayOnly == 1) {
    if (uAlphaChecker == 1) {
      fragColor = vec4(checker(vUv), 1.0);
    } else {
      fragColor = vec4(0.0, 0.0, 0.0, 0.0);
    }
    return;
  }

  vec2 localUv = (vUv - uBox.xy) / max(uBox.zw, vec2(0.0001));
  bool inside = localUv.x >= 0.0 && localUv.x <= 1.0 && localUv.y >= 0.0 && localUv.y <= 1.0;

  if (!inside || uHasTexture == 0) {
    if (uBlurBackdrop == 1 && uHasTexture == 1 && uAlphaChecker == 0) {
      vec3 bgRgb = sampleBlurredCover(vUv);
      if (uGradeEnabled == 1) bgRgb = applyPrimaryAndLut(bgRgb);
      fragColor = vec4(bgRgb, 1.0);
    } else if (uAlphaChecker == 1) {
      fragColor = vec4(checker(vUv), 1.0);
    } else {
      fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    }
    return;
  }

  vec4 tex = sampleShutterAccum(localUv, uMotionBlur);
  vec3 rgb = uGradeEnabled == 1 ? applyPrimaryAndLut(tex.rgb) : tex.rgb;
  if (uAlphaChecker == 1 && tex.a < 0.999) {
    rgb = mix(checker(vUv), rgb, tex.a);
    fragColor = vec4(rgb, 1.0);
  } else {
    fragColor = vec4(rgb, tex.a);
  }
}
`

// Pass 2: Bright Highlight Extraction for Analog Film Halation (red-orange emulsion scatter) & Bloom
const THRESHOLD_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBase;
uniform float uHalation;
uniform float uHalationThreshold;
uniform float uBloom;
uniform float uBloomThreshold;

void main() {
  // FBO texture origin is bottom-left, so flip Y from vUv (top-left) back to GL texture coords
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 c = texture(uBase, uv).rgb;
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float peak = max(luma, max(c.r, max(c.g, c.b)));

  // Smooth knee extraction for physical red-orange film halation
  float halMask = smoothstep(uHalationThreshold - 0.12, uHalationThreshold + 0.14, peak);
  vec3 halRgb = vec3(1.0, 0.22, 0.05) * halMask * uHalation * 1.15;

  // Smooth knee extraction for highlight bloom
  float bloomMask = smoothstep(uBloomThreshold - 0.12, uBloomThreshold + 0.18, peak);
  vec3 bloomRgb = mix(vec3(peak), c, 0.55) * bloomMask * uBloom * 0.85;

  fragColor = vec4(halRgb + bloomRgb, 1.0);
}
`

// Pass 3: Separable 13-Tap Gaussian Blur (run horizontally then vertically)
const BLUR_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uInput;
uniform vec2 uTexelStep; // (dx, 0) for H-pass, (0, dy) for V-pass

const float WEIGHTS[7] = float[7](
  0.19648255,
  0.17571363,
  0.12170275,
  0.06559062,
  0.02749576,
  0.00895781,
  0.00226576
);

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 acc = texture(uInput, uv).rgb * WEIGHTS[0];
  for (int i = 1; i < 7; i++) {
    vec2 off = uTexelStep * float(i) * 1.65;
    acc += texture(uInput, clamp(uv + off, vec2(0.001), vec2(0.999))).rgb * WEIGHTS[i];
    acc += texture(uInput, clamp(uv - off, vec2(0.001), vec2(0.999))).rgb * WEIGHTS[i];
  }
  fragColor = vec4(acc, 1.0);
}
`

// Pass 4: Final Composite (Graded Base + Filmic Screen Halation/Bloom + 35mm Grain + Vignette + Live Before/After Wipe)
const COMPOSITE_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSource;
uniform sampler2D uBase;
uniform sampler2D uGlow;
uniform vec4 uBox;
uniform vec2 uResolution;
uniform int uAlphaChecker;
uniform int uOverlayOnly;
uniform int uHasTexture;
uniform int uHasGlow;
uniform float uMotionBlur;
uniform float uGrain;
uniform float uVignette;
uniform float uTime;
uniform float uSplitWipe;

vec3 checker(vec2 uv) {
  vec2 cell = floor((uv * uResolution) / 14.0);
  float parity = mod(cell.x + cell.y, 2.0);
  return mix(vec3(0.08), vec3(0.14), parity);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec4 sampleRaw(vec2 uv) {
  vec2 localUv = (uv - uBox.xy) / max(uBox.zw, vec2(0.0001));
  if (localUv.x < 0.0 || localUv.x > 1.0 || localUv.y < 0.0 || localUv.y > 1.0 || uHasTexture == 0) {
    return uAlphaChecker == 1 ? vec4(checker(uv), 1.0) : vec4(0.0, 0.0, 0.0, 1.0);
  }
  return texture(uSource, localUv);
}

void main() {
  vec2 fboUv = vec2(vUv.x, 1.0 - vUv.y);
  vec4 base = texture(uBase, fboUv);

  if (uOverlayOnly == 1) {
    fragColor = base;
    return;
  }

  vec3 graded = base.rgb;

  // Filmic screen-like blend of separable halation + bloom (prevents harsh clipping)
  if (uHasGlow == 1) {
    vec3 glow = texture(uGlow, fboUv).rgb;
    graded = 1.0 - (1.0 - graded) * (1.0 - clamp(glow, 0.0, 0.96));
  }

  // Optical lens vignette centered in viewport
  if (uVignette > 0.005) {
    vec2 centered = (vUv - 0.5) * vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
    float dist = length(centered);
    float vig = smoothstep(0.32, 1.08, dist);
    graded *= 1.0 - vig * uVignette * 0.68;
  }

  // Organic 35mm film grain (stronger in midtones, gentle in deep shadows/highlights)
  if (uGrain > 0.005) {
    float tSeed = floor(uTime * 24.0) * 17.13;
    float n = hash12(floor(vUv * uResolution * 0.75) + vec2(tSeed, tSeed * 0.73)) - 0.5;
    float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
    float midWeight = 0.45 + 0.55 * (1.0 - abs(luma * 2.0 - 1.0));
    graded += n * uGrain * 0.14 * midWeight;
  }

  graded = clamp(graded, 0.0, 1.0);

  // Split-Screen Before / After comparison wipe
  if (uSplitWipe >= 0.0 && uSplitWipe <= 1.0) {
    float pxDist = abs(vUv.x - uSplitWipe) * uResolution.x;
    if (pxDist < 1.0) {
      fragColor = vec4(1.0, 1.0, 1.0, 0.92);
      return;
    }
    if (vUv.x < uSplitWipe) {
      vec4 raw = sampleRaw(vUv);
      fragColor = vec4(raw.rgb, raw.a);
      return;
    }
  }

  fragColor = vec4(graded, base.a);
}
`

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('WebGL2 shader allocation failed.')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'Unknown GLSL compile error'
    if (typeof process !== 'undefined' && process.env.NODE_ENV !== 'production') {
      console.error('[Qlipix WebGL2] Shader compile error:', log)
    }
    gl.deleteShader(shader)
    throw new Error(log)
  }
  return shader
}

function linkProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc)
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    throw new Error('WebGL2 program allocation failed.')
  }
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || 'Unknown GLSL link error'
    if (typeof process !== 'undefined' && process.env.NODE_ENV !== 'production') {
      console.error('[Qlipix WebGL2] Program link error:', log)
    }
    gl.deleteProgram(program)
    throw new Error(log)
  }
  return program
}

type FboTarget = {
  fbo: WebGLFramebuffer
  tex: WebGLTexture
  w: number
  h: number
}

function createFboTarget(gl: WebGL2RenderingContext, w: number, h: number): FboTarget | null {
  const tex = gl.createTexture()
  const fbo = gl.createFramebuffer()
  if (!tex || !fbo) {
    if (tex) gl.deleteTexture(tex)
    if (fbo) gl.deleteFramebuffer(fbo)
    return null
  }
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.bindTexture(gl.TEXTURE_2D, null)
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteFramebuffer(fbo)
    gl.deleteTexture(tex)
    return null
  }
  return { fbo, tex, w, h }
}

export class WebGL2Compositor {
  readonly gl: WebGL2RenderingContext
  private baseProgram: WebGLProgram | null = null
  private threshProgram: WebGLProgram | null = null
  private blurProgram: WebGLProgram | null = null
  private compProgram: WebGLProgram | null = null
  private vao: WebGLVertexArrayObject | null = null
  private texture: WebGLTexture | null = null
  private lutTexture: WebGLTexture | null = null
  private lutSize = 0
  private lutKey = ''
  private fboBase: FboTarget | null = null
  private fboGlowA: FboTarget | null = null
  private fboGlowB: FboTarget | null = null
  private disposed = false
  private hasTexture = false

  private baseU: Record<string, WebGLUniformLocation | null> = {}
  private threshU: Record<string, WebGLUniformLocation | null> = {}
  private blurU: Record<string, WebGLUniformLocation | null> = {}
  private compU: Record<string, WebGLUniformLocation | null> = {}

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.initPipeline()
  }

  static create(canvas: HTMLCanvasElement | OffscreenCanvas): WebGL2Compositor | null {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    }) as WebGL2RenderingContext | null
    if (!gl) return null
    try {
      return new WebGL2Compositor(gl)
    } catch (err) {
      if (typeof process !== 'undefined' && process.env.NODE_ENV !== 'production') {
        console.error('[Qlipix WebGL2] Compositor initialization failed:', err)
      }
      return null
    }
  }

  private initPipeline() {
    const gl = this.gl
    const baseProgram = linkProgram(gl, VERT_SRC, BASE_FRAG_SRC)
    const threshProgram = linkProgram(gl, VERT_SRC, THRESHOLD_FRAG_SRC)
    const blurProgram = linkProgram(gl, VERT_SRC, BLUR_FRAG_SRC)
    const compProgram = linkProgram(gl, VERT_SRC, COMPOSITE_FRAG_SRC)
    const vao = gl.createVertexArray()
    const texture = gl.createTexture()
    const lutTexture = gl.createTexture()
    if (!vao || !texture || !lutTexture) {
      gl.deleteProgram(baseProgram)
      gl.deleteProgram(threshProgram)
      gl.deleteProgram(blurProgram)
      gl.deleteProgram(compProgram)
      if (vao) gl.deleteVertexArray(vao)
      if (texture) gl.deleteTexture(texture)
      if (lutTexture) gl.deleteTexture(lutTexture)
      throw new Error('WebGL2 resource initialization failed.')
    }

    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.bindTexture(gl.TEXTURE_2D, null)

    // Initialize 2x2x2 neutral identity 3D LUT so sampler3D is always valid
    const identity = new Uint8Array([
      0, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 0, 255,
      0, 0, 255, 255, 255, 0, 255, 255, 0, 255, 255, 255, 255, 255, 255, 255,
    ])
    gl.bindTexture(gl.TEXTURE_3D, lutTexture)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 2, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, identity)
    gl.bindTexture(gl.TEXTURE_3D, null)

    this.baseProgram = baseProgram
    this.threshProgram = threshProgram
    this.blurProgram = blurProgram
    this.compProgram = compProgram
    this.vao = vao
    this.texture = texture
    this.lutTexture = lutTexture

    const loc = (prog: WebGLProgram, names: string[]) =>
      Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]))

    this.baseU = loc(baseProgram, [
      'uSource',
      'uLut3D',
      'uBox',
      'uCoverBox',
      'uResolution',
      'uAlphaChecker',
      'uOverlayOnly',
      'uBlurBackdrop',
      'uHasTexture',
      'uHasLut',
      'uLutSize',
      'uLutIntensity',
      'uMotionBlur',
      'uExposure',
      'uContrast',
      'uSaturation',
      'uTemperature',
      'uGradeEnabled',
    ])
    this.threshU = loc(threshProgram, [
      'uBase',
      'uHalation',
      'uHalationThreshold',
      'uBloom',
      'uBloomThreshold',
    ])
    this.blurU = loc(blurProgram, ['uInput', 'uTexelStep'])
    this.compU = loc(compProgram, [
      'uSource',
      'uBase',
      'uGlow',
      'uBox',
      'uResolution',
      'uAlphaChecker',
      'uOverlayOnly',
      'uHasTexture',
      'uHasGlow',
      'uMotionBlur',
      'uGrain',
      'uVignette',
      'uTime',
      'uSplitWipe',
    ])
  }

  private ensureFbos(w: number, h: number) {
    const gl = this.gl
    const halfW = Math.max(2, Math.floor(w / 2))
    const halfH = Math.max(2, Math.floor(h / 2))

    if (!this.fboBase || this.fboBase.w !== w || this.fboBase.h !== h) {
      this.releaseFbo(this.fboBase)
      this.fboBase = createFboTarget(gl, w, h)
    }
    if (!this.fboGlowA || this.fboGlowA.w !== halfW || this.fboGlowA.h !== halfH) {
      this.releaseFbo(this.fboGlowA)
      this.fboGlowA = createFboTarget(gl, halfW, halfH)
    }
    if (!this.fboGlowB || this.fboGlowB.w !== halfW || this.fboGlowB.h !== halfH) {
      this.releaseFbo(this.fboGlowB)
      this.fboGlowB = createFboTarget(gl, halfW, halfH)
    }
  }

  private releaseFbo(t: FboTarget | null) {
    if (!t) return
    const gl = this.gl
    if (!gl.isContextLost()) {
      gl.deleteFramebuffer(t.fbo)
      gl.deleteTexture(t.tex)
    }
  }

  setLut3D(lut: Lut3DData | null, key = '') {
    if (this.disposed || this.gl.isContextLost() || !this.lutTexture) return
    if (!lut) {
      this.lutSize = 0
      this.lutKey = ''
      return
    }
    if (key && key === this.lutKey && this.lutSize === lut.size) return
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGBA8,
      lut.size,
      lut.size,
      lut.size,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      lut.data,
    )
    gl.bindTexture(gl.TEXTURE_3D, null)
    this.lutSize = lut.size
    this.lutKey = key
  }

  getRendererLabel(): string {
    if (this.disposed || this.gl.isContextLost()) return 'WebGL2 Unavailable'
    const ext = this.gl.getExtension('WEBGL_debug_renderer_info')
    if (ext) {
      const renderer = this.gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      if (typeof renderer === 'string' && renderer.trim()) return renderer.trim()
    }
    return 'WebGL2 GPU'
  }

  resize(width: number, height: number) {
    if (this.disposed) return
    const w = Math.max(2, Math.round(width))
    const h = Math.max(2, Math.round(height))
    const canvas = this.gl.canvas
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
  }

  uploadSource(source: HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap | VideoFrame) {
    if (this.disposed || this.gl.isContextLost() || !this.texture) return false
    if (
      typeof HTMLVideoElement !== 'undefined' &&
      source instanceof HTMLVideoElement &&
      (source.readyState < 2 || !source.videoWidth || !source.videoHeight)
    ) {
      return false
    }
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    this.hasTexture = true
    return true
  }

  renderFrame(
    source: HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap | VideoFrame | null,
    params: CompositorParams,
    autoCloseVideoFrame = false,
  ): boolean {
    if (
      this.disposed ||
      this.gl.isContextLost() ||
      !this.baseProgram ||
      !this.threshProgram ||
      !this.blurProgram ||
      !this.compProgram ||
      !this.vao
    ) {
      if (autoCloseVideoFrame && typeof VideoFrame !== 'undefined' && source instanceof VideoFrame) {
        source.close()
      }
      return false
    }

    try {
      if (source && !params.overlayOnly) {
        this.uploadSource(source)
      }
      if (!params.overlayOnly && !this.hasTexture) {
        return false
      }

      const gl = this.gl
      const w = gl.canvas.width
      const h = gl.canvas.height
      if (!w || !h) return false

      const g = params.colorGrade
      const gradeOn = Boolean(g?.enabled && !params.overlayOnly)
      const splitWipe = gradeOn && typeof params.splitWipe === 'number' ? params.splitWipe : -1
      const halation = gradeOn ? g!.halation : 0
      const bloom = gradeOn ? g!.bloom : 0
      const grain = gradeOn ? g!.grain : 0
      const vignette = gradeOn ? g!.vignette : 0
      const needGlow = gradeOn && (halation > 0.005 || bloom > 0.005)
      const needComposite = gradeOn && (needGlow || grain > 0.005 || vignette > 0.005 || splitWipe >= 0)

      gl.bindVertexArray(this.vao)

      if (needComposite) {
        this.ensureFbos(w, h)
      }

      const useMultiPass = Boolean(needComposite && this.fboBase)

      // PASS 1: Base + Shutter Motion Blur + Primary Grade + Hardware 3D LUT
      gl.bindFramebuffer(gl.FRAMEBUFFER, useMultiPass ? this.fboBase!.fbo : null)
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, params.alphaCheckerboard || !params.overlayOnly ? 1 : 0)
      gl.clear(gl.COLOR_BUFFER_BIT)

      gl.useProgram(this.baseProgram)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.texture)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_3D, this.lutTexture)

      gl.uniform1i(this.baseU.uSource, 0)
      gl.uniform1i(this.baseU.uLut3D, 1)
      gl.uniform4f(this.baseU.uBox, params.boxX, params.boxY, params.boxW, params.boxH)
      gl.uniform4f(
        this.baseU.uCoverBox,
        params.coverBoxX ?? 0,
        params.coverBoxY ?? 0,
        params.coverBoxW ?? 1,
        params.coverBoxH ?? 1,
      )
      gl.uniform2f(this.baseU.uResolution, w, h)
      gl.uniform1i(this.baseU.uAlphaChecker, params.alphaCheckerboard ? 1 : 0)
      gl.uniform1i(this.baseU.uOverlayOnly, params.overlayOnly ? 1 : 0)
      gl.uniform1i(this.baseU.uBlurBackdrop, params.blurBackdrop ? 1 : 0)
      gl.uniform1i(this.baseU.uHasTexture, this.hasTexture ? 1 : 0)
      gl.uniform1i(this.baseU.uHasLut, gradeOn && this.lutSize >= 2 ? 1 : 0)
      gl.uniform1f(this.baseU.uLutSize, this.lutSize)
      gl.uniform1f(this.baseU.uLutIntensity, gradeOn ? g!.lutIntensity : 0)
      gl.uniform1f(this.baseU.uMotionBlur, params.motionBlur ?? 0)
      gl.uniform1f(this.baseU.uExposure, gradeOn ? g!.exposure : params.exposure ?? 0)
      gl.uniform1f(this.baseU.uContrast, gradeOn ? g!.contrast : 0)
      gl.uniform1f(this.baseU.uSaturation, gradeOn ? g!.saturation : 0)
      gl.uniform1f(this.baseU.uTemperature, gradeOn ? g!.temperature : 0)
      gl.uniform1i(this.baseU.uGradeEnabled, gradeOn ? 1 : 0)

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

      if (!useMultiPass) {
        gl.bindVertexArray(null)
        return true
      }

      // PASS 2 & 3: Separable Gaussian Film Halation + Highlight Bloom (half-res ping-pong FBOs)
      let hasGlow = false
      if (needGlow && this.fboGlowA && this.fboGlowB) {
        const gw = this.fboGlowA.w
        const gh = this.fboGlowA.h

        // Pass 2: Extract highlights into fboGlowA
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGlowA.fbo)
        gl.viewport(0, 0, gw, gh)
        gl.useProgram(this.threshProgram)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, this.fboBase!.tex)
        gl.uniform1i(this.threshU.uBase, 0)
        gl.uniform1f(this.threshU.uHalation, halation)
        gl.uniform1f(this.threshU.uHalationThreshold, g!.halationThreshold)
        gl.uniform1f(this.threshU.uBloom, bloom)
        gl.uniform1f(this.threshU.uBloomThreshold, g!.bloomThreshold)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

        // Pass 3a: Horizontal 13-tap Gaussian Blur (fboGlowA -> fboGlowB)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGlowB.fbo)
        gl.useProgram(this.blurProgram)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, this.fboGlowA.tex)
        gl.uniform1i(this.blurU.uInput, 0)
        gl.uniform2f(this.blurU.uTexelStep, 1 / gw, 0)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

        // Pass 3b: Vertical 13-tap Gaussian Blur (fboGlowB -> fboGlowA)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGlowA.fbo)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, this.fboGlowB.tex)
        gl.uniform2f(this.blurU.uTexelStep, 0, 1 / gh)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

        hasGlow = true
      }

      // PASS 4: Final Screen Composite + 35mm Grain + Lens Vignette + Before/After Split Wipe
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, w, h)
      gl.useProgram(this.compProgram)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.texture)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, this.fboBase!.tex)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, hasGlow ? this.fboGlowA!.tex : this.fboBase!.tex)

      gl.uniform1i(this.compU.uSource, 0)
      gl.uniform1i(this.compU.uBase, 1)
      gl.uniform1i(this.compU.uGlow, 2)
      gl.uniform4f(this.compU.uBox, params.boxX, params.boxY, params.boxW, params.boxH)
      gl.uniform2f(this.compU.uResolution, w, h)
      gl.uniform1i(this.compU.uAlphaChecker, params.alphaCheckerboard ? 1 : 0)
      gl.uniform1i(this.compU.uOverlayOnly, params.overlayOnly ? 1 : 0)
      gl.uniform1i(this.compU.uHasTexture, this.hasTexture ? 1 : 0)
      gl.uniform1i(this.compU.uHasGlow, hasGlow ? 1 : 0)
      gl.uniform1f(this.compU.uMotionBlur, params.motionBlur ?? 0)
      gl.uniform1f(this.compU.uGrain, grain)
      gl.uniform1f(this.compU.uVignette, vignette)
      gl.uniform1f(this.compU.uTime, params.timeSec ?? 0)
      gl.uniform1f(this.compU.uSplitWipe, splitWipe)

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.bindVertexArray(null)
      return true
    } finally {
      if (autoCloseVideoFrame && typeof VideoFrame !== 'undefined' && source instanceof VideoFrame) {
        source.close()
      }
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    const gl = this.gl
    this.releaseFbo(this.fboBase)
    this.releaseFbo(this.fboGlowA)
    this.releaseFbo(this.fboGlowB)
    this.fboBase = null
    this.fboGlowA = null
    this.fboGlowB = null
    if (!gl.isContextLost()) {
      if (this.texture) gl.deleteTexture(this.texture)
      if (this.lutTexture) gl.deleteTexture(this.lutTexture)
      if (this.vao) gl.deleteVertexArray(this.vao)
      if (this.baseProgram) gl.deleteProgram(this.baseProgram)
      if (this.threshProgram) gl.deleteProgram(this.threshProgram)
      if (this.blurProgram) gl.deleteProgram(this.blurProgram)
      if (this.compProgram) gl.deleteProgram(this.compProgram)
    }
    this.texture = null
    this.lutTexture = null
    this.vao = null
    this.baseProgram = null
    this.threshProgram = null
    this.blurProgram = null
    this.compProgram = null
    this.hasTexture = false
    this.lutSize = 0
    this.lutKey = ''
  }
}
