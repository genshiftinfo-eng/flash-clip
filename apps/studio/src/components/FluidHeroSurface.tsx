'use client'
import { useEffect, useRef, useState } from 'react'
import {
  detectInitialMotionQuality,
  downgradeMotionQuality,
  isCoarsePointer,
  prefersReducedMotion,
  type MotionQuality,
} from '../lib/motion/tokens'
import { fluidBus } from '../lib/motion/fluidBus'

const MAX_RIPPLES = 14

interface RippleImpulse {
  x: number // normalized 0..1
  y: number // normalized 0..1 (top=0, bottom=1)
  birth: number // seconds
  strength: number // 0..1.6
  speed: number // UV units per second
  wavelength: number
}

const VERTEX_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

const FRAGMENT_SRC = `
precision mediump float;
varying vec2 v_uv;

uniform float u_time;
uniform vec2 u_res;
uniform vec2 u_cursor;
uniform float u_cursorAlpha;
uniform float u_focusEnergy;
uniform float u_dragEnergy;
uniform vec4 u_ripples[${MAX_RIPPLES}];
uniform vec2 u_rippleMeta[${MAX_RIPPLES}];

// Qlipix #7B49D9 royal violet-to-white hero light palette
const vec3 COL_WHITE = vec3(1.0, 1.0, 1.0);
const vec3 COL_SKY_CORE = vec3(0.573, 0.404, 0.890);   // #9267E3 luminous #7B49D9 tint
const vec3 COL_WAVE_CORE = vec3(0.682, 0.549, 0.933);  // #AE8CEE
const vec3 COL_MIST_LEFT = vec3(0.769, 0.686, 0.957);  // #C4AFF4
const vec3 COL_MIST_SOFT = vec3(0.875, 0.827, 0.980);  // #DFD3FA
const vec3 COL_PALE_BLUE = vec3(0.925, 0.894, 0.992);  // #ECE4FD

vec3 sampleHeroField(vec2 uv, float phase) {
  // Seamless 28-second trigonometric drift (exact 2*PI cycle)
  float s1 = sin(phase);
  float c1 = cos(phase);
  float s2 = sin(phase * 2.0 + 0.7);
  float c2 = cos(phase * 2.0 - 0.5);

  // Subtle vertical y where top=0, bottom=1
  vec2 p = vec2(uv.x, 1.0 - uv.y);

  // Primary crown dome at top-center
  vec2 cTop = vec2(0.50 + 0.055 * s1, -0.05 + 0.025 * c1);
  vec2 dTop = (p - cTop) / vec2(0.86, 0.58);
  float gTop = exp(-dot(dTop, dTop) * 1.48);

  // Left atmospheric current
  vec2 cLeft = vec2(0.15 + 0.05 * c1, 0.13 + 0.04 * s2);
  vec2 dLeft = (p - cLeft) / vec2(0.64, 0.44);
  float gLeft = exp(-dot(dLeft, dLeft) * 1.65);

  // Right atmospheric current
  vec2 cRight = vec2(0.85 - 0.05 * s1, 0.11 + 0.035 * c2);
  vec2 dRight = (p - cRight) / vec2(0.62, 0.43);
  float gRight = exp(-dot(dRight, dRight) * 1.72);

  // Soft internal luminance variation (caustic density)
  float density = 0.5 + 0.5 * sin(p.x * 4.2 + phase + sin(p.y * 3.4 - phase) * 0.65);

  vec3 col = COL_WHITE;
  col = mix(col, COL_MIST_SOFT, clamp(gTop * 0.28 + gLeft * 0.22 + gRight * 0.20, 0.0, 1.0));
  col = mix(col, COL_MIST_LEFT, clamp(gLeft * 0.40, 0.0, 1.0));
  col = mix(col, COL_WAVE_CORE, clamp(gRight * 0.34 + gTop * 0.36, 0.0, 1.0));
  col = mix(col, COL_SKY_CORE, clamp(gTop * (0.44 + 0.07 * density), 0.0, 1.0));

  // Seamless blend into pure #FFFFFF before the bottom edge of the hero
  float bottomFade = smoothstep(0.96, 0.60, p.y);
  return mix(COL_WHITE, col, bottomFade);
}

void main() {
  float aspect = u_res.x / max(1.0, u_res.y);
  // 28-second seamless cycle
  float phase = (u_time / 28.0) * 6.2831853;

  // Shallow-water wave height and analytical gradient (dh/dx, dh/dy)
  float hSum = 0.0;
  vec2 grad = vec2(0.0);

  vec2 p = vec2(v_uv.x, 1.0 - v_uv.y);

  // Subtle ambient slow swell
  float swellPhase = p.x * 5.2 - phase + p.y * 3.1;
  grad.x += cos(swellPhase) * 0.0022;
  grad.y += sin(swellPhase * 0.8 + phase) * 0.0018;

  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 rp = u_ripples[i];
    if (rp.w > 0.001) {
      float age = u_time - rp.z;
      if (age >= 0.0 && age < 4.5) {
        vec2 delta = p - rp.xy;
        vec2 deltaAspect = vec2(delta.x * aspect, delta.y);
        float dist = length(deltaAspect);
        float speed = u_rippleMeta[i].x;
        float k = u_rippleMeta[i].y;
        float front = age * speed;
        float diff = dist - front;

        // Localized wave packet envelope around propagating ring
        float ringWidth = 0.065 + age * 0.042;
        float env = exp(-(diff * diff) / (2.0 * ringWidth * ringWidth));
        // Smooth launch & natural attenuation
        float launch = smoothstep(0.0, 0.055, age);
        float atten = exp(-age * 1.18) / (1.0 + dist * 2.1);
        float amp = rp.w * launch * atten * env;

        float wave = sin(diff * k);
        float dWave = cos(diff * k) * k;

        hSum += wave * amp;
        vec2 dir = dist > 0.0005 ? (deltaAspect / dist) : vec2(0.0);
        grad += dir * (dWave * amp * 0.00115);
      }
    }
  }

  // Clamp refraction so colors stay refined and calm
  vec2 refractedUv = clamp(v_uv + vec2(grad.x / max(0.5, aspect), -grad.y) * (1.0 + u_dragEnergy * 0.25), 0.0, 1.0);
  vec3 color = sampleHeroField(refractedUv, phase);

  // Restrained specular water highlight along wave crests
  float crest = clamp(grad.x * 5.5 - grad.y * 6.5 + hSum * 0.16, -0.25, 0.35);
  float topMask = smoothstep(0.95, 0.12, p.y);
  color += vec3(0.14, 0.08, 0.24) * max(0.0, crest) * topMask * 0.38;
  color -= vec3(0.03, 0.05, 0.0) * max(0.0, -crest) * topMask * 0.22;

  // Integrated diffused violet cursor illumination (220-420px soft radius, 6-14% opacity)
  vec2 curDelta = vec2((p.x - u_cursor.x) * aspect, p.y - u_cursor.y);
  float curDist = length(curDelta);
  // Soft Gaussian halo — no visible circular edge
  float glowRadius = 0.28 + u_focusEnergy * 0.08;
  float glow = exp(-(curDist * curDist) / (2.0 * glowRadius * glowRadius));
  float glowStrength = (0.095 + u_focusEnergy * 0.045 + u_dragEnergy * 0.045) * u_cursorAlpha * smoothstep(0.98, 0.38, p.y);
  color = mix(color, COL_SKY_CORE, clamp(glow * glowStrength, 0.0, 0.18));

  // Subtle focus energy warmth around hero center when link input is active
  if (u_focusEnergy > 0.001) {
    vec2 inputCenter = vec2(0.5, 0.36);
    vec2 fDelta = vec2((p.x - inputCenter.x) * aspect, (p.y - inputCenter.y) * 1.4);
    float fGlow = exp(-dot(fDelta, fDelta) * 2.6) * u_focusEnergy * 0.11 * smoothstep(0.95, 0.42, p.y);
    color = mix(color, COL_WAVE_CORE, clamp(fGlow, 0.0, 0.14));
  }

  // Final guarantee of pure white bottom transition seam
  float seamMask = smoothstep(1.0, 0.82, p.y);
  color = mix(COL_WHITE, clamp(color, 0.0, 1.0), seamMask);

  gl_FragColor = vec4(color, 1.0);
}
`

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

