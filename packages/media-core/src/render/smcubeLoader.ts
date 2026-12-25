// Smol-Cube Binary Float16 (.smcube) Encoder, Decoder & CORS-Safe WebGL2 TEXTURE_3D Uploader
// Format inspired by aras-p/smol-cube (MIT/Unlicense):
//   Header (16 bytes, little-endian):
//     0..3   ASCII Magic "SMCB" (0x53 0x4D 0x43 0x42)
//     4..5   uint16 version = 1
//     6..7   uint16 size (N for N x N x N 3D LUT, e.g. 17 or 33)
//     8..9   uint16 channels = 3 (RGB Float16)
//     10..11 uint16 flags = 0
//     12..15 uint32 payloadByteLength (= N*N*N*3*2)
//   Payload:
//     N*N*N*3 IEEE-754 binary16 (Float16) values in R-fastest, G-middle, B-slowest (.cube order)

import type { Lut3DData } from '../../colorStudio'

const MAGIC = 0x42434d53 // 'SMCB' little-endian
const HEADER_BYTES = 16

const f32View = new Float32Array(1)
const u32View = new Uint32Array(f32View.buffer)

export function float32ToFloat16(val: number): number {
  f32View[0] = val
  const x = u32View[0]
  const sign = (x >> 16) & 0x8000
  const exp = ((x >> 23) & 0xff) - 127 + 15
  let mant = x & 0x007fffff

  if (exp <= 0) {
    if (exp < -10) return sign
    mant = (mant | 0x00800000) >> (1 - exp)
    return sign | ((mant + 0x00001000) >> 13)
  }
  if (exp >= 31) {
    return sign | 0x7c00
  }
  return sign | (exp << 10) | ((mant + 0x00001000) >> 13)
}

export function float16ToFloat32(h: number): number {
  const sign = (h & 0x8000) << 16
  let exp = (h >> 10) & 0x1f
  let mant = h & 0x03ff

  if (exp === 0) {
    if (mant === 0) {
      u32View[0] = sign
      return f32View[0]
    }
    while ((mant & 0x0400) === 0) {
      mant <<= 1
      exp -= 1
    }
    exp += 1
    mant &= ~0x0400
  } else if (exp === 31) {
    u32View[0] = sign | 0x7f800000 | (mant << 13)
    return f32View[0]
  }

  exp = exp + (127 - 15)
  u32View[0] = sign | (exp << 23) | (mant << 13)
  return f32View[0]
}

export function encodeSmcube(size: number, rgbFloat32: Float32Array): Uint8Array {
  const count = size * size * size
  if (size < 2 || size > 65 || rgbFloat32.length < count * 3) {
    throw new Error(`Invalid LUT dimensions for .smcube encoding: size=${size}`)
  }
  const payloadBytes = count * 3 * 2
  const buf = new ArrayBuffer(HEADER_BYTES + payloadBytes)
  const dv = new DataView(buf)
  dv.setUint32(0, MAGIC, true)
  dv.setUint16(4, 1, true)
  dv.setUint16(6, size, true)
  dv.setUint16(8, 3, true)
  dv.setUint16(10, 0, true)
  dv.setUint32(12, payloadBytes, true)

  const outU16 = new Uint16Array(buf, HEADER_BYTES, count * 3)
  for (let i = 0; i < count * 3; i++) {
    outU16[i] = float32ToFloat16(rgbFloat32[i])
  }
  return new Uint8Array(buf)
}

export function decodeSmcube(buffer: ArrayBuffer | Uint8Array, title = 'Smol-Cube LUT'): Lut3DData {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  if (bytes.byteLength < HEADER_BYTES) {
    throw new Error('Truncated .smcube LUT file.')
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (dv.getUint32(0, true) !== MAGIC) {
    throw new Error('Invalid .smcube header magic.')
  }
  const version = dv.getUint16(4, true)
  if (version !== 1) {
    throw new Error(`Unsupported .smcube version: ${version}`)
  }
  const size = dv.getUint16(6, true)
  const channels = dv.getUint16(8, true)
  const payloadBytes = dv.getUint32(12, true)
  const count = size * size * size
  const expected = count * channels * 2
  if (size < 2 || size > 65 || channels !== 3 || payloadBytes !== expected || bytes.byteLength < HEADER_BYTES + expected) {
    throw new Error('Corrupt .smcube LUT payload.')
  }

  const rgba = new Uint8Array(count * 4)
  let srcOff = HEADER_BYTES
  for (let i = 0; i < count; i++) {
    const r = float16ToFloat32(dv.getUint16(srcOff, true))
    const g = float16ToFloat32(dv.getUint16(srcOff + 2, true))
    const b = float16ToFloat32(dv.getUint16(srcOff + 4, true))
    srcOff += 6
    const p = i * 4
    rgba[p] = Math.max(0, Math.min(255, Math.round(r * 255)))
    rgba[p + 1] = Math.max(0, Math.min(255, Math.round(g * 255)))
    rgba[p + 2] = Math.max(0, Math.min(255, Math.round(b * 255)))
    rgba[p + 3] = 255
  }
  return { size, title, data: rgba, domainMin: [0, 0, 0], domainMax: [1, 1, 1] }
}

export function parseCubeToSmcube(text: string): { size: number; title: string; binary: Uint8Array } {
  const lines = text.split(/\r?\n/)
  let size = 0
  let title = 'Custom LUT'
  const values: number[] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('TITLE')) {
      title = line.replace(/^TITLE\s+/, '').replace(/^"|"$/g, '') || title
      continue
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      size = Number(line.split(/\s+/)[1])
      continue
    }
    if (/^[A-Z_]+/.test(line)) continue
    const parts = line.split(/\s+/)
    if (parts.length >= 3) {
      const r = Number(parts[0])
      const g = Number(parts[1])
      const b = Number(parts[2])
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        values.push(r, g, b)
      }
    }
  }
  const expected = size * size * size * 3
  if (!size || values.length < expected) {
    throw new Error('Invalid .cube LUT: missing LUT_3D_SIZE or RGB samples.')
  }
  const binary = encodeSmcube(size, new Float32Array(values.slice(0, expected)))
  return { size, title, binary }
}

// Uploads a decoded Lut3DData into a WebGL2 TEXTURE_3D cleanly (zero canvas taint)
export function uploadLut3DToWebGL2(
  gl: WebGL2RenderingContext,
  lut: Lut3DData,
  existingTexture?: WebGLTexture | null,
): WebGLTexture {
  const tex = existingTexture ?? gl.createTexture()
  if (!tex) throw new Error('Failed to allocate WebGL2 TEXTURE_3D.')
  gl.bindTexture(gl.TEXTURE_3D, tex)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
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
  return tex
}

export async function loadSmcubeLut3D(url: string, title = 'Smol-Cube LUT'): Promise<Lut3DData> {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
  if (!res.ok) throw new Error(`Failed to fetch .smcube LUT (${res.status}): ${url}`)
  const buf = await res.arrayBuffer()
  return decodeSmcube(buf, title)
}
