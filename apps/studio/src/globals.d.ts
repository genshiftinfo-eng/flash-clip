declare module '*.css'
declare module 'soundtouchjs' {
  export class SoundTouch {
    tempo: number
    pitch: number
    rate: number
    pitchSemitones: number
    clear(): void
  }
  export interface SoundTouchSource {
    extract(target: Float32Array, numFrames: number, position: number): number
  }
  export class SimpleFilter {
    constructor(source: SoundTouchSource, pipe: SoundTouch)
    sourcePosition: number
    extract(target: Float32Array, numFrames: number): number
  }
}

