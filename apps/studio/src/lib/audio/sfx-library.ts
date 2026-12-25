export type SfxCategory =
  | 'whoosh'
  | 'pop'
  | 'click'
  | 'notification'
  | 'riser'
  | 'impact'
  | 'bleep';

export interface SfxItem {
  id: string;
  name: string;
  category: SfxCategory;
  durationSec: number;
}

export interface SfxLibraryProvider {
  listItems(): SfxItem[];
  renderAudioBuffer(id: string): Promise<AudioBuffer>;
}

const SFX_CATALOG: SfxItem[] = [
  { id: 'sfx-whoosh-fast', name: 'Fast Air Whoosh', category: 'whoosh', durationSec: 0.45 },
  { id: 'sfx-whoosh-deep', name: 'Deep Cinematic Swish', category: 'whoosh', durationSec: 0.72 },
  { id: 'sfx-whoosh-whip', name: 'Whip Pan Transition', category: 'whoosh', durationSec: 0.34 },
  { id: 'sfx-pop-bubble', name: 'Bubble Pop', category: 'pop', durationSec: 0.16 },
  { id: 'sfx-pop-plop', name: 'Soft UI Plop', category: 'pop', durationSec: 0.2 },
  { id: 'sfx-pop-double', name: 'Double Pop', category: 'pop', durationSec: 0.28 },
  { id: 'sfx-click-mouse', name: 'Crisp Mouse Click', category: 'click', durationSec: 0.08 },
  { id: 'sfx-click-shutter', name: 'Camera Shutter Snap', category: 'click', durationSec: 0.16 },
  { id: 'sfx-click-type', name: 'Mechanical Key Tap', category: 'click', durationSec: 0.1 },
  { id: 'sfx-notify-ping', name: 'Clean Glass Ping', category: 'notification', durationSec: 0.55 },
  { id: 'sfx-notify-chime', name: 'Two-Tone Alert Chime', category: 'notification', durationSec: 0.62 },
  { id: 'sfx-notify-spark', name: 'Bright Success Bell', category: 'notification', durationSec: 0.7 },
  { id: 'sfx-riser-tension', name: 'Tension Noise Riser', category: 'riser', durationSec: 1.45 },
  { id: 'sfx-riser-sub', name: 'Sub Pitch Sweep', category: 'riser', durationSec: 1.25 },
  { id: 'sfx-impact-boom', name: 'Sub Bass Boom', category: 'impact', durationSec: 0.95 },
  { id: 'sfx-impact-punch', name: 'Punchy Slam Hit', category: 'impact', durationSec: 0.52 },
  { id: 'sfx-bleep-1k', name: 'Censor Bleep (1kHz)', category: 'bleep', durationSec: 0.42 },
  { id: 'sfx-bleep-short', name: 'Short Bleep Blip', category: 'bleep', durationSec: 0.22 },
];

function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number, seed = 42): AudioBuffer {
  const frames = Math.max(1, Math.ceil(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(2, frames, ctx.sampleRate);
  let state = seed >>> 0;
  const nextRand = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return (state / 0xffffffff) * 2 - 1;
  };
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < frames; i++) {
      data[i] = nextRand();
    }
  }
  return buf;
}

