/**
 * Seamless stereo procedural noise buffer synthesis (100% Web Audio API).
 * Generates long, equal-power crossfaded pink, brown, and white noise buffers
 * cached per AudioContext so channels share memory while remaining decorrelated.
 */

export interface NoiseBufferSet {
  /** 10-second seamless stereo Paul Kellet pink noise (-3 dB/oct). */
  readonly pink: AudioBuffer;
  /** 10-second seamless stereo leaky-integrated brown noise (-6 dB/oct). */
  readonly brown: AudioBuffer;
  /** 10-second seamless stereo white noise for studio white noise & filtered transient micro-events. */
  readonly white: AudioBuffer;
}

const bufferCache = new WeakMap<BaseAudioContext, NoiseBufferSet>();

const LONG_DURATION_SEC = 10;
const CROSSFADE_SEC = 0.5;
const WARMUP_SAMPLES = 4096;

/**
 * Deterministic-seed-optional fast PRNG (Mulberry32) so noise generation is
 * fast, uniform in [-1, 1], and independent across channels.
 */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

/**
 * Applies equal-power loop crossfading, DC removal, and gentle RMS/peak normalization
 * to a raw sample stream of length `outputLength + fadeLength`.
 */
function finalizeSeamlessChannel(
  raw: Float32Array,
  output: Float32Array,
  fadeLength: number,
  targetRms: number,
  peakCeiling: number,
): void {
  const n = output.length;
  const f = Math.min(fadeLength, Math.floor(n / 4));

  // Equal-power crossfade: tail [n .. n+f) blends out while head [0 .. f) blends in.
  for (let i = 0; i < f; i++) {
    const t = i / f;
    const fadeIn = Math.sin(t * Math.PI * 0.5);
    const fadeOut = Math.cos(t * Math.PI * 0.5);
    output[i] = raw[n + i] * fadeOut + raw[i] * fadeIn;
  }

  for (let i = f; i < n; i++) {
    output[i] = raw[i];
  }

  // Remove any residual DC offset.
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += output[i];
  }
  const mean = sum / n;

  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const sample = output[i] - mean;
    output[i] = sample;
    sumSq += sample * sample;
  }

  const rms = Math.sqrt(sumSq / n) || 1;
  let scale = targetRms / rms;

  let peak = 0;
  for (let i = 0; i < n; i++) {
    const abs = Math.abs(output[i] * scale);
    if (abs > peak) peak = abs;
  }

  if (peak > peakCeiling) {
    scale *= peakCeiling / peak;
  }

  for (let i = 0; i < n; i++) {
    output[i] *= scale;
  }
}

/**
 * Generates seamless stereo pink noise using Paul Kellet's refined 7-stage IIR filter.
 */
function createPinkNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * LONG_DURATION_SEC);
  const fadeLength = Math.floor(sampleRate * CROSSFADE_SEC);
  const totalRaw = length + fadeLength;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const raw = new Float32Array(totalRaw);

  for (let ch = 0; ch < 2; ch++) {
    const rng = createRng(0x51a7c01d + ch * 0x9e3779b9);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    const nextPink = (): number => {
      const white = rng();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      return out * 0.11;
    };

    for (let i = 0; i < WARMUP_SAMPLES; i++) {
      nextPink();
    }

    for (let i = 0; i < totalRaw; i++) {
      raw[i] = nextPink();
    }

    finalizeSeamlessChannel(raw, buffer.getChannelData(ch), fadeLength, 0.22, 0.88);
  }

  return buffer;
}

/**
 * Generates seamless stereo warm brown noise via sample-rate-invariant leaky integration
 * plus a gentle subsonic DC blocker (~20 Hz).
 */
function createBrownNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * LONG_DURATION_SEC);
  const fadeLength = Math.floor(sampleRate * CROSSFADE_SEC);
  const totalRaw = length + fadeLength;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const raw = new Float32Array(totalRaw);
  // Leaky integrator pole at ~28 Hz for rich deep low end without subsonic drift.
  const leak = Math.exp((-2 * Math.PI * 28) / sampleRate);
  const inputGain = 1 - leak;
  // Gentle 18 Hz one-pole highpass DC blocker.
  const dcR = Math.exp((-2 * Math.PI * 18) / sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const rng = createRng(0xb409a321 + ch * 0x85ebca6b);
    let integrator = 0;
    let prevIn = 0;
    let prevOut = 0;

    const nextBrown = (): number => {
      const white = rng();
      integrator = leak * integrator + inputGain * white * 14;
      const hp = integrator - prevIn + dcR * prevOut;
      prevIn = integrator;
      prevOut = hp;
      return hp;
    };

    for (let i = 0; i < WARMUP_SAMPLES; i++) {
      nextBrown();
    }

    for (let i = 0; i < totalRaw; i++) {
      raw[i] = nextBrown();
    }

    finalizeSeamlessChannel(raw, buffer.getChannelData(ch), fadeLength, 0.24, 0.88);
  }

  return buffer;
}

/**
 * Generates seamless 10-second stereo white noise for studio white noise playback
 * and short filtered transient micro-events (raindrops, crackles, switches, vinyl pops).
 */
function createWhiteNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * LONG_DURATION_SEC);
  const fadeLength = Math.floor(sampleRate * CROSSFADE_SEC);
  const totalRaw = length + fadeLength;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const raw = new Float32Array(totalRaw);

  for (let ch = 0; ch < 2; ch++) {
    const rng = createRng(0x7f4a7c15 + ch * 0xc2b2ae35);
    for (let i = 0; i < totalRaw; i++) {
      raw[i] = rng();
    }
    finalizeSeamlessChannel(raw, buffer.getChannelData(ch), fadeLength, 0.28, 0.9);
  }

  return buffer;
}

/**
 * Returns (and caches per AudioContext) the full set of seamless stereo noise buffers.
 */
export function getNoiseBuffers(ctx: BaseAudioContext): NoiseBufferSet {
  const existing = bufferCache.get(ctx);
  if (existing) return existing;

  const created: NoiseBufferSet = {
    pink: createPinkNoiseBuffer(ctx),
    brown: createBrownNoiseBuffer(ctx),
    white: createWhiteNoiseBuffer(ctx),
  };

  bufferCache.set(ctx, created);
  return created;
}