export function FluidHeroSurface({ containerRef }: { containerRef: React.RefObject<HTMLDivElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [quality, setQuality] = useState<MotionQuality>('essential')
  const qualityRef = useRef<MotionQuality>('essential')

  useEffect(() => {
    const detected = detectInitialMotionQuality()
    qualityRef.current = detected
    setQuality(detected)

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMqChange = () => {
      const next: MotionQuality = mq.matches ? 'essential' : detectInitialMotionQuality()
      qualityRef.current = next
      setQuality(next)
    }
    mq.addEventListener('change', onMqChange)
    return () => mq.removeEventListener('change', onMqChange)
  }, [])

  useEffect(() => {
    const host = containerRef.current
    const canvas = canvasRef.current
    if (!host || !canvas || quality === 'essential' || prefersReducedMotion()) {
      return
    }

    const coarse = isCoarsePointer()
    const ripples: RippleImpulse[] = []
    let rippleCursor = 0

    // Mutable pointer & inertia state (zero React re-renders)
    const cursorTarget = { x: 0.5, y: 0.28, alpha: 0 }
    const cursorSmooth = { x: 0.5, y: 0.28, alpha: 0 }
    let lastMoveX = -1
    let lastMoveY = -1
    let lastMoveTime = 0
    let lastWakeEmitAt = 0

    let focusTarget = 0
    let focusSmooth = 0
    let dragTarget = 0
    let dragSmooth = 0

    let visibleInViewport = true
    let pageVisible = !document.hidden
    let disposed = false
    let rafId = 0
    const startTime = performance.now()
    let prevFrameAt = startTime
    let slowFrames = 0

    const getSimTime = () => (performance.now() - startTime) * 0.001

    const pushRipple = (
      normX: number,
      normY: number,
      strength: number,
      speed = 0.29,
      wavelength = 38,
    ) => {
      if (normX < -0.15 || normX > 1.15 || normY < -0.15 || normY > 1.15) return
      const item: RippleImpulse = {
        x: normX,
        y: normY,
        birth: getSimTime(),
        strength: Math.min(1.5, Math.max(0.08, strength)),
        speed,
        wavelength,
      }
      if (ripples.length < MAX_RIPPLES) {
        ripples.push(item)
      } else {
        ripples[rippleCursor % MAX_RIPPLES] = item
        rippleCursor++
      }
    }

    const clientToNorm = (clientX: number, clientY: number) => {
      const rect = host.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      return {
        x: (clientX - rect.left) / rect.width,
        y: (clientY - rect.top) / rect.height,
        inside:
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom,
      }
    }

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch' || coarse) return
      const pt = clientToNorm(ev.clientX, ev.clientY)
      if (!pt || !pt.inside) {
        cursorTarget.alpha = 0
        return
      }
      cursorTarget.x = pt.x
      cursorTarget.y = pt.y
      cursorTarget.alpha = 1

      const now = performance.now()
      if (lastMoveX >= 0) {
        const dt = Math.max(8, now - lastMoveTime)
        const distPx = Math.hypot(ev.clientX - lastMoveX, ev.clientY - lastMoveY)
        const velocity = distPx / dt // px/ms
        if (distPx > 14 && now - lastWakeEmitAt > 68) {
          const strength = Math.min(0.62, 0.16 + velocity * 0.34)
          pushRipple(pt.x, pt.y, strength, 0.25 + Math.min(0.14, velocity * 0.08), 44)
          lastWakeEmitAt = now
        }
      }
      lastMoveX = ev.clientX
      lastMoveY = ev.clientY
      lastMoveTime = now
    }

    const onPointerLeave = () => {
      cursorTarget.alpha = 0
      lastMoveX = -1
      lastMoveY = -1
    }

    const onPointerDown = (ev: PointerEvent) => {
      const pt = clientToNorm(ev.clientX, ev.clientY)
      if (!pt || !pt.inside) return
      const isTouch = ev.pointerType === 'touch'
      pushRipple(pt.x, pt.y, isTouch ? 0.82 : 1.08, 0.34, 34)
      if (!isTouch) {
        cursorTarget.x = pt.x
        cursorTarget.y = pt.y
        cursorTarget.alpha = 1
      }
    }

    const unsubImpulse = fluidBus.subscribeImpulse((imp) => {
      const pt = clientToNorm(imp.clientX, imp.clientY)
      if (!pt) return
      pushRipple(pt.x, pt.y, imp.strength, 0.32, 32)
      if (!coarse) {
        cursorTarget.x = pt.x
        cursorTarget.y = pt.y
        cursorTarget.alpha = Math.max(cursorTarget.alpha, 0.75)
      }
    })

    const unsubFocus = fluidBus.subscribeFocus((state) => {
      focusTarget = state.active ? 1 : 0
      if (state.active && typeof state.clientX === 'number' && typeof state.clientY === 'number') {
        const pt = clientToNorm(state.clientX, state.clientY)
        if (pt) {
          pushRipple(pt.x, pt.y, 0.72, 0.31, 34)
          if (!coarse) {
            cursorTarget.x = pt.x
            cursorTarget.y = pt.y
            cursorTarget.alpha = Math.max(cursorTarget.alpha, 0.85)
          }
        }
      }
    })

    const unsubDrag = fluidBus.subscribeDrag((active) => {
      dragTarget = active ? 1 : 0
    })

    host.addEventListener('pointermove', onPointerMove, { passive: true })
    host.addEventListener('pointerleave', onPointerLeave, { passive: true })
    host.addEventListener('pointerdown', onPointerDown, { passive: true })

    // Visibility & offscreen suspension
    const onVisibility = () => {
      pageVisible = !document.hidden
      if (pageVisible && visibleInViewport && !disposed) {
        prevFrameAt = performance.now()
        if (!rafId) rafId = requestAnimationFrame(tick)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    let io: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          visibleInViewport = entries.some((entry) => entry.isIntersecting)
          if (visibleInViewport && pageVisible && !disposed && !rafId) {
            prevFrameAt = performance.now()
            rafId = requestAnimationFrame(tick)
          }
        },
        { rootMargin: '80px 0px 80px 0px', threshold: 0.01 },
      )
      io.observe(host)
    }

    // Resize handling
    let width = 1
    let height = 1
    const maxDpr = quality === 'high' ? 1.5 : 1.0

    const resize = () => {
      const rect = host.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
      const scale = quality === 'high' ? dpr : Math.min(dpr, 0.75)
      width = Math.max(2, Math.floor(rect.width * scale))
      height = Math.max(2, Math.floor(rect.height * scale))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    ro?.observe(host)
    resize()

    // Setup WebGL renderer (high) or Canvas 2D renderer (balanced)
    let gl: WebGLRenderingContext | null = null
    let program: WebGLProgram | null = null
    let quadBuf: WebGLBuffer | null = null
    let ctx2d: CanvasRenderingContext2D | null = null

    let uTime: WebGLUniformLocation | null = null
    let uRes: WebGLUniformLocation | null = null
    let uCursor: WebGLUniformLocation | null = null
    let uCursorAlpha: WebGLUniformLocation | null = null
    let uFocusEnergy: WebGLUniformLocation | null = null
    let uDragEnergy: WebGLUniformLocation | null = null
    let uRipples: WebGLUniformLocation | null = null
    let uRippleMeta: WebGLUniformLocation | null = null
    const rippleData = new Float32Array(MAX_RIPPLES * 4)
    const rippleMeta = new Float32Array(MAX_RIPPLES * 2)

    const onContextLost = (ev: Event) => {
      ev.preventDefault()
      if (!disposed) {
        const next = downgradeMotionQuality(qualityRef.current)
        qualityRef.current = next
        setQuality(next)
      }
    }

    if (quality === 'high') {
      gl =
        canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }) ||
        canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' })

      if (gl) {
        const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SRC)
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC)
        if (vs && fs) {
          program = gl.createProgram()
          if (program) {
            gl.attachShader(program, vs)
            gl.attachShader(program, fs)
            gl.linkProgram(program)
            if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
              gl.useProgram(program)
              quadBuf = gl.createBuffer()
              gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf)
              gl.bufferData(
                gl.ARRAY_BUFFER,
                new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
                gl.STATIC_DRAW,
              )
              const aPos = gl.getAttribLocation(program, 'a_pos')
              gl.enableVertexAttribArray(aPos)
              gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

              uTime = gl.getUniformLocation(program, 'u_time')
              uRes = gl.getUniformLocation(program, 'u_res')
              uCursor = gl.getUniformLocation(program, 'u_cursor')
              uCursorAlpha = gl.getUniformLocation(program, 'u_cursorAlpha')
              uFocusEnergy = gl.getUniformLocation(program, 'u_focusEnergy')
              uDragEnergy = gl.getUniformLocation(program, 'u_dragEnergy')
              uRipples = gl.getUniformLocation(program, 'u_ripples')
              uRippleMeta = gl.getUniformLocation(program, 'u_rippleMeta')
            } else {
              gl.deleteProgram(program)
              program = null
            }
          }
          gl.deleteShader(vs)
          gl.deleteShader(fs)
        }
        canvas.addEventListener('webglcontextlost', onContextLost)
      }

      if (!gl || !program) {
        // Automatic graceful fallback to balanced Canvas 2D
        qualityRef.current = 'balanced'
        setQuality('balanced')
        return () => {
          disposed = true
          host.removeEventListener('pointermove', onPointerMove)
          host.removeEventListener('pointerleave', onPointerLeave)
          host.removeEventListener('pointerdown', onPointerDown)
          document.removeEventListener('visibilitychange', onVisibility)
          canvas.removeEventListener('webglcontextlost', onContextLost)
          unsubImpulse()
          unsubFocus()
          unsubDrag()
          io?.disconnect()
          ro?.disconnect()
        }
      }
    } else {
      ctx2d = canvas.getContext('2d', { alpha: false })
      if (!ctx2d) {
        qualityRef.current = 'essential'
        setQuality('essential')
        return
      }
    }

    const render2D = (simT: number) => {
      if (!ctx2d) return
      const w = canvas.width
      const h = canvas.height
      const phase = (simT / 28) * Math.PI * 2

      ctx2d.fillStyle = '#ffffff'
      ctx2d.fillRect(0, 0, w, h)

      // Ambient drifting Qlipix blue-to-white washes
      const drawWash = (cx: number, cy: number, rx: number, ry: number, c0: string, c1: string) => {
        ctx2d!.save()
        ctx2d!.translate(cx * w, cy * h)
        ctx2d!.scale(rx * w, ry * h)
        const grad = ctx2d!.createRadialGradient(0, 0, 0, 0, 0, 1)
        grad.addColorStop(0, c0)
        grad.addColorStop(0.55, c1)
        grad.addColorStop(1, 'rgba(255,255,255,0)')
        ctx2d!.fillStyle = grad
        ctx2d!.fillRect(-1, -1, 2, 2)
        ctx2d!.restore()
      }

      drawWash(
        0.5 + 0.05 * Math.sin(phase),
        -0.04 + 0.02 * Math.cos(phase),
        0.88,
        0.64,
        'rgba(123, 73, 217, 0.34)',
        'rgba(155, 114, 232, 0.16)',
      )
      drawWash(
        0.15 + 0.045 * Math.cos(phase),
        0.12 + 0.035 * Math.sin(phase * 2),
        0.66,
        0.48,
        'rgba(174, 140, 238, 0.32)',
        'rgba(216, 199, 246, 0.14)',
      )
      drawWash(
        0.85 - 0.045 * Math.sin(phase),
        0.11 + 0.03 * Math.cos(phase * 2),
        0.64,
        0.46,
        'rgba(146, 103, 227, 0.28)',
        'rgba(223, 211, 250, 0.12)',
      )

      // Soft diffused cursor illumination
      if (cursorSmooth.alpha > 0.01) {
        const rad = Math.max(w, h) * (0.28 + focusSmooth * 0.06)
        const gx = cursorSmooth.x * w
        const gy = cursorSmooth.y * h
        const glow = ctx2d.createRadialGradient(gx, gy, 0, gx, gy, rad)
        const alpha = (0.1 + focusSmooth * 0.04 + dragSmooth * 0.04) * cursorSmooth.alpha
        glow.addColorStop(0, `rgba(123, 73, 217, ${alpha.toFixed(3)})`)
        glow.addColorStop(0.6, `rgba(174, 140, 238, ${(alpha * 0.35).toFixed(3)})`)
        glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx2d.fillStyle = glow
        ctx2d.fillRect(0, 0, w, h)
      }

      // Soft refracted wave bands (not hard rings)
      for (const rp of ripples) {
        const age = simT - rp.birth
        if (age < 0 || age > 3.2) continue
        const env = Math.min(1, age / 0.08) * Math.exp(-age * 1.25)
        const radius = age * rp.speed * Math.max(w, h)
        const band = 26 + age * 28
        if (radius < 2) continue
        const rx = rp.x * w
        const ry = rp.y * h
        const inner = Math.max(0, radius - band)
        const outer = radius + band
        const grad = ctx2d.createRadialGradient(rx, ry, inner, rx, ry, outer)
        const peakAlpha = Math.min(0.14, 0.11 * rp.strength * env)
        grad.addColorStop(0, 'rgba(123, 73, 217, 0)')
        grad.addColorStop(0.42, `rgba(123, 73, 217, ${(peakAlpha * 0.65).toFixed(4)})`)
        grad.addColorStop(0.55, `rgba(255, 255, 255, ${(peakAlpha * 0.9).toFixed(4)})`)
        grad.addColorStop(1, 'rgba(123, 73, 217, 0)')
        ctx2d.fillStyle = grad
        ctx2d.fillRect(0, 0, w, h)
      }

      // Guarantee seamless pure white fade at bottom of hero
      const bottomMask = ctx2d.createLinearGradient(0, h * 0.72, 0, h)
      bottomMask.addColorStop(0, 'rgba(255, 255, 255, 0)')
      bottomMask.addColorStop(1, 'rgba(255, 255, 255, 1)')
      ctx2d.fillStyle = bottomMask
      ctx2d.fillRect(0, h * 0.72, w, h * 0.28)
    }

    const tick = (now: number) => {
      rafId = 0
      if (disposed || !visibleInViewport || !pageVisible) return

      const dtMs = Math.min(64, Math.max(4, now - prevFrameAt))
      prevFrameAt = now
      const dt = dtMs * 0.001

      // Adaptive performance guard: auto-downgrade if consistently below 28fps
      if (dtMs > 38) {
        slowFrames++
        if (slowFrames >= 24 && qualityRef.current !== 'essential') {
          const next = downgradeMotionQuality(qualityRef.current)
          qualityRef.current = next
          setQuality(next)
          return
        }
      } else if (slowFrames > 0) {
        slowFrames = Math.max(0, slowFrames - 1)
      }

      // Frame-rate independent exponential smoothing for inertia
      const cursorLerp = 1 - Math.exp(-dt * 7.5)
      cursorSmooth.x += (cursorTarget.x - cursorSmooth.x) * cursorLerp
      cursorSmooth.y += (cursorTarget.y - cursorSmooth.y) * cursorLerp
      cursorSmooth.alpha += (cursorTarget.alpha - cursorSmooth.alpha) * (1 - Math.exp(-dt * 5.2))
      focusSmooth += (focusTarget - focusSmooth) * (1 - Math.exp(-dt * 6.5))
      dragSmooth += (dragTarget - dragSmooth) * (1 - Math.exp(-dt * 8.0))

      const simT = (now - startTime) * 0.001

      if (gl && program) {
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.useProgram(program)
        gl.uniform1f(uTime, simT)
        gl.uniform2f(uRes, canvas.width, canvas.height)
        gl.uniform2f(uCursor, cursorSmooth.x, cursorSmooth.y)
        gl.uniform1f(uCursorAlpha, cursorSmooth.alpha)
        gl.uniform1f(uFocusEnergy, focusSmooth)
        gl.uniform1f(uDragEnergy, dragSmooth)

        for (let i = 0; i < MAX_RIPPLES; i++) {
          const rp = ripples[i]
          const base4 = i * 4
          const base2 = i * 2
          if (rp && simT - rp.birth < 4.5) {
            rippleData[base4] = rp.x
            rippleData[base4 + 1] = rp.y
            rippleData[base4 + 2] = rp.birth
            rippleData[base4 + 3] = rp.strength
            rippleMeta[base2] = rp.speed
            rippleMeta[base2 + 1] = rp.wavelength
          } else {
            rippleData[base4] = 0
            rippleData[base4 + 1] = 0
            rippleData[base4 + 2] = -10
            rippleData[base4 + 3] = 0
            rippleMeta[base2] = 0.28
            rippleMeta[base2 + 1] = 36
          }
        }
        gl.uniform4fv(uRipples, rippleData)
        gl.uniform2fv(uRippleMeta, rippleMeta)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
      } else if (ctx2d) {
        render2D(simT)
      }

      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)

    return () => {
      disposed = true
      if (rafId) cancelAnimationFrame(rafId)
      host.removeEventListener('pointermove', onPointerMove)
      host.removeEventListener('pointerleave', onPointerLeave)
      host.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      unsubImpulse()
      unsubFocus()
      unsubDrag()
      io?.disconnect()
      ro?.disconnect()
      if (gl) {
        if (quadBuf) gl.deleteBuffer(quadBuf)
        if (program) gl.deleteProgram(program)
      }
    }
  }, [containerRef, quality])

  return (
    <div
      className={`ql-fluid-backdrop ql-fluid-quality-${quality}`}
      data-fluid-quality={quality}
      aria-hidden="true"
    >
      {quality !== 'essential' && <canvas ref={canvasRef} className="ql-fluid-canvas" />}
    </div>
  )
}