async function synthesizeSfx(item: SfxItem): Promise<AudioBuffer> {
  const sampleRate = 48000;
  const frames = Math.max(1, Math.ceil(item.durationSec * sampleRate));
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const dur = item.durationSec;

  if (item.category === 'whoosh') {
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, dur, item.id.length * 197);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(item.id === 'sfx-whoosh-whip' ? 3.2 : 1.6, 0);
    const startHz = item.id === 'sfx-whoosh-deep' ? 180 : 320;
    const peakHz = item.id === 'sfx-whoosh-deep' ? 1400 : 3400;
    filter.frequency.setValueAtTime(startHz, 0);
    filter.frequency.exponentialRampToValueAtTime(peakHz, dur * 0.48);
    filter.frequency.exponentialRampToValueAtTime(220, dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, 0);
    gain.gain.linearRampToValueAtTime(0.85, dur * 0.42);
    gain.gain.exponentialRampToValueAtTime(0.001, dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(0);
    return ctx.startRendering();
  }

  if (item.category === 'pop') {
    const pops = item.id === 'sfx-pop-double' ? [0, 0.11] : [0];
    for (const offset of pops) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const baseHz = item.id === 'sfx-pop-plop' ? 220 : 280;
      const topHz = item.id === 'sfx-pop-plop' ? 540 : 880;
      osc.frequency.setValueAtTime(baseHz, offset);
      osc.frequency.exponentialRampToValueAtTime(topHz, offset + 0.055);
      osc.frequency.exponentialRampToValueAtTime(baseHz * 0.8, offset + 0.13);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, offset);
      g.gain.linearRampToValueAtTime(0.9, offset + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, offset + 0.13);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(offset);
      osc.stop(offset + 0.14);
    }
    return ctx.startRendering();
  }

  if (item.category === 'click') {
    const hits = item.id === 'sfx-click-shutter' ? [0, 0.055] : [0];
    for (const offset of hits) {
      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuffer(ctx, 0.06, 911 + Math.round(offset * 1000));
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(item.id === 'sfx-click-type' ? 1400 : 2200, offset);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.9, offset);
      g.gain.exponentialRampToValueAtTime(0.001, offset + 0.045);
      noise.connect(hp);
      hp.connect(g);
      g.connect(ctx.destination);
      noise.start(offset);
    }
    return ctx.startRendering();
  }

  if (item.category === 'notification') {
    const notes =
      item.id === 'sfx-notify-chime'
        ? [
            { f: 880, t: 0, d: 0.28 },
            { f: 1174.66, t: 0.14, d: 0.42 },
          ]
        : item.id === 'sfx-notify-spark'
          ? [
              { f: 1046.5, t: 0, d: 0.25 },
              { f: 1318.5, t: 0.1, d: 0.3 },
              { f: 1568, t: 0.2, d: 0.45 },
            ]
          : [{ f: 1244.5, t: 0, d: 0.5 }];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.f, n.t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, n.t);
      g.gain.linearRampToValueAtTime(0.42, n.t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, n.t + n.d);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(n.t);
      osc.stop(n.t + n.d + 0.01);
    }
    return ctx.startRendering();
  }

  if (item.category === 'riser') {
    if (item.id === 'sfx-riser-sub') {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(55, 0);
      osc.frequency.exponentialRampToValueAtTime(480, dur);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(200, 0);
      lp.frequency.exponentialRampToValueAtTime(3200, dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, 0);
      g.gain.exponentialRampToValueAtTime(0.75, dur * 0.92);
      g.gain.linearRampToValueAtTime(0.001, dur);
      osc.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      osc.start(0);
      osc.stop(dur);
    } else {
      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuffer(ctx, dur, 777);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(2.4, 0);
      bp.frequency.setValueAtTime(240, 0);
      bp.frequency.exponentialRampToValueAtTime(5200, dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, 0);
      g.gain.exponentialRampToValueAtTime(0.82, dur * 0.94);
      g.gain.linearRampToValueAtTime(0.001, dur);
      noise.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      noise.start(0);
    }
    return ctx.startRendering();
  }

  if (item.category === 'impact') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(item.id === 'sfx-impact-punch' ? 165 : 120, 0);
    osc.frequency.exponentialRampToValueAtTime(32, dur * 0.82);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.95, 0);
    g.gain.exponentialRampToValueAtTime(0.001, dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(0);
    osc.stop(dur);

    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.25, 314);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, 0);
    lp.frequency.exponentialRampToValueAtTime(120, 0.22);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.65, 0);
    ng.gain.exponentialRampToValueAtTime(0.001, 0.22);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(0);
    return ctx.startRendering();
  }

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1000, 0);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, 0);
  g.gain.linearRampToValueAtTime(0.65, 0.008);
  g.gain.setValueAtTime(0.65, Math.max(0.02, dur - 0.015));
  g.gain.linearRampToValueAtTime(0.001, dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(0);
  osc.stop(dur);
  return ctx.startRendering();
}

export class BuiltInCreatorSfxProvider implements SfxLibraryProvider {
  private cache = new Map<string, AudioBuffer>();

  listItems(): SfxItem[] {
    return SFX_CATALOG;
  }

  async renderAudioBuffer(id: string): Promise<AudioBuffer> {
    const cached = this.cache.get(id);
    if (cached) return cached;
    const item = SFX_CATALOG.find((s) => s.id === id);
    if (!item) {
      throw new Error(`Unknown SFX item: ${id}`);
    }
    const buf = await synthesizeSfx(item);
    this.cache.set(id, buf);
    return buf;
  }
}

export const defaultSfxProvider = new BuiltInCreatorSfxProvider();
