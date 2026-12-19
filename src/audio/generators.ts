import type { SoundId } from '../types/mixer';
import { getNoiseBuffers, type NoiseBufferSet } from './noiseBuffers';

export interface SoundChannelHandle {
  /** Final output AudioNode for this channel (connects into channel GainNode). */
  readonly output: AudioNode;
  /** Optional intensity hint (0..1) for subtle adaptive stochastic density. */
  setIntensity?: (level: number) => void;
  /** Stop all sources, clear all timers, and disconnect all internal nodes. */
  dispose: () => void;
}

/**
 * Safe timer manager that guarantees zero runaway callbacks after teardown.
 */
class SoundScheduler {
  private readonly timers = new Set<number>();
  private disposed = false;

  get isDisposed(): boolean {
    return this.disposed;
  }

  schedule(delayMs: number, fn: () => void): void {
    if (this.disposed) return;
    const safeDelay = Math.max(10, Math.round(delayMs));
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.disposed) {
        fn();
      }
    }, safeDelay);
    this.timers.add(id);
  }

  dispose(): void {
    this.disposed = true;
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers.clear();
  }
}

/**
 * Tracks all persistent sources and nodes inside a channel generator for leak-free disposal.
 */
class GraphResources {
  private sources: AudioScheduledSourceNode[] = [];
  private nodes: AudioNode[] = [];
  readonly scheduler = new SoundScheduler();

  trackSource<T extends AudioScheduledSourceNode>(src: T): T {
    this.sources.push(src);
    this.nodes.push(src);
    return src;
  }

  trackNode<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }

  dispose(): void {
    this.scheduler.dispose();
    for (const src of this.sources) {
      try {
        src.stop();
      } catch {
        // Source may already be stopped
      }
    }
    for (const node of this.nodes) {
      try {
        node.disconnect();
      } catch {
        // Node may already be disconnected
      }
    }
    this.sources = [];
    this.nodes = [];
  }
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createPanner(ctx: AudioContext, pan: number, res: GraphResources): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = res.trackNode(ctx.createStereoPanner());
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    return panner;
  }
  return res.trackNode(ctx.createGain());
}

function createTransientPanner(ctx: AudioContext, pan: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    return panner;
  }
  return ctx.createGain();
}

function startLoopingBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  playbackRate: number,
  res: GraphResources,
): AudioBufferSourceNode {
  const src = res.trackSource(ctx.createBufferSource());
  src.buffer = buffer;
  src.loop = true;
  src.playbackRate.value = playbackRate;
  const startOffset = Math.random() * Math.max(0.01, buffer.duration - 0.05);
  src.start(ctx.currentTime, startOffset);
  return src;
}

function createLfo(
  ctx: AudioContext,
  frequency: number,
  depth: number,
  targetParam: AudioParam,
  res: GraphResources,
  waveform: OscillatorType = 'sine',
): OscillatorNode {
  const osc = res.trackSource(ctx.createOscillator());
  osc.type = waveform;
  osc.frequency.value = frequency;

  const amp = res.trackNode(ctx.createGain());
  amp.gain.value = depth;

  osc.connect(amp);
  amp.connect(targetParam);
  osc.start(ctx.currentTime);
  return osc;
}

function disconnectLater(nodes: AudioNode[]): void {
  for (const node of nodes) {
    try {
      node.disconnect();
    } catch {
      // Already disconnected
    }
  }
}

/**
 * 1. RAIN — Soft stereo pink-filtered rain curtain + eaves patter + gentle stochastic raindrops.
 */
function createRainGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Steady warm stereo rain curtain
  const mainSrc = startLoopingBuffer(ctx, buffers.pink, 0.985, res);
  const hp = res.trackNode(ctx.createBiquadFilter());
  hp.type = 'highpass';
  hp.frequency.value = 260;
  hp.Q.value = 0.5;

  const lp = res.trackNode(ctx.createBiquadFilter());
  lp.type = 'lowpass';
  lp.frequency.value = 2500;
  lp.Q.value = 0.5;

  const shelf = res.trackNode(ctx.createBiquadFilter());
  shelf.type = 'highshelf';
  shelf.frequency.value = 3400;
  shelf.gain.value = -5;

  const mainGain = res.trackNode(ctx.createGain());
  mainGain.gain.value = 0.54;

  // Gentle rain shower swells
  createLfo(ctx, 0.078, 320, lp.frequency, res);
  createLfo(ctx, 0.043, 0.06, mainGain.gain, res);

  mainSrc.connect(hp);
  hp.connect(lp);
  lp.connect(shelf);
  shelf.connect(mainGain);
  mainGain.connect(output);

  // Mid-band eaves/window patter bed
  const patterSrc = startLoopingBuffer(ctx, buffers.pink, 1.045, res);
  const patterBp = res.trackNode(ctx.createBiquadFilter());
  patterBp.type = 'bandpass';
  patterBp.frequency.value = 980;
  patterBp.Q.value = 0.75;

  const patterGain = res.trackNode(ctx.createGain());
  patterGain.gain.value = 0.16;
  createLfo(ctx, 0.055, 0.045, patterGain.gain, res);

  patterSrc.connect(patterBp);
  patterBp.connect(patterGain);
  patterGain.connect(output);

  // Stochastic gentle raindrop micro-impulses
  const dropBus = res.trackNode(ctx.createGain());
  dropBus.gain.value = 0.85;
  dropBus.connect(output);

  let intensity = 0.6;

  const emitRaindrop = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.008;
      const panner = createTransientPanner(ctx, randRange(-0.82, 0.82));
      panner.connect(dropBus);

      if (Math.random() < 0.42) {
        // Subtle water-droplet upward pitch chirp
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        const startFreq = randRange(680, 1320);
        const dur = randRange(0.02, 0.04);
        const peak = randRange(0.014, 0.036);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(startFreq, now);
        osc.frequency.exponentialRampToValueAtTime(startFreq * randRange(1.55, 1.95), now + dur);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(peak, now + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(env);
        env.connect(panner);
        osc.onended = () => disconnectLater([osc, env, panner]);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      } else {
        // Soft diffused droplet splash on leaf/glass
        const src = ctx.createBufferSource();
        src.buffer = buffers.white;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = randRange(1500, 3600);
        bp.Q.value = randRange(2.2, 4.8);

        const env = ctx.createGain();
        const dur = randRange(0.024, 0.055);
        const peak = randRange(0.028, 0.072);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(peak, now + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        src.connect(bp);
        bp.connect(env);
        env.connect(panner);
        src.onended = () => disconnectLater([src, bp, env, panner]);
        const offset = randRange(0, Math.max(0.05, buffers.white.duration - 0.15));
        src.start(now, offset, dur + 0.015);
      }
    }

    const densityScale = 1.35 - intensity * 0.55;
    res.scheduler.schedule(randRange(75, 240) * densityScale, emitRaindrop);
  };

  res.scheduler.schedule(randRange(120, 320), emitRaindrop);

  return {
    output,
    setIntensity: (level) => {
      intensity = Math.max(0, Math.min(1, level));
    },
    dispose: () => res.dispose(),
  };
}

/**
 * 2. THUNDER — Deep rolling brown-noise sub-bed + periodic distant low-frequency thunder swells.
 */
function createThunderGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Constant atmospheric low-frequency distant rumble bed
  const subSrc = startLoopingBuffer(ctx, buffers.brown, 0.94, res);
  const subHp = res.trackNode(ctx.createBiquadFilter());
  subHp.type = 'highpass';
  subHp.frequency.value = 28;

  const subLp = res.trackNode(ctx.createBiquadFilter());
  subLp.type = 'lowpass';
  subLp.frequency.value = 135;
  subLp.Q.value = 0.6;

  const subGain = res.trackNode(ctx.createGain());
  subGain.gain.value = 0.34;
  createLfo(ctx, 0.058, 0.075, subGain.gain, res);

  subSrc.connect(subHp);
  subHp.connect(subLp);
  subLp.connect(subGain);
  subGain.connect(output);

  const swellBus = res.trackNode(ctx.createGain());
  swellBus.gain.value = 1;
  swellBus.connect(output);

  const emitThunderSwell = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.02;
      const pan = randRange(-0.55, 0.55);
      const panner = createTransientPanner(ctx, pan);
      panner.connect(swellBus);

      const dur = randRange(4.0, 7.2);
      const attack = randRange(0.28, 0.75);
      const peak = randRange(0.55, 0.88);
      const midPeakTime = now + attack + dur * randRange(0.22, 0.38);

      // Deep rolling thunder body (60-165 Hz)
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = buffers.brown;
      rumbleSrc.loop = true;
      rumbleSrc.playbackRate.value = randRange(0.85, 1.05);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = randRange(0.7, 1.3);
      lp.frequency.setValueAtTime(randRange(135, 190), now);
      lp.frequency.exponentialRampToValueAtTime(randRange(75, 115), midPeakTime);
      lp.frequency.exponentialRampToValueAtTime(randRange(55, 78), now + dur);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 30;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + attack);
      env.gain.linearRampToValueAtTime(peak * 0.45, midPeakTime - 0.35);
      env.gain.linearRampToValueAtTime(peak * randRange(0.55, 0.75), midPeakTime);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      rumbleSrc.connect(hp);
      hp.connect(lp);
      lp.connect(env);
      env.connect(panner);
      rumbleSrc.onended = () => disconnectLater([rumbleSrc, hp, lp, env, panner]);

      const offset = randRange(0, Math.max(0.1, buffers.brown.duration - 0.5));
      rumbleSrc.start(now, offset, dur + 0.08);

      // Occasional soft mid-low distant crackle echo right at onset
      if (Math.random() < 0.48) {
        const crackSrc = ctx.createBufferSource();
        crackSrc.buffer = buffers.pink;
        const crackBp = ctx.createBiquadFilter();
        crackBp.type = 'bandpass';
        crackBp.frequency.setValueAtTime(randRange(260, 440), now);
        crackBp.frequency.exponentialRampToValueAtTime(120, now + 1.2);
        crackBp.Q.value = 0.9;

        const crackEnv = ctx.createGain();
        const crackDur = randRange(0.85, 1.45);
        crackEnv.gain.setValueAtTime(0.0001, now);
        crackEnv.gain.linearRampToValueAtTime(randRange(0.1, 0.19), now + 0.12);
        crackEnv.gain.exponentialRampToValueAtTime(0.0001, now + crackDur);

        crackSrc.connect(crackBp);
        crackBp.connect(crackEnv);
        crackEnv.connect(panner);
        crackSrc.onended = () => disconnectLater([crackSrc, crackBp, crackEnv]);
        crackSrc.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 1.6)), crackDur + 0.05);
      }
    }

    res.scheduler.schedule(randRange(5800, 13200), emitThunderSwell);
  };

  // Gentle opening distant roll so user hears immediate character on toggle
  res.scheduler.schedule(randRange(650, 1650), emitThunderSwell);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 3. OCEAN — Asymmetric slow surf LFO (~0.09–0.12 Hz) sweeping filter & amplitude for tidal wash & foam.
 */
function createOceanGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Deep tidal body (brown noise)
  const surfSrc = startLoopingBuffer(ctx, buffers.brown, 0.97, res);
  const surfHp = res.trackNode(ctx.createBiquadFilter());
  surfHp.type = 'highpass';
  surfHp.frequency.value = 34;

  const surfLp = res.trackNode(ctx.createBiquadFilter());
  surfLp.type = 'lowpass';
  surfLp.frequency.value = 390;
  surfLp.Q.value = 0.65;

  const surfGain = res.trackNode(ctx.createGain());
  surfGain.gain.value = 0.36;

  // Asymmetric wave contour created by fundamental (~0.102 Hz) + 2nd harmonic (~0.204 Hz) + slow swell drift
  createLfo(ctx, 0.102, 220, surfLp.frequency, res);
  createLfo(ctx, 0.204, 68, surfLp.frequency, res);
  createLfo(ctx, 0.039, 55, surfLp.frequency, res);

  createLfo(ctx, 0.102, 0.18, surfGain.gain, res);
  createLfo(ctx, 0.204, 0.055, surfGain.gain, res);

  surfSrc.connect(surfHp);
  surfHp.connect(surfLp);
  surfLp.connect(surfGain);

  // Gentle stereo shoreline drift
  const surfPanner = createPanner(ctx, 0, res);
  if (typeof StereoPannerNode !== 'undefined' && surfPanner instanceof StereoPannerNode) {
    createLfo(ctx, 0.036, 0.22, surfPanner.pan, res);
  }
  surfGain.connect(surfPanner);
  surfPanner.connect(output);

  // Sea foam & receding shore wash (pink noise)
  const foamSrc = startLoopingBuffer(ctx, buffers.pink, 1.03, res);
  const foamHp = res.trackNode(ctx.createBiquadFilter());
  foamHp.type = 'highpass';
  foamHp.frequency.value = 340;

  const foamLp = res.trackNode(ctx.createBiquadFilter());
  foamLp.type = 'lowpass';
  foamLp.frequency.value = 1250;
  foamLp.Q.value = 0.55;

  const foamGain = res.trackNode(ctx.createGain());
  foamGain.gain.value = 0.16;

  // Slightly detuned wave rate so foam crests and trails behind the deep swell
  createLfo(ctx, 0.106, 760, foamLp.frequency, res);
  createLfo(ctx, 0.212, 180, foamLp.frequency, res);
  createLfo(ctx, 0.106, 0.11, foamGain.gain, res);
  createLfo(ctx, 0.044, 0.03, foamGain.gain, res);

  foamSrc.connect(foamHp);
  foamHp.connect(foamLp);
  foamLp.connect(foamGain);
  foamGain.connect(output);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 4. STREAM — Babbling brook using dual modulated bandpass filters + gentle bubbly trickles.
 */
function createStreamGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Warm continuous water body
  const bodySrc = startLoopingBuffer(ctx, buffers.pink, 0.99, res);
  const bodyHp = res.trackNode(ctx.createBiquadFilter());
  bodyHp.type = 'highpass';
  bodyHp.frequency.value = 140;
  const bodyLp = res.trackNode(ctx.createBiquadFilter());
  bodyLp.type = 'lowpass';
  bodyLp.frequency.value = 540;
  const bodyGain = res.trackNode(ctx.createGain());
  bodyGain.gain.value = 0.2;

  bodySrc.connect(bodyHp);
  bodyHp.connect(bodyLp);
  bodyLp.connect(bodyGain);
  bodyGain.connect(output);

  // Dual stereo modulated babbling bands
  const leftSrc = startLoopingBuffer(ctx, buffers.pink, 1.02, res);
  const leftBp = res.trackNode(ctx.createBiquadFilter());
  leftBp.type = 'bandpass';
  leftBp.frequency.value = 780;
  leftBp.Q.value = 1.65;
  createLfo(ctx, 0.37, 210, leftBp.frequency, res);
  createLfo(ctx, 0.13, 110, leftBp.frequency, res);

  const leftGain = res.trackNode(ctx.createGain());
  leftGain.gain.value = 0.34;
  createLfo(ctx, 0.29, 0.07, leftGain.gain, res);
  const leftPan = createPanner(ctx, -0.45, res);

  leftSrc.connect(leftBp);
  leftBp.connect(leftGain);
  leftGain.connect(leftPan);
  leftPan.connect(output);

  const rightSrc = startLoopingBuffer(ctx, buffers.pink, 0.96, res);
  const rightBp = res.trackNode(ctx.createBiquadFilter());
  rightBp.type = 'bandpass';
  rightBp.frequency.value = 1480;
  rightBp.Q.value = 1.9;
  createLfo(ctx, 0.51, 340, rightBp.frequency, res);
  createLfo(ctx, 0.17, 160, rightBp.frequency, res);

  const rightGain = res.trackNode(ctx.createGain());
  rightGain.gain.value = 0.24;
  createLfo(ctx, 0.41, 0.06, rightGain.gain, res);
  const rightPan = createPanner(ctx, 0.45, res);

  rightSrc.connect(rightBp);
  rightBp.connect(rightGain);
  rightGain.connect(rightPan);
  rightPan.connect(output);

  // Bubbly water trickle micro-events
  const bubbleBus = res.trackNode(ctx.createGain());
  bubbleBus.gain.value = 0.9;
  bubbleBus.connect(output);

  const emitBubble = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.008;
      const panner = createTransientPanner(ctx, randRange(-0.72, 0.72));
      panner.connect(bubbleBus);

      if (Math.random() < 0.62) {
        // Organic rising bubble chirp
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        const f0 = randRange(440, 980);
        const dur = randRange(0.025, 0.052);
        const peak = randRange(0.016, 0.038);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(f0, now);
        osc.frequency.exponentialRampToValueAtTime(f0 * randRange(1.38, 1.8), now + dur);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(peak, now + 0.006);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(env);
        env.connect(panner);
        osc.onended = () => disconnectLater([osc, env, panner]);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      } else {
        // Gentle pebble ripple splash
        const src = ctx.createBufferSource();
        src.buffer = buffers.pink;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = randRange(1250, 2600);
        bp.Q.value = randRange(2.8, 4.5);

        const env = ctx.createGain();
        const dur = randRange(0.04, 0.085);
        const peak = randRange(0.035, 0.075);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(peak, now + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        src.connect(bp);
        bp.connect(env);
        env.connect(panner);
        src.onended = () => disconnectLater([src, bp, env, panner]);
        src.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 0.2)), dur + 0.02);
      }
    }

    res.scheduler.schedule(randRange(85, 250), emitBubble);
  };

  res.scheduler.schedule(randRange(100, 220), emitBubble);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 5. FIREPLACE — Warm low hearth rumble + flame flutter + crisp stochastic wood-crackle snaps.
 */
function createFireplaceGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Warm deep hearth rumble
  const hearthSrc = startLoopingBuffer(ctx, buffers.brown, 0.95, res);
  const hearthHp = res.trackNode(ctx.createBiquadFilter());
  hearthHp.type = 'highpass';
  hearthHp.frequency.value = 36;

  const hearthLp = res.trackNode(ctx.createBiquadFilter());
  hearthLp.type = 'lowpass';
  hearthLp.frequency.value = 195;
  hearthLp.Q.value = 0.65;

  const hearthGain = res.trackNode(ctx.createGain());
  hearthGain.gain.value = 0.5;
  createLfo(ctx, 0.34, 0.075, hearthGain.gain, res);
  createLfo(ctx, 0.11, 0.04, hearthGain.gain, res);

  hearthSrc.connect(hearthHp);
  hearthHp.connect(hearthLp);
  hearthLp.connect(hearthGain);
  hearthGain.connect(output);

  // Soft dancing flame flutter
  const flameSrc = startLoopingBuffer(ctx, buffers.pink, 1.04, res);
  const flameBp = res.trackNode(ctx.createBiquadFilter());
  flameBp.type = 'bandpass';
  flameBp.frequency.value = 410;
  flameBp.Q.value = 0.85;
  createLfo(ctx, 0.72, 95, flameBp.frequency, res);

  const flameGain = res.trackNode(ctx.createGain());
  flameGain.gain.value = 0.15;
  createLfo(ctx, 1.85, 0.04, flameGain.gain, res);
  createLfo(ctx, 3.15, 0.025, flameGain.gain, res);

  flameSrc.connect(flameBp);
  flameBp.connect(flameGain);
  flameGain.connect(output);

  // Crisp stochastic wood-crackle & sap snaps
  const crackleBus = res.trackNode(ctx.createGain());
  crackleBus.gain.value = 1;
  crackleBus.connect(output);

  const triggerSingleSnap = (delaySec: number): void => {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime + 0.006 + delaySec;
    const panner = createTransientPanner(ctx, randRange(-0.65, 0.65));
    panner.connect(crackleBus);

    // High-Q crisp ember snap
    const src = ctx.createBufferSource();
    src.buffer = buffers.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = randRange(1900, 5600);
    bp.Q.value = randRange(3.2, 8.5);

    const env = ctx.createGain();
    const dur = randRange(0.008, 0.028);
    const peak = randRange(0.11, 0.31);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.0015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(panner);
    src.onended = () => disconnectLater([src, bp, env, panner]);
    src.start(now, randRange(0, Math.max(0.05, buffers.white.duration - 0.1)), dur + 0.01);

    // Occasional woody mid-low pop body
    if (Math.random() < 0.34) {
      const popSrc = ctx.createBufferSource();
      popSrc.buffer = buffers.pink;
      const popBp = ctx.createBiquadFilter();
      popBp.type = 'bandpass';
      popBp.frequency.value = randRange(650, 1450);
      popBp.Q.value = 2.6;

      const popEnv = ctx.createGain();
      const popDur = randRange(0.018, 0.042);
      popEnv.gain.setValueAtTime(0.0001, now);
      popEnv.gain.linearRampToValueAtTime(randRange(0.08, 0.18), now + 0.002);
      popEnv.gain.exponentialRampToValueAtTime(0.0001, now + popDur);

      popSrc.connect(popBp);
      popBp.connect(popEnv);
      popEnv.connect(panner);
      popSrc.onended = () => disconnectLater([popSrc, popBp, popEnv]);
      popSrc.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 0.15)), popDur + 0.01);
    }
  };

  const emitCrackleCluster = (): void => {
    if (res.scheduler.isDisposed) return;

    triggerSingleSnap(0);
    // Natural 2-3 snap sap clusters
    if (Math.random() < 0.42) {
      triggerSingleSnap(randRange(0.025, 0.075));
      if (Math.random() < 0.35) {
        triggerSingleSnap(randRange(0.085, 0.16));
      }
    }

    res.scheduler.schedule(randRange(110, 560), emitCrackleCluster);
  };

  res.scheduler.schedule(randRange(140, 320), emitCrackleCluster);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 6. WIND — Stereo pine-forest breeze via dual slowly drifting resonant bandpass filters (200–650 Hz).
 */
function createWindGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Left pine breeze band (drifts ~210–430 Hz)
  const leftSrc = startLoopingBuffer(ctx, buffers.pink, 0.965, res);
  const leftBp = res.trackNode(ctx.createBiquadFilter());
  leftBp.type = 'bandpass';
  leftBp.frequency.value = 320;
  leftBp.Q.value = 2.6;
  createLfo(ctx, 0.073, 85, leftBp.frequency, res);
  createLfo(ctx, 0.029, 35, leftBp.frequency, res);

  const leftGain = res.trackNode(ctx.createGain());
  leftGain.gain.value = 0.28;
  createLfo(ctx, 0.061, 0.12, leftGain.gain, res);

  const leftPan = createPanner(ctx, -0.52, res);
  leftSrc.connect(leftBp);
  leftBp.connect(leftGain);
  leftGain.connect(leftPan);
  leftPan.connect(output);

  // Right pine breeze band (drifts ~330–620 Hz)
  const rightSrc = startLoopingBuffer(ctx, buffers.pink, 1.038, res);
  const rightBp = res.trackNode(ctx.createBiquadFilter());
  rightBp.type = 'bandpass';
  rightBp.frequency.value = 465;
  rightBp.Q.value = 2.9;
  createLfo(ctx, 0.089, 110, rightBp.frequency, res);
  createLfo(ctx, 0.041, 45, rightBp.frequency, res);

  const rightGain = res.trackNode(ctx.createGain());
  rightGain.gain.value = 0.25;
  createLfo(ctx, 0.079, 0.11, rightGain.gain, res);

  const rightPan = createPanner(ctx, 0.52, res);
  rightSrc.connect(rightBp);
  rightBp.connect(rightGain);
  rightGain.connect(rightPan);
  rightPan.connect(output);

  // Soft pine-needle airy rustle
  const airSrc = startLoopingBuffer(ctx, buffers.pink, 1.01, res);
  const airHp = res.trackNode(ctx.createBiquadFilter());
  airHp.type = 'highpass';
  airHp.frequency.value = 540;
  const airLp = res.trackNode(ctx.createBiquadFilter());
  airLp.type = 'lowpass';
  airLp.frequency.value = 1650;
  const airGain = res.trackNode(ctx.createGain());
  airGain.gain.value = 0.095;
  createLfo(ctx, 0.052, 0.048, airGain.gain, res);

  airSrc.connect(airHp);
  airHp.connect(airLp);
  airLp.connect(airGain);
  airGain.connect(output);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 7. CAFE — Cozy warm muffled ambient chatter bed (formant-filtered 250–1100 Hz) + soft ceramic cup clinks.
 */
function createCafeGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Warm wooden room tone
  const roomSrc = startLoopingBuffer(ctx, buffers.brown, 0.98, res);
  const roomLp = res.trackNode(ctx.createBiquadFilter());
  roomLp.type = 'lowpass';
  roomLp.frequency.value = 230;
  const roomGain = res.trackNode(ctx.createGain());
  roomGain.gain.value = 0.22;

  roomSrc.connect(roomLp);
  roomLp.connect(roomGain);
  roomGain.connect(output);

  // Shared cozy muffle filter for all formant chatter layers
  const chatterLp = res.trackNode(ctx.createBiquadFilter());
  chatterLp.type = 'lowpass';
  chatterLp.frequency.value = 1450;
  chatterLp.Q.value = 0.5;
  chatterLp.connect(output);

  const formantSpecs = [
    { rate: 0.96, freq: 330, q: 2.3, fLfoHz: 0.27, fDepth: 55, gBase: 0.22, gLfoHz: 0.41, gDepth: 0.08, pan: -0.38 },
    { rate: 1.03, freq: 630, q: 2.7, fLfoHz: 0.36, fDepth: 95, gBase: 0.18, gLfoHz: 0.53, gDepth: 0.07, pan: 0.32 },
    { rate: 1.07, freq: 960, q: 2.9, fLfoHz: 0.46, fDepth: 115, gBase: 0.1, gLfoHz: 0.67, gDepth: 0.045, pan: -0.12 },
  ];

  for (const spec of formantSpecs) {
    const src = startLoopingBuffer(ctx, buffers.pink, spec.rate, res);
    const bp = res.trackNode(ctx.createBiquadFilter());
    bp.type = 'bandpass';
    bp.frequency.value = spec.freq;
    bp.Q.value = spec.q;
    createLfo(ctx, spec.fLfoHz, spec.fDepth, bp.frequency, res);

    const g = res.trackNode(ctx.createGain());
    g.gain.value = spec.gBase;
    createLfo(ctx, spec.gLfoHz, spec.gDepth, g.gain, res);

    const pan = createPanner(ctx, spec.pan, res);
    src.connect(bp);
    bp.connect(g);
    g.connect(pan);
    pan.connect(chatterLp);
  }

  // Ultra-soft occasional ceramic cup / spoon clinks
  const clinkBus = res.trackNode(ctx.createGain());
  clinkBus.gain.value = 1;
  clinkBus.connect(output);

  const triggerClink = (delaySec: number, gainScale: number): void => {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime + 0.01 + delaySec;
    const panner = createTransientPanner(ctx, randRange(-0.58, 0.58));
    panner.connect(clinkBus);

    const baseFreq = randRange(2150, 2900);
    const ratios = [1, 1.76];

    for (let i = 0; i < ratios.length; i++) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const dur = i === 0 ? randRange(0.085, 0.14) : randRange(0.045, 0.085);
      const peak = (i === 0 ? 0.026 : 0.013) * gainScale;

      osc.type = 'sine';
      osc.frequency.value = baseFreq * ratios[i];

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.0025);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(env);
      env.connect(panner);
      osc.onended = () => {
        disconnectLater([osc, env]);
        if (i === 0) disconnectLater([panner]);
      };
      osc.start(now);
      osc.stop(now + dur + 0.015);
    }
  };

  const scheduleClink = (): void => {
    if (res.scheduler.isDisposed) return;

    const scale = randRange(0.7, 1.15);
    triggerClink(0, scale);
    // Occasional gentle cup-on-saucer double tap
    if (Math.random() < 0.36) {
      triggerClink(randRange(0.1, 0.17), scale * 0.65);
    }

    res.scheduler.schedule(randRange(2800, 7400), scheduleClink);
  };

  res.scheduler.schedule(randRange(1200, 2800), scheduleClink);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 8. TRAIN — Rhythmic night-train cabin hum + soft muffled rail clack-clack cadence (ba-dum... ba-dum).
 */
function createTrainGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Warm cabin rolling noise bed with gentle carriage sway
  const cabinSrc = startLoopingBuffer(ctx, buffers.brown, 0.96, res);
  const cabinHp = res.trackNode(ctx.createBiquadFilter());
  cabinHp.type = 'highpass';
  cabinHp.frequency.value = 34;

  const cabinLp = res.trackNode(ctx.createBiquadFilter());
  cabinLp.type = 'lowpass';
  cabinLp.frequency.value = 265;
  cabinLp.Q.value = 0.65;
  createLfo(ctx, 0.23, 45, cabinLp.frequency, res);

  const cabinGain = res.trackNode(ctx.createGain());
  cabinGain.gain.value = 0.48;
  createLfo(ctx, 0.23, 0.045, cabinGain.gain, res);

  cabinSrc.connect(cabinHp);
  cabinHp.connect(cabinLp);
  cabinLp.connect(cabinGain);
  cabinGain.connect(output);

  // Subtle sleeper-car harmonic traction hum
  const hum1 = res.trackSource(ctx.createOscillator());
  hum1.type = 'sine';
  hum1.frequency.value = 64;
  const hum1Gain = res.trackNode(ctx.createGain());
  hum1Gain.gain.value = 0.036;
  hum1.connect(hum1Gain);
  hum1Gain.connect(output);
  hum1.start(ctx.currentTime);

  const hum2 = res.trackSource(ctx.createOscillator());
  hum2.type = 'sine';
  hum2.frequency.value = 128;
  const hum2Gain = res.trackNode(ctx.createGain());
  hum2Gain.gain.value = 0.016;
  hum2.connect(hum2Gain);
  hum2Gain.connect(output);
  hum2.start(ctx.currentTime);

  // Soft muffled rail joint cadence: ba-dum ... ba-dum ......
  const railBus = res.trackNode(ctx.createGain());
  railBus.gain.value = 1;
  railBus.connect(output);

  const emitRailBump = (delaySec: number, weight: number, pan: number): void => {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime + 0.01 + delaySec;
    const panner = createTransientPanner(ctx, pan);
    panner.connect(railBus);

    // Deep muffled bogie thud
    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = buffers.brown;
    const lowBp = ctx.createBiquadFilter();
    lowBp.type = 'bandpass';
    lowBp.frequency.value = randRange(95, 130);
    lowBp.Q.value = 1.4;

    const lowEnv = ctx.createGain();
    const lowDur = 0.085;
    lowEnv.gain.setValueAtTime(0.0001, now);
    lowEnv.gain.linearRampToValueAtTime(0.32 * weight, now + 0.007);
    lowEnv.gain.exponentialRampToValueAtTime(0.0001, now + lowDur);

    lowSrc.connect(lowBp);
    lowBp.connect(lowEnv);
    lowEnv.connect(panner);
    lowSrc.onended = () => disconnectLater([lowSrc, lowBp, lowEnv, panner]);
    lowSrc.start(now, randRange(0, Math.max(0.1, buffers.brown.duration - 0.2)), lowDur + 0.02);

    // Muffled rail seam tap
    const midSrc = ctx.createBufferSource();
    midSrc.buffer = buffers.pink;
    const midBp = ctx.createBiquadFilter();
    midBp.type = 'bandpass';
    midBp.frequency.value = randRange(360, 520);
    midBp.Q.value = 2.2;

    const midEnv = ctx.createGain();
    const midDur = 0.048;
    midEnv.gain.setValueAtTime(0.0001, now);
    midEnv.gain.linearRampToValueAtTime(0.11 * weight, now + 0.004);
    midEnv.gain.exponentialRampToValueAtTime(0.0001, now + midDur);

    midSrc.connect(midBp);
    midBp.connect(midEnv);
    midEnv.connect(panner);
    midSrc.onended = () => disconnectLater([midSrc, midBp, midEnv]);
    midSrc.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 0.2)), midDur + 0.02);
  };

  let bogieToggle = 0;

  const scheduleCadence = (): void => {
    if (res.scheduler.isDisposed) return;

    const isFrontBogie = bogieToggle % 2 === 0;
    bogieToggle += 1;

    const pan = isFrontBogie ? -0.14 : 0.14;
    const axleGap = randRange(0.165, 0.195);
    const accent = isFrontBogie ? 1.0 : 0.84;

    // Classic "ba-dum" double axle pass over rail seam
    emitRailBump(0, accent, pan);
    emitRailBump(axleGap, accent * 0.78, -pan * 0.6);

    // Front bogie -> short wait to rear bogie; rear bogie -> longer gliding wait to next rail joint
    const nextMs = isFrontBogie ? randRange(580, 660) : randRange(1180, 1340);
    res.scheduler.schedule(nextMs, scheduleCadence);
  };

  res.scheduler.schedule(320, scheduleCadence);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 9. KEYBOARD — Soft tactile mechanical typing bursts (woody thock + muted keyclick with natural cadence).
 */
function createKeyboardGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Barely audible warm desk presence so the channel sits naturally in any mix
  const roomSrc = startLoopingBuffer(ctx, buffers.pink, 1.0, res);
  const roomLp = res.trackNode(ctx.createBiquadFilter());
  roomLp.type = 'lowpass';
  roomLp.frequency.value = 480;
  const roomGain = res.trackNode(ctx.createGain());
  roomGain.gain.value = 0.012;
  roomSrc.connect(roomLp);
  roomLp.connect(roomGain);
  roomGain.connect(output);

  const keyBus = res.trackNode(ctx.createGain());
  keyBus.gain.value = 1;
  keyBus.connect(output);

  const emitKeystroke = (isSpacebar: boolean): void => {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime + 0.006;
    const pan = isSpacebar ? randRange(-0.08, 0.08) : randRange(-0.36, 0.36);
    const panner = createTransientPanner(ctx, pan);
    panner.connect(keyBus);

    // 1) Woody keycap/plate "thock" (damped short pitch-drop oscillator + warm low-mid noise)
    const bodyOsc = ctx.createOscillator();
    const bodyEnv = ctx.createGain();
    const startPitch = isSpacebar ? randRange(138, 165) : randRange(195, 275);
    const endPitch = isSpacebar ? randRange(62, 76) : randRange(88, 122);
    const bodyDur = isSpacebar ? 0.032 : 0.024;

    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(startPitch, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(endPitch, now + bodyDur);

    bodyEnv.gain.setValueAtTime(0.0001, now);
    bodyEnv.gain.linearRampToValueAtTime(isSpacebar ? 0.24 : randRange(0.14, 0.21), now + 0.002);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, now + bodyDur);

    bodyOsc.connect(bodyEnv);
    bodyEnv.connect(panner);
    bodyOsc.onended = () => disconnectLater([bodyOsc, bodyEnv, panner]);
    bodyOsc.start(now);
    bodyOsc.stop(now + bodyDur + 0.01);

    // 2) Warm resonant wooden housing impact
    const thockSrc = ctx.createBufferSource();
    thockSrc.buffer = buffers.pink;
    const thockBp = ctx.createBiquadFilter();
    thockBp.type = 'bandpass';
    thockBp.frequency.value = isSpacebar ? randRange(240, 340) : randRange(360, 590);
    thockBp.Q.value = 1.8;

    const thockEnv = ctx.createGain();
    const thockDur = isSpacebar ? 0.034 : 0.025;
    thockEnv.gain.setValueAtTime(0.0001, now);
    thockEnv.gain.linearRampToValueAtTime(isSpacebar ? 0.34 : randRange(0.22, 0.32), now + 0.0025);
    thockEnv.gain.exponentialRampToValueAtTime(0.0001, now + thockDur);

    thockSrc.connect(thockBp);
    thockBp.connect(thockEnv);
    thockEnv.connect(panner);
    thockSrc.onended = () => disconnectLater([thockSrc, thockBp, thockEnv]);
    thockSrc.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 0.15)), thockDur + 0.01);

    // 3) Soft tactile switch transient (lubed, never sharp or piercing)
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = buffers.white;
    const clickBp = ctx.createBiquadFilter();
    clickBp.type = 'bandpass';
    clickBp.frequency.value = isSpacebar ? randRange(1300, 1900) : randRange(1950, 3250);
    clickBp.Q.value = 2.3;

    const clickEnv = ctx.createGain();
    const clickDur = randRange(0.008, 0.014);
    clickEnv.gain.setValueAtTime(0.0001, now);
    clickEnv.gain.linearRampToValueAtTime(isSpacebar ? 0.07 : randRange(0.08, 0.14), now + 0.0012);
    clickEnv.gain.exponentialRampToValueAtTime(0.0001, now + clickDur);

    clickSrc.connect(clickBp);
    clickBp.connect(clickEnv);
    clickEnv.connect(panner);
    clickSrc.onended = () => disconnectLater([clickSrc, clickBp, clickEnv]);
    clickSrc.start(now, randRange(0, Math.max(0.05, buffers.white.duration - 0.1)), clickDur + 0.008);
  };

  let remainingInBurst = Math.floor(randRange(6, 15));
  let charsSinceSpace = 0;

  const scheduleNextKey = (): void => {
    if (res.scheduler.isDisposed) return;

    const isSpacebar = charsSinceSpace >= Math.floor(randRange(4, 8));
    emitKeystroke(isSpacebar);

    if (isSpacebar) {
      charsSinceSpace = 0;
    } else {
      charsSinceSpace += 1;
    }

    remainingInBurst -= 1;
    if (remainingInBurst <= 0) {
      // Natural thinking pause between typing bursts
      remainingInBurst = Math.floor(randRange(5, 18));
      charsSinceSpace = 0;
      res.scheduler.schedule(randRange(620, 2250), scheduleNextKey);
    } else {
      const baseGap = isSpacebar ? randRange(145, 240) : randRange(78, 162);
      res.scheduler.schedule(baseGap, scheduleNextKey);
    }
  };

  res.scheduler.schedule(randRange(180, 360), scheduleNextKey);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 10. BROWN NOISE — Rich, ultra-smooth deep brown noise (warm lowpass ~540 Hz) for deep focus.
 */
function createBrownNoiseGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  const src = startLoopingBuffer(ctx, buffers.brown, 1.0, res);

  const hp = res.trackNode(ctx.createBiquadFilter());
  hp.type = 'highpass';
  hp.frequency.value = 32;
  hp.Q.value = 0.5;

  const warmthPeak = res.trackNode(ctx.createBiquadFilter());
  warmthPeak.type = 'peaking';
  warmthPeak.frequency.value = 115;
  warmthPeak.Q.value = 0.7;
  warmthPeak.gain.value = 1.6;

  const lp = res.trackNode(ctx.createBiquadFilter());
  lp.type = 'lowpass';
  lp.frequency.value = 540;
  lp.Q.value = 0.55;

  const gain = res.trackNode(ctx.createGain());
  gain.gain.value = 0.78;

  src.connect(hp);
  hp.connect(warmthPeak);
  warmthPeak.connect(lp);
  lp.connect(gain);
  gain.connect(output);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 11. PINK NOISE — Balanced silky pink noise with gentle high-shelf rolloff for smooth masking.
 */
function createPinkNoiseGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  const src = startLoopingBuffer(ctx, buffers.pink, 1.0, res);

  const hp = res.trackNode(ctx.createBiquadFilter());
  hp.type = 'highpass';
  hp.frequency.value = 42;
  hp.Q.value = 0.5;

  const shelf = res.trackNode(ctx.createBiquadFilter());
  shelf.type = 'highshelf';
  shelf.frequency.value = 2800;
  shelf.gain.value = -6;

  const lp = res.trackNode(ctx.createBiquadFilter());
  lp.type = 'lowpass';
  lp.frequency.value = 7400;
  lp.Q.value = 0.5;

  const gain = res.trackNode(ctx.createGain());
  gain.gain.value = 0.48;

  src.connect(hp);
  hp.connect(shelf);
  shelf.connect(lp);
  lp.connect(gain);
  gain.connect(output);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 12. SPACE DRONE — Warm meditative stereo pad using gently detuned sine/triangle oscillators
 * (C2 / G2 / C3 / E3 / soft G3) with slow breathing filter & gain LFOs.
 */
function createSpaceDroneGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Breathing warm lowpass filter -> breathing gain -> output
  const filter = res.trackNode(ctx.createBiquadFilter());
  filter.type = 'lowpass';
  filter.frequency.value = 390;
  filter.Q.value = 0.9;
  createLfo(ctx, 0.062, 145, filter.frequency, res);
  createLfo(ctx, 0.023, 45, filter.frequency, res);

  const breathGain = res.trackNode(ctx.createGain());
  breathGain.gain.value = 0.74;
  createLfo(ctx, 0.047, 0.16, breathGain.gain, res);

  filter.connect(breathGain);
  breathGain.connect(output);

  interface DroneVoice {
    freq: number;
    type: OscillatorType;
    detuneCents: number;
    gain: number;
    pan: number;
  }

  const voices: DroneVoice[] = [
    // C2 warm foundation
    { freq: 65.41, type: 'sine', detuneCents: 0, gain: 0.2, pan: 0 },
    { freq: 65.41, type: 'triangle', detuneCents: -3.5, gain: 0.055, pan: -0.35 },
    { freq: 65.41, type: 'triangle', detuneCents: 3.5, gain: 0.055, pan: 0.35 },
    // G2 pure fifth warmth
    { freq: 98.0, type: 'sine', detuneCents: -4.5, gain: 0.088, pan: -0.52 },
    { freq: 98.0, type: 'sine', detuneCents: 4.5, gain: 0.088, pan: 0.52 },
    // C3 octave body
    { freq: 130.81, type: 'triangle', detuneCents: -5.5, gain: 0.046, pan: -0.64 },
    { freq: 130.81, type: 'triangle', detuneCents: 5.5, gain: 0.046, pan: 0.64 },
    // E3 serene major third (very soft)
    { freq: 164.81, type: 'sine', detuneCents: -6, gain: 0.042, pan: -0.74 },
    { freq: 164.81, type: 'sine', detuneCents: 6, gain: 0.042, pan: 0.74 },
    // G3 ethereal cosmic shimmer
    { freq: 196.0, type: 'sine', detuneCents: 2, gain: 0.022, pan: 0 },
  ];

  const now = ctx.currentTime;
  for (const voice of voices) {
    const osc = res.trackSource(ctx.createOscillator());
    osc.type = voice.type;
    osc.frequency.value = voice.freq;
    osc.detune.value = voice.detuneCents;

    const vGain = res.trackNode(ctx.createGain());
    vGain.gain.setValueAtTime(0.0001, now);
    vGain.gain.linearRampToValueAtTime(voice.gain, now + 0.18);

    const panner = createPanner(ctx, voice.pan, res);
    osc.connect(vGain);
    vGain.connect(panner);
    panner.connect(filter);
    osc.start(now);
  }

  // Whisper-soft filtered pink air bed for organic cosmic depth
  const airSrc = startLoopingBuffer(ctx, buffers.pink, 0.92, res);
  const airBp = res.trackNode(ctx.createBiquadFilter());
  airBp.type = 'bandpass';
  airBp.frequency.value = 240;
  airBp.Q.value = 1.2;
  const airGain = res.trackNode(ctx.createGain());
  airGain.gain.value = 0.035;

  airSrc.connect(airBp);
  airBp.connect(airGain);
  airGain.connect(breathGain);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 13. RAIN ROOF — Cozy heavy rain drumming on a wooden/canvas awning with warm cavity resonance
 * and frequent damped wooden droplet thumps.
 */
function createRainRoofGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Warm enclosed roof rain wash (richer low-mid body than open rain)
  const bedSrc = startLoopingBuffer(ctx, buffers.pink, 0.94, res);
  const bedHp = res.trackNode(ctx.createBiquadFilter());
  bedHp.type = 'highpass';
  bedHp.frequency.value = 180;
  bedHp.Q.value = 0.5;

  const cavityPeak1 = res.trackNode(ctx.createBiquadFilter());
  cavityPeak1.type = 'peaking';
  cavityPeak1.frequency.value = 460;
  cavityPeak1.Q.value = 1.1;
  cavityPeak1.gain.value = 3.6;

  const cavityPeak2 = res.trackNode(ctx.createBiquadFilter());
  cavityPeak2.type = 'peaking';
  cavityPeak2.frequency.value = 980;
  cavityPeak2.Q.value = 1.3;
  cavityPeak2.gain.value = 2.0;

  const bedLp = res.trackNode(ctx.createBiquadFilter());
  bedLp.type = 'lowpass';
  bedLp.frequency.value = 1650;
  bedLp.Q.value = 0.6;
  createLfo(ctx, 0.082, 210, bedLp.frequency, res);

  const bedGain = res.trackNode(ctx.createGain());
  bedGain.gain.value = 0.54;
  createLfo(ctx, 0.064, 0.065, bedGain.gain, res);

  bedSrc.connect(bedHp);
  bedHp.connect(cavityPeak1);
  cavityPeak1.connect(cavityPeak2);
  cavityPeak2.connect(bedLp);
  bedLp.connect(bedGain);
  bedGain.connect(output);

  // Sheltering awning low drumming sub-body
  const awningSrc = startLoopingBuffer(ctx, buffers.brown, 0.97, res);
  const awningBp = res.trackNode(ctx.createBiquadFilter());
  awningBp.type = 'bandpass';
  awningBp.frequency.value = 240;
  awningBp.Q.value = 0.75;
  const awningGain = res.trackNode(ctx.createGain());
  awningGain.gain.value = 0.34;
  createLfo(ctx, 0.051, 0.045, awningGain.gain, res);

  awningSrc.connect(awningBp);
  awningBp.connect(awningGain);
  awningGain.connect(output);

  // Frequent damped wooden/canvas roof droplet thumps
  const thumpBus = res.trackNode(ctx.createGain());
  thumpBus.gain.value = 0.92;
  thumpBus.connect(output);

  let intensity = 0.65;

  const emitRoofDrop = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.008;
      const panner = createTransientPanner(ctx, randRange(-0.78, 0.78));
      panner.connect(thumpBus);

      // Damped canvas/wood patter impact
      const src = ctx.createBufferSource();
      src.buffer = buffers.pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = randRange(380, 1150);
      bp.Q.value = randRange(2.4, 4.6);

      const env = ctx.createGain();
      const dur = randRange(0.018, 0.042);
      const peak = randRange(0.065, 0.165);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(panner);
      src.onended = () => disconnectLater([src, bp, env, panner]);
      src.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 0.15)), dur + 0.015);

      // Occasional heavier hollow roof-panel knock
      if (Math.random() < 0.36) {
        const osc = ctx.createOscillator();
        const oEnv = ctx.createGain();
        const f0 = randRange(260, 420);
        const oDur = randRange(0.02, 0.036);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f0, now);
        osc.frequency.exponentialRampToValueAtTime(f0 * randRange(0.48, 0.62), now + oDur);

        oEnv.gain.setValueAtTime(0.0001, now);
        oEnv.gain.linearRampToValueAtTime(randRange(0.026, 0.062), now + 0.0025);
        oEnv.gain.exponentialRampToValueAtTime(0.0001, now + oDur);

        osc.connect(oEnv);
        oEnv.connect(panner);
        osc.onended = () => disconnectLater([osc, oEnv]);
        osc.start(now);
        osc.stop(now + oDur + 0.01);
      }
    }

    const densityScale = 1.3 - intensity * 0.5;
    res.scheduler.schedule(randRange(48, 155) * densityScale, emitRoofDrop);
  };

  res.scheduler.schedule(randRange(80, 180), emitRoofDrop);

  return {
    output,
    setIntensity: (level) => {
      intensity = Math.max(0, Math.min(1, level));
    },
    dispose: () => res.dispose(),
  };
}

/**
 * 14. BIRDS — Delicate sparse woodland morning birdsong (FM-warbled & pitch-swept phrases)
 * seated inside a velvety stereo feedback-delay forest reverb.
 */
function createBirdsGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Barely audible misty morning woodland air
  const airSrc = startLoopingBuffer(ctx, buffers.pink, 1.02, res);
  const airBp = res.trackNode(ctx.createBiquadFilter());
  airBp.type = 'bandpass';
  airBp.frequency.value = 1050;
  airBp.Q.value = 0.85;
  const airGain = res.trackNode(ctx.createGain());
  airGain.gain.value = 0.024;
  createLfo(ctx, 0.06, 0.008, airGain.gain, res);
  airSrc.connect(airBp);
  airBp.connect(airGain);
  airGain.connect(output);

  // Soft distance filter & stereo algorithmic feedback-delay reverb tail
  const birdBus = res.trackNode(ctx.createBiquadFilter());
  birdBus.type = 'lowpass';
  birdBus.frequency.value = Math.min(4600, ctx.sampleRate * 0.42);
  birdBus.Q.value = 0.5;

  const dryGain = res.trackNode(ctx.createGain());
  dryGain.gain.value = 0.7;
  birdBus.connect(dryGain);
  dryGain.connect(output);

  // Cross-coupled prime-length diffused stereo delay loop (warm woodland reflection)
  const delayL = res.trackNode(ctx.createDelay(0.5));
  delayL.delayTime.value = 0.137;
  const delayR = res.trackNode(ctx.createDelay(0.5));
  delayR.delayTime.value = 0.193;

  const dampL = res.trackNode(ctx.createBiquadFilter());
  dampL.type = 'lowpass';
  dampL.frequency.value = 2800;
  const dampR = res.trackNode(ctx.createBiquadFilter());
  dampR.type = 'lowpass';
  dampR.frequency.value = 2600;

  const fbL = res.trackNode(ctx.createGain());
  fbL.gain.value = 0.34;
  const fbR = res.trackNode(ctx.createGain());
  fbR.gain.value = 0.34;

  const wetPanL = createPanner(ctx, -0.65, res);
  const wetPanR = createPanner(ctx, 0.65, res);
  const wetGain = res.trackNode(ctx.createGain());
  wetGain.gain.value = 0.44;

  birdBus.connect(delayL);
  birdBus.connect(delayR);

  delayL.connect(dampL);
  delayR.connect(dampR);

  dampL.connect(fbL);
  dampR.connect(fbR);
  // Cross-feed L -> R and R -> L for spacious canopy diffusion
  fbL.connect(delayR);
  fbR.connect(delayL);

  dampL.connect(wetPanL);
  dampR.connect(wetPanR);
  wetPanL.connect(wetGain);
  wetPanR.connect(wetGain);
  wetGain.connect(output);

  const scheduleBirdNote = (
    startTime: number,
    fStart: number,
    fMid: number,
    fEnd: number,
    dur: number,
    peak: number,
    pan: number,
    vibratoHz: number,
    vibratoDepth: number,
  ): void => {
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(fStart, startTime);
    carrier.frequency.exponentialRampToValueAtTime(fMid, startTime + dur * 0.45);
    carrier.frequency.exponentialRampToValueAtTime(fEnd, startTime + dur);

    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    mod.type = 'sine';
    mod.frequency.value = vibratoHz;
    modGain.gain.value = vibratoDepth;
    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    const env = ctx.createGain();
    const attack = Math.min(0.022, dur * 0.25);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    const panner = createTransientPanner(ctx, pan);
    carrier.connect(env);
    env.connect(panner);
    panner.connect(birdBus);

    carrier.onended = () => disconnectLater([carrier, mod, modGain, env, panner]);
    carrier.start(startTime);
    mod.start(startTime);
    carrier.stop(startTime + dur + 0.02);
    mod.stop(startTime + dur + 0.02);
  };

  const emitBirdPhrase = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.02;
      const pan = randRange(-0.78, 0.78);
      const motif = Math.random();

      if (motif < 0.4) {
        // Sweet woodland robin twin/triple legato chirp
        const base = randRange(2350, 3250);
        const notes = Math.random() < 0.55 ? 2 : 3;
        let offset = 0;
        for (let i = 0; i < notes; i++) {
          const dur = randRange(0.085, 0.145);
          const pitchShift = i === 0 ? 1 : i === 1 ? randRange(1.12, 1.24) : randRange(0.94, 1.08);
          const f0 = base * pitchShift;
          scheduleBirdNote(
            now + offset,
            f0 * 0.92,
            f0 * 1.12,
            f0 * 0.98,
            dur,
            randRange(0.032, 0.052),
            pan,
            randRange(18, 28),
            randRange(42, 95),
          );
          offset += dur + randRange(0.055, 0.11);
        }
      } else if (motif < 0.74) {
        // Delicate distant warbler cascading trill (3-5 notes)
        const base = randRange(2750, 3850);
        const count = Math.floor(randRange(3, 6));
        let offset = 0;
        for (let i = 0; i < count; i++) {
          const dur = randRange(0.055, 0.088);
          const step = i % 2 === 0 ? 1.0 : randRange(1.08, 1.17);
          const f0 = base * step * (1 - i * 0.022);
          scheduleBirdNote(
            now + offset,
            f0,
            f0 * 1.07,
            f0 * 0.96,
            dur,
            randRange(0.024, 0.042),
            pan,
            randRange(24, 34),
            randRange(30, 70),
          );
          offset += dur + randRange(0.028, 0.055);
        }
      } else {
        // Gentle solitary morning woodland whistle
        const f0 = randRange(2200, 2900);
        const dur = randRange(0.22, 0.36);
        scheduleBirdNote(
          now,
          f0 * 0.96,
          f0 * 1.16,
          f0 * 0.9,
          dur,
          randRange(0.03, 0.046),
          pan,
          randRange(12, 19),
          randRange(25, 55),
        );
      }
    }

    res.scheduler.schedule(randRange(1950, 5600), emitBirdPhrase);
  };

  res.scheduler.schedule(randRange(420, 1100), emitBirdPhrase);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 15. CRICKETS — Hypnotic warm midsummer evening cricket chorus (3 detuned stereo pulse-trains
 * at ~4.0–4.5 kHz sculpted with soft envelopes and warm lowpass rounding).
 */
function createCricketsGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Warm quiet summer night meadow air
  const meadowSrc = startLoopingBuffer(ctx, buffers.pink, 0.96, res);
  const meadowLp = res.trackNode(ctx.createBiquadFilter());
  meadowLp.type = 'lowpass';
  meadowLp.frequency.value = 620;
  const meadowGain = res.trackNode(ctx.createGain());
  meadowGain.gain.value = 0.032;
  meadowSrc.connect(meadowLp);
  meadowLp.connect(meadowGain);
  meadowGain.connect(output);

  // Shared warm rounding filter so ~4.2 kHz chorus is velvety and never shrill
  const cricketBus = res.trackNode(ctx.createBiquadFilter());
  cricketBus.type = 'lowpass';
  cricketBus.frequency.value = Math.min(5400, ctx.sampleRate * 0.42);
  cricketBus.Q.value = 0.55;

  const softeningShelf = res.trackNode(ctx.createBiquadFilter());
  softeningShelf.type = 'highshelf';
  softeningShelf.frequency.value = 3800;
  softeningShelf.gain.value = -4;

  cricketBus.connect(softeningShelf);
  softeningShelf.connect(output);

  interface CricketVoiceSpec {
    readonly baseFreq: number;
    readonly pan: number;
    readonly amplitude: number;
    readonly beatMinMs: number;
    readonly beatMaxMs: number;
    readonly initialDelayMs: number;
  }

  const voices: readonly CricketVoiceSpec[] = [
    { baseFreq: 4070, pan: -0.66, amplitude: 0.032, beatMinMs: 560, beatMaxMs: 790, initialDelayMs: 140 },
    { baseFreq: 4325, pan: 0.62, amplitude: 0.028, beatMinMs: 640, beatMaxMs: 920, initialDelayMs: 420 },
    { baseFreq: 4510, pan: -0.14, amplitude: 0.017, beatMinMs: 480, beatMaxMs: 720, initialDelayMs: 760 },
  ];

  const emitChirpTrain = (voice: CricketVoiceSpec): void => {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime + 0.015;
    const pulseCount = Math.random() < 0.65 ? 4 : 3;
    const pulseSpacing = randRange(0.04, 0.048);
    const pulseDur = randRange(0.025, 0.032);
    const carrierFreq = voice.baseFreq * randRange(0.992, 1.008);
    const totalDur = pulseCount * pulseSpacing + 0.03;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = carrierFreq;

    // Very soft second harmonic shimmer if safely under Nyquist
    const overtoneFreq = carrierFreq * 2;
    const useOvertone = overtoneFreq < ctx.sampleRate * 0.44;
    const overtone = useOvertone ? ctx.createOscillator() : null;
    const overtoneGain = useOvertone ? ctx.createGain() : null;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);

    const ampJitter = randRange(0.82, 1.15);
    for (let i = 0; i < pulseCount; i++) {
      const pStart = now + i * pulseSpacing;
      // Natural swell across the 3-4 micro-chirps
      const contour = i === 0 ? 0.72 : i === pulseCount - 1 ? 0.78 : 1.0;
      const peak = voice.amplitude * ampJitter * contour;
      env.gain.setValueAtTime(0.0001, pStart);
      env.gain.linearRampToValueAtTime(peak, pStart + pulseDur * 0.35);
      env.gain.exponentialRampToValueAtTime(0.0001, pStart + pulseDur);
    }

    const panner = createTransientPanner(ctx, voice.pan + randRange(-0.08, 0.08));
    osc.connect(env);
    if (overtone && overtoneGain) {
      overtone.type = 'sine';
      overtone.frequency.value = overtoneFreq;
      overtoneGain.gain.value = 0.1;
      overtone.connect(overtoneGain);
      overtoneGain.connect(env);
    }
    env.connect(panner);
    panner.connect(cricketBus);

    osc.onended = () => {
      const toClean: AudioNode[] = [osc, env, panner];
      if (overtone) toClean.push(overtone);
      if (overtoneGain) toClean.push(overtoneGain);
      disconnectLater(toClean);
    };

    osc.start(now);
    osc.stop(now + totalDur);
    if (overtone) {
      overtone.start(now);
      overtone.stop(now + totalDur);
    }
  };

  for (const voice of voices) {
    let beatsBeforeRest = Math.floor(randRange(5, 13));
    const loopVoice = (): void => {
      if (res.scheduler.isDisposed) return;

      emitChirpTrain(voice);
      beatsBeforeRest -= 1;
      if (beatsBeforeRest <= 0) {
        beatsBeforeRest = Math.floor(randRange(5, 14));
        res.scheduler.schedule(randRange(1800, 3800), loopVoice);
      } else {
        res.scheduler.schedule(randRange(voice.beatMinMs, voice.beatMaxMs), loopVoice);
      }
    };
    res.scheduler.schedule(voice.initialDelayMs, loopVoice);
  }

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 16. CLOCK — Vintage wooden-case mechanical pendulum clock (~1.0 Hz damped tick-tock with
 * subtle distinct tick ~950 Hz / tock ~780 Hz wooden cabinet resonance).
 */
function createClockGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Barely audible warm quiet study-room air
  const roomSrc = startLoopingBuffer(ctx, buffers.brown, 0.99, res);
  const roomLp = res.trackNode(ctx.createBiquadFilter());
  roomLp.type = 'lowpass';
  roomLp.frequency.value = 260;
  const roomGain = res.trackNode(ctx.createGain());
  roomGain.gain.value = 0.01;
  roomSrc.connect(roomLp);
  roomLp.connect(roomGain);
  roomGain.connect(output);

  // Shared wooden cabinet tone shaping
  const cabinetPeak = res.trackNode(ctx.createBiquadFilter());
  cabinetPeak.type = 'peaking';
  cabinetPeak.frequency.value = 390;
  cabinetPeak.Q.value = 1.1;
  cabinetPeak.gain.value = 2.8;

  const cabinetLp = res.trackNode(ctx.createBiquadFilter());
  cabinetLp.type = 'lowpass';
  cabinetLp.frequency.value = 3800;
  cabinetLp.Q.value = 0.55;

  cabinetPeak.connect(cabinetLp);
  cabinetLp.connect(output);

  let isTick = true;

  const emitBeat = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.008;
      const tick = isTick;
      isTick = !isTick;

      const panner = createTransientPanner(ctx, tick ? -0.07 : 0.07);
      panner.connect(cabinetPeak);

      // 1) Crisp damped escapement click
      const clickSrc = ctx.createBufferSource();
      clickSrc.buffer = buffers.white;
      const clickBp = ctx.createBiquadFilter();
      clickBp.type = 'bandpass';
      clickBp.frequency.value = tick ? randRange(2150, 2320) : randRange(1700, 1860);
      clickBp.Q.value = 3.2;

      const clickEnv = ctx.createGain();
      const clickDur = tick ? 0.009 : 0.011;
      clickEnv.gain.setValueAtTime(0.0001, now);
      clickEnv.gain.linearRampToValueAtTime(tick ? 0.16 : 0.13, now + 0.0012);
      clickEnv.gain.exponentialRampToValueAtTime(0.0001, now + clickDur);

      clickSrc.connect(clickBp);
      clickBp.connect(clickEnv);
      clickEnv.connect(panner);
      clickSrc.onended = () => disconnectLater([clickSrc, clickBp, clickEnv, panner]);
      clickSrc.start(now, randRange(0, Math.max(0.1, buffers.white.duration - 0.1)), clickDur + 0.008);

      // 2) Warm wooden case resonance burst (tick ~950 Hz, tock ~780 Hz)
      const woodSrc = ctx.createBufferSource();
      woodSrc.buffer = buffers.pink;
      const woodBp = ctx.createBiquadFilter();
      woodBp.type = 'bandpass';
      woodBp.frequency.value = tick ? randRange(930, 975) : randRange(760, 800);
      woodBp.Q.value = 4.4;

      const woodEnv = ctx.createGain();
      const woodDur = tick ? 0.026 : 0.03;
      woodEnv.gain.setValueAtTime(0.0001, now);
      woodEnv.gain.linearRampToValueAtTime(tick ? 0.36 : 0.38, now + 0.0018);
      woodEnv.gain.exponentialRampToValueAtTime(0.0001, now + woodDur);

      woodSrc.connect(woodBp);
      woodBp.connect(woodEnv);
      woodEnv.connect(panner);
      woodSrc.onended = () => disconnectLater([woodSrc, woodBp, woodEnv]);
      woodSrc.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 0.15)), woodDur + 0.01);

      // 3) Subtle damped wooden cavity fundamental tap
      const bodyOsc = ctx.createOscillator();
      const bodyEnv = ctx.createGain();
      const f0 = tick ? 950 : 780;
      const bodyDur = tick ? 0.018 : 0.022;
      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(f0, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(f0 * 0.85, now + bodyDur);

      bodyEnv.gain.setValueAtTime(0.0001, now);
      bodyEnv.gain.linearRampToValueAtTime(tick ? 0.075 : 0.085, now + 0.0015);
      bodyEnv.gain.exponentialRampToValueAtTime(0.0001, now + bodyDur);

      bodyOsc.connect(bodyEnv);
      bodyEnv.connect(panner);
      bodyOsc.onended = () => disconnectLater([bodyOsc, bodyEnv]);
      bodyOsc.start(now);
      bodyOsc.stop(now + bodyDur + 0.008);
    }

    // Authentic steady ~1.0 Hz mechanical pendulum swing
    res.scheduler.schedule(998 + randRange(-3, 3), emitBeat);
  };

  res.scheduler.schedule(140, emitBeat);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 17. WHITE NOISE — Studio-calibrated silky white noise (75 Hz HP + warm tilt + 11.5 kHz LP)
 * for pure, airy, zero-sibilance masking.
 */
function createWhiteNoiseGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  const src = startLoopingBuffer(ctx, buffers.white, 1.0, res);

  const hp = res.trackNode(ctx.createBiquadFilter());
  hp.type = 'highpass';
  hp.frequency.value = 75;
  hp.Q.value = 0.5;

  const warmTilt = res.trackNode(ctx.createBiquadFilter());
  warmTilt.type = 'highshelf';
  warmTilt.frequency.value = 3200;
  warmTilt.gain.value = -4.5;

  const lp = res.trackNode(ctx.createBiquadFilter());
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(11500, ctx.sampleRate * 0.45);
  lp.Q.value = 0.5;

  const gain = res.trackNode(ctx.createGain());
  gain.gain.value = 0.25;

  src.connect(hp);
  hp.connect(warmTilt);
  warmTilt.connect(lp);
  lp.connect(gain);
  gain.connect(output);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 18. GREEN NOISE — Nature-spectrum green noise centered smoothly at 500 Hz (180–1800 Hz band)
 * evoking a silky distant forest/waterfall hush.
 */
function createGreenNoiseGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Blend stereo pink base with delicate airy white component before green-band sculpting
  const sumBus = res.trackNode(ctx.createGain());
  sumBus.gain.value = 1;

  const pinkSrc = startLoopingBuffer(ctx, buffers.pink, 1.01, res);
  const pinkGain = res.trackNode(ctx.createGain());
  pinkGain.gain.value = 0.85;
  pinkSrc.connect(pinkGain);
  pinkGain.connect(sumBus);

  const whiteSrc = startLoopingBuffer(ctx, buffers.white, 0.98, res);
  const whiteGain = res.trackNode(ctx.createGain());
  whiteGain.gain.value = 0.22;
  whiteSrc.connect(whiteGain);
  whiteGain.connect(sumBus);

  const hp = res.trackNode(ctx.createBiquadFilter());
  hp.type = 'highpass';
  hp.frequency.value = 175;
  hp.Q.value = 0.65;

  const lp = res.trackNode(ctx.createBiquadFilter());
  lp.type = 'lowpass';
  lp.frequency.value = 1850;
  lp.Q.value = 0.6;

  const greenPeak = res.trackNode(ctx.createBiquadFilter());
  greenPeak.type = 'peaking';
  greenPeak.frequency.value = 500;
  greenPeak.Q.value = 0.65;
  greenPeak.gain.value = 5.5;
  createLfo(ctx, 0.045, 25, greenPeak.frequency, res);

  const gain = res.trackNode(ctx.createGain());
  gain.gain.value = 0.5;

  sumBus.connect(hp);
  hp.connect(lp);
  lp.connect(greenPeak);
  greenPeak.connect(gain);
  gain.connect(output);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 19. FAN — Comforting bedroom/desk airflow with warm 95/190 Hz motor hum, velvety lowpass
 * airflow wash, and ultra-slow ~0.08 Hz gentle stereo oscillation.
 */
function createFanGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Warm quiet brushless motor hum (95 Hz + faint 190 Hz harmonic)
  const humLp = res.trackNode(ctx.createBiquadFilter());
  humLp.type = 'lowpass';
  humLp.frequency.value = 320;
  humLp.connect(output);

  const hum1 = res.trackSource(ctx.createOscillator());
  hum1.type = 'sine';
  hum1.frequency.value = 95;
  const hum1Gain = res.trackNode(ctx.createGain());
  hum1Gain.gain.value = 0.048;
  hum1.connect(hum1Gain);
  hum1Gain.connect(humLp);
  hum1.start(ctx.currentTime);

  const hum2 = res.trackSource(ctx.createOscillator());
  hum2.type = 'sine';
  hum2.frequency.value = 190;
  const hum2Gain = res.trackNode(ctx.createGain());
  hum2Gain.gain.value = 0.016;
  hum2.connect(hum2Gain);
  hum2Gain.connect(humLp);
  hum2.start(ctx.currentTime);

  // Broad velvety blade airflow noise (250–950 Hz sweet spot)
  const airSrc = startLoopingBuffer(ctx, buffers.pink, 0.985, res);
  const airHp = res.trackNode(ctx.createBiquadFilter());
  airHp.type = 'highpass';
  airHp.frequency.value = 110;
  airHp.Q.value = 0.5;

  const bladeBody = res.trackNode(ctx.createBiquadFilter());
  bladeBody.type = 'peaking';
  bladeBody.frequency.value = 315;
  bladeBody.Q.value = 0.85;
  bladeBody.gain.value = 3.2;

  const airLp = res.trackNode(ctx.createBiquadFilter());
  airLp.type = 'lowpass';
  airLp.frequency.value = 840;
  airLp.Q.value = 0.58;
  createLfo(ctx, 0.08, 115, airLp.frequency, res);

  const airGain = res.trackNode(ctx.createGain());
  airGain.gain.value = 0.46;
  createLfo(ctx, 0.08, 0.042, airGain.gain, res);

  // Soft deep blade-push warmth
  const lowAirSrc = startLoopingBuffer(ctx, buffers.brown, 1.02, res);
  const lowAirLp = res.trackNode(ctx.createBiquadFilter());
  lowAirLp.type = 'lowpass';
  lowAirLp.frequency.value = 360;
  const lowAirGain = res.trackNode(ctx.createGain());
  lowAirGain.gain.value = 0.28;

  const fanPanner = createPanner(ctx, 0, res);
  if (typeof StereoPannerNode !== 'undefined' && fanPanner instanceof StereoPannerNode) {
    createLfo(ctx, 0.08, 0.24, fanPanner.pan, res);
  }

  airSrc.connect(airHp);
  airHp.connect(bladeBody);
  bladeBody.connect(airLp);
  airLp.connect(airGain);
  airGain.connect(fanPanner);

  lowAirSrc.connect(lowAirLp);
  lowAirLp.connect(lowAirGain);
  lowAirGain.connect(fanPanner);

  fanPanner.connect(output);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 20. CABIN — High-altitude cruising airplane cabin (deep fuselage brown bed 65–160 Hz +
 * soft twin-turbine purr ~125 Hz + pressurized cabin airflow 350–1200 Hz).
 */
function createCabinGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Deep warm fuselage drone
  const hullSrc = startLoopingBuffer(ctx, buffers.brown, 0.93, res);
  const hullHp = res.trackNode(ctx.createBiquadFilter());
  hullHp.type = 'highpass';
  hullHp.frequency.value = 34;

  const hullLp = res.trackNode(ctx.createBiquadFilter());
  hullLp.type = 'lowpass';
  hullLp.frequency.value = 165;
  hullLp.Q.value = 0.7;

  const hullGain = res.trackNode(ctx.createGain());
  hullGain.gain.value = 0.66;
  createLfo(ctx, 0.042, 0.04, hullGain.gain, res);

  hullSrc.connect(hullHp);
  hullHp.connect(hullLp);
  hullLp.connect(hullGain);
  hullGain.connect(output);

  // Soft resonant twin-turbine purr (~125 Hz gently beating + 62.5 Hz sub)
  const engineLp = res.trackNode(ctx.createBiquadFilter());
  engineLp.type = 'lowpass';
  engineLp.frequency.value = 220;
  engineLp.connect(output);

  const engineSpecs = [
    { freq: 62.5, gain: 0.03, pan: 0 },
    { freq: 124.5, gain: 0.032, pan: -0.35 },
    { freq: 125.6, gain: 0.032, pan: 0.35 },
  ];
  for (const spec of engineSpecs) {
    const osc = res.trackSource(ctx.createOscillator());
    osc.type = 'sine';
    osc.frequency.value = spec.freq;
    const g = res.trackNode(ctx.createGain());
    g.gain.value = spec.gain;
    const pan = createPanner(ctx, spec.pan, res);
    osc.connect(g);
    g.connect(pan);
    pan.connect(engineLp);
    osc.start(ctx.currentTime);
  }

  // Pressurized soft overhead cabin airflow (350–1200 Hz)
  const ventSrc = startLoopingBuffer(ctx, buffers.pink, 1.03, res);
  const ventHp = res.trackNode(ctx.createBiquadFilter());
  ventHp.type = 'highpass';
  ventHp.frequency.value = 340;
  ventHp.Q.value = 0.55;

  const ventLp = res.trackNode(ctx.createBiquadFilter());
  ventLp.type = 'lowpass';
  ventLp.frequency.value = 1220;
  ventLp.Q.value = 0.55;
  createLfo(ctx, 0.055, 80, ventLp.frequency, res);

  const ventGain = res.trackNode(ctx.createGain());
  ventGain.gain.value = 0.27;

  ventSrc.connect(ventHp);
  ventHp.connect(ventLp);
  ventLp.connect(ventGain);
  ventGain.connect(output);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 21. VINYL — Warm analog LP turntable groove floor (with subtle 33.3 RPM modulation) +
 * delicate stochastic micro-crackles and rare dusty needle pops.
 */
function createVinylGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Warm turntable platter/motor groove floor
  const rumbleSrc = startLoopingBuffer(ctx, buffers.brown, 0.96, res);
  const rumbleBp = res.trackNode(ctx.createBiquadFilter());
  rumbleBp.type = 'bandpass';
  rumbleBp.frequency.value = 210;
  rumbleBp.Q.value = 0.85;
  const rumbleGain = res.trackNode(ctx.createGain());
  rumbleGain.gain.value = 0.19;
  rumbleSrc.connect(rumbleBp);
  rumbleBp.connect(rumbleGain);
  rumbleGain.connect(output);

  // Subtle cartridge surface whisper gently breathing at 33.3 RPM (~0.555 Hz)
  const grooveSrc = startLoopingBuffer(ctx, buffers.pink, 1.04, res);
  const grooveHp = res.trackNode(ctx.createBiquadFilter());
  grooveHp.type = 'highpass';
  grooveHp.frequency.value = 460;
  const grooveLp = res.trackNode(ctx.createBiquadFilter());
  grooveLp.type = 'lowpass';
  grooveLp.frequency.value = 3200;
  grooveLp.Q.value = 0.5;
  const grooveGain = res.trackNode(ctx.createGain());
  grooveGain.gain.value = 0.13;
  createLfo(ctx, 0.555, 0.02, grooveGain.gain, res);

  grooveSrc.connect(grooveHp);
  grooveHp.connect(grooveLp);
  grooveLp.connect(grooveGain);
  grooveGain.connect(output);

  // Shared warm cartridge lowpass for crackles & dust pops
  const crackleBus = res.trackNode(ctx.createBiquadFilter());
  crackleBus.type = 'lowpass';
  crackleBus.frequency.value = 5600;
  crackleBus.Q.value = 0.55;
  crackleBus.connect(output);

  const emitMicroCrackle = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.006;
      const panner = createTransientPanner(ctx, randRange(-0.42, 0.42));
      panner.connect(crackleBus);

      const src = ctx.createBufferSource();
      src.buffer = buffers.white;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = randRange(2100, 5100);
      bp.Q.value = randRange(1.8, 3.8);

      const env = ctx.createGain();
      const dur = randRange(0.003, 0.009);
      const peak = randRange(0.045, 0.145);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.0008);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(panner);
      src.onended = () => disconnectLater([src, bp, env, panner]);
      src.start(now, randRange(0, Math.max(0.1, buffers.white.duration - 0.1)), dur + 0.008);
    }

    res.scheduler.schedule(randRange(45, 255), emitMicroCrackle);
  };

  const emitDustPop = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.008;
      const panner = createTransientPanner(ctx, randRange(-0.5, 0.5));
      panner.connect(crackleBus);

      const src = ctx.createBufferSource();
      src.buffer = buffers.pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = randRange(1250, 2900);
      bp.Q.value = randRange(2.0, 3.4);

      const env = ctx.createGain();
      const dur = randRange(0.007, 0.016);
      const peak = randRange(0.14, 0.26);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.0012);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(panner);
      src.onended = () => disconnectLater([src, bp, env, panner]);
      src.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 0.1)), dur + 0.01);
    }

    res.scheduler.schedule(randRange(850, 3100), emitDustPop);
  };

  res.scheduler.schedule(randRange(80, 180), emitMicroCrackle);
  res.scheduler.schedule(randRange(420, 1200), emitDustPop);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 22. WIND CHIME — Poetic bamboo & brushed-brass eaves wind chimes in D-pentatonic
 * (D5, E5, G5, A5, B5, D6) with breeze-clustered strikes & silky 2.5–4.5s exponential decay.
 */
function createWindChimeGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Delicate eaves breeze whisper
  const breezeSrc = startLoopingBuffer(ctx, buffers.pink, 0.99, res);
  const breezeBp = res.trackNode(ctx.createBiquadFilter());
  breezeBp.type = 'bandpass';
  breezeBp.frequency.value = 500;
  breezeBp.Q.value = 1.4;
  const breezeGain = res.trackNode(ctx.createGain());
  breezeGain.gain.value = 0.03;
  createLfo(ctx, 0.072, 0.014, breezeGain.gain, res);
  breezeSrc.connect(breezeBp);
  breezeBp.connect(breezeGain);
  breezeGain.connect(output);

  // Warm sheen filter so metallic chimes feel like brushed brass & bamboo
  const chimeBus = res.trackNode(ctx.createBiquadFilter());
  chimeBus.type = 'lowpass';
  chimeBus.frequency.value = Math.min(5400, ctx.sampleRate * 0.42);
  chimeBus.Q.value = 0.5;
  chimeBus.connect(output);

  // Peaceful pentatonic scale: D5, E5, G5, A5, B5, D6
  const pentatonic = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66];
  let lastNoteIdx = -1;

  const strikeChime = (delaySec: number, velocity: number): void => {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime + 0.01 + delaySec;

    let idx = Math.floor(Math.random() * pentatonic.length);
    if (idx === lastNoteIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * (pentatonic.length - 1))) % pentatonic.length;
    }
    lastNoteIdx = idx;

    const baseFreq = pentatonic[idx] * randRange(0.998, 1.002);
    const decaySec = randRange(2.6, 4.4);
    const pan = randRange(-0.68, 0.68);
    const panner = createTransientPanner(ctx, pan);
    panner.connect(chimeBus);

    // 1) Pure brushed-brass fundamental + glassy tube inharmonic overtone + soft octave
    const partials = [
      { ratio: 1.0, amp: 0.082 * velocity, decay: decaySec },
      { ratio: 2.002, amp: 0.016 * velocity, decay: decaySec * 0.46 },
      { ratio: 2.756, amp: 0.024 * velocity, decay: decaySec * 0.34 },
    ];

    let active = partials.length;
    for (const p of partials) {
      const f = baseFreq * p.ratio;
      if (f >= ctx.sampleRate * 0.44) {
        active -= 1;
        continue;
      }
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.amp, now + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(env);
      env.connect(panner);
      osc.onended = () => {
        disconnectLater([osc, env]);
        active -= 1;
        if (active <= 0) disconnectLater([panner]);
      };
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }

    // 2) Tiny warm bamboo clapper strike transient
    const tapSrc = ctx.createBufferSource();
    tapSrc.buffer = buffers.pink;
    const tapBp = ctx.createBiquadFilter();
    tapBp.type = 'bandpass';
    tapBp.frequency.value = randRange(1250, 1950);
    tapBp.Q.value = 3.2;
    const tapEnv = ctx.createGain();
    tapEnv.gain.setValueAtTime(0.0001, now);
    tapEnv.gain.linearRampToValueAtTime(0.028 * velocity, now + 0.002);
    tapEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    tapSrc.connect(tapBp);
    tapBp.connect(tapEnv);
    tapEnv.connect(panner);
    tapSrc.onended = () => disconnectLater([tapSrc, tapBp, tapEnv]);
    tapSrc.start(now, randRange(0, Math.max(0.1, buffers.pink.duration - 0.1)), 0.025);
  };

  const scheduleGustCluster = (): void => {
    if (res.scheduler.isDisposed) return;

    const strikeCount = Math.random() < 0.35 ? 1 : Math.floor(randRange(2, 5));
    let offset = 0;
    for (let i = 0; i < strikeCount; i++) {
      const vel = i === 0 ? randRange(0.78, 1.05) : randRange(0.55, 0.92);
      strikeChime(offset, vel);
      offset += randRange(0.17, 0.52);
    }

    res.scheduler.schedule(randRange(2700, 7400), scheduleGustCluster);
  };

  res.scheduler.schedule(randRange(320, 680), scheduleGustCluster);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 23. SINGING BOWL — Deep Himalayan bronze singing bowl with slow meditative strikes every
 * ~7–13s, velvety click-free bloom, beating harmonic pairs, and luminous 9–12s resonant tail.
 */
function createSingingBowlGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  // Whisper-soft temple room resonance bed
  const hallSrc = startLoopingBuffer(ctx, buffers.pink, 0.93, res);
  const hallLp = res.trackNode(ctx.createBiquadFilter());
  hallLp.type = 'lowpass';
  hallLp.frequency.value = 300;
  const hallGain = res.trackNode(ctx.createGain());
  hallGain.gain.value = 0.018;
  hallSrc.connect(hallLp);
  hallLp.connect(hallGain);
  hallGain.connect(output);

  const bowlBus = res.trackNode(ctx.createGain());
  bowlBus.gain.value = 1;
  bowlBus.connect(output);

  // Grounding Himalayan bowl pitches (primarily 174 Hz, occasionally subtle resonant companions)
  const fundamentals = [174.0, 174.0, 196.0, 146.83];
  let strikeIndex = 0;

  const emitBowlStrike = (): void => {
    if (res.scheduler.isDisposed) return;

    if (ctx.state === 'running') {
      const now = ctx.currentTime + 0.02;
      const f0 = fundamentals[strikeIndex % fundamentals.length];
      strikeIndex += 1;

      const tailSec = randRange(9.2, 12.2);
      const panner = createTransientPanner(ctx, randRange(-0.24, 0.24));

      // Gradually darkening warm bronze filter
      const toneLp = ctx.createBiquadFilter();
      toneLp.type = 'lowpass';
      toneLp.Q.value = 0.55;
      toneLp.frequency.setValueAtTime(Math.min(2600, ctx.sampleRate * 0.42), now);
      toneLp.frequency.exponentialRampToValueAtTime(780, now + tailSec);

      toneLp.connect(panner);
      panner.connect(bowlBus);

      // Paired beating fundamental (e.g., 174 / 175.4 Hz) + warm harmonics (348, 522) + bronze shimmer
      const partials = [
        { freq: f0, amp: 0.16, attack: 0.065, decay: tailSec },
        { freq: f0 + 1.38, amp: 0.11, attack: 0.085, decay: tailSec * 0.94 },
        { freq: f0 * 2.0, amp: 0.072, attack: 0.05, decay: tailSec * 0.68 },
        { freq: f0 * 2.756, amp: 0.036, attack: 0.04, decay: tailSec * 0.42 },
        { freq: f0 * 3.0, amp: 0.045, attack: 0.055, decay: tailSec * 0.52 },
        { freq: f0 * 3.005, amp: 0.024, attack: 0.07, decay: tailSec * 0.48 },
      ];

      let active = partials.length;
      for (const p of partials) {
        if (p.freq >= ctx.sampleRate * 0.44) {
          active -= 1;
          continue;
        }
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, now);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(p.amp, now + p.attack);
        env.gain.exponentialRampToValueAtTime(0.0001, now + p.attack + p.decay);

        osc.connect(env);
        env.connect(toneLp);
        osc.onended = () => {
          disconnectLater([osc, env]);
          active -= 1;
          if (active <= 0) disconnectLater([toneLp, panner]);
        };
        osc.start(now);
        osc.stop(now + p.attack + p.decay + 0.05);
      }
    }

    res.scheduler.schedule(randRange(7500, 13200), emitBowlStrike);
  };

  // Immediate calm opening bloom on toggle
  res.scheduler.schedule(240, emitBowlStrike);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

/**
 * 24. ALPHA WAVE — Gentle 10 Hz binaural alpha-wave focus bed (200 Hz L / 210 Hz R via
 * ChannelMergerNode) cushioned with a warm 100/300 Hz sub-pad and slow breathing envelope.
 */
function createAlphaWaveGenerator(ctx: AudioContext, buffers: NoiseBufferSet): SoundChannelHandle {
  const res = new GraphResources();
  const output = res.trackNode(ctx.createGain());
  output.gain.value = 1;

  const now = ctx.currentTime;

  // Slow meditative breathing master envelope for the entire alpha bed
  const breathGain = res.trackNode(ctx.createGain());
  breathGain.gain.value = 0.8;
  createLfo(ctx, 0.062, 0.14, breathGain.gain, res);
  breathGain.connect(output);

  // True discrete stereo binaural carriers: 200 Hz Left, 210 Hz Right -> 10 Hz Alpha Wave
  const merger = res.trackNode(ctx.createChannelMerger(2));
  merger.connect(breathGain);

  const leftOsc = res.trackSource(ctx.createOscillator());
  leftOsc.type = 'sine';
  leftOsc.frequency.value = 200;
  const leftGain = res.trackNode(ctx.createGain());
  leftGain.gain.setValueAtTime(0.0001, now);
  leftGain.gain.linearRampToValueAtTime(0.145, now + 0.24);
  leftOsc.connect(leftGain);
  leftGain.connect(merger, 0, 0);
  leftOsc.start(now);

  const rightOsc = res.trackSource(ctx.createOscillator());
  rightOsc.type = 'sine';
  rightOsc.frequency.value = 210;
  const rightGain = res.trackNode(ctx.createGain());
  rightGain.gain.setValueAtTime(0.0001, now);
  rightGain.gain.linearRampToValueAtTime(0.145, now + 0.24);
  rightOsc.connect(rightGain);
  rightGain.connect(merger, 0, 1);
  rightOsc.start(now);

  // Warm harmonic cushioning pad (100 Hz sub-octave + soft 300 Hz stereo fifth)
  const padLp = res.trackNode(ctx.createBiquadFilter());
  padLp.type = 'lowpass';
  padLp.frequency.value = 460;
  padLp.Q.value = 0.6;
  padLp.connect(breathGain);

  const padVoices = [
    { freq: 100.0, gain: 0.088, pan: 0 },
    { freq: 299.6, gain: 0.036, pan: -0.45 },
    { freq: 300.4, gain: 0.036, pan: 0.45 },
  ];
  for (const pv of padVoices) {
    const osc = res.trackSource(ctx.createOscillator());
    osc.type = 'sine';
    osc.frequency.value = pv.freq;
    const g = res.trackNode(ctx.createGain());
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(pv.gain, now + 0.28);
    const pan = createPanner(ctx, pv.pan, res);
    osc.connect(g);
    g.connect(pan);
    pan.connect(padLp);
    osc.start(now);
  }

  // Whisper-soft warm filtered pink air so the pure sines feel organic on both speakers & headphones
  const airSrc = startLoopingBuffer(ctx, buffers.pink, 0.96, res);
  const airLp = res.trackNode(ctx.createBiquadFilter());
  airLp.type = 'lowpass';
  airLp.frequency.value = 400;
  const airGain = res.trackNode(ctx.createGain());
  airGain.gain.value = 0.028;
  airSrc.connect(airLp);
  airLp.connect(airGain);
  airGain.connect(breathGain);

  return {
    output,
    dispose: () => res.dispose(),
  };
}

type GeneratorFactory = (ctx: AudioContext, buffers: NoiseBufferSet) => SoundChannelHandle;

const GENERATOR_REGISTRY: Record<SoundId, GeneratorFactory> = {
  rain: createRainGenerator,
  rainRoof: createRainRoofGenerator,
  thunder: createThunderGenerator,
  ocean: createOceanGenerator,
  stream: createStreamGenerator,
  wind: createWindGenerator,
  fireplace: createFireplaceGenerator,
  birds: createBirdsGenerator,
  crickets: createCricketsGenerator,
  cafe: createCafeGenerator,
  train: createTrainGenerator,
  clock: createClockGenerator,
  whiteNoise: createWhiteNoiseGenerator,
  pinkNoise: createPinkNoiseGenerator,
  brownNoise: createBrownNoiseGenerator,
  greenNoise: createGreenNoiseGenerator,
  fan: createFanGenerator,
  cabin: createCabinGenerator,
  keyboard: createKeyboardGenerator,
  vinyl: createVinylGenerator,
  spaceDrone: createSpaceDroneGenerator,
  windChime: createWindChimeGenerator,
  singingBowl: createSingingBowlGenerator,
  alphaWave: createAlphaWaveGenerator,
};

/**
 * Instantiates a procedural Web Audio generator for the given SoundId.
 */
export function createSoundGenerator(ctx: AudioContext, id: SoundId): SoundChannelHandle {
  const buffers = getNoiseBuffers(ctx);
  return GENERATOR_REGISTRY[id](ctx, buffers);
}
