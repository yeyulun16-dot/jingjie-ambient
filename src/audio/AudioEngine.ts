import { createMixVolumes, SOUND_IDS } from '../data/sounds';
import type { MixVolumes, SoundId } from '../types/mixer';
import { triggerSingingBowlChime, type ChimeType } from './chime';
import { createSoundGenerator, type SoundChannelHandle } from './generators';

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface ActiveChannel {
  readonly handle: SoundChannelHandle;
  readonly gainNode: GainNode;
}

const ANALYSER_FFT_SIZE = 256;
const ANALYSER_SMOOTHING = 0.82;
const WARMTH_MIN_HZ = 800;
const WARMTH_MAX_HZ = 18000;
const CHANNEL_TEARDOWN_DELAY_MS = 320;
const IDLE_SUSPEND_DELAY_MS = 450;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Perceptual volume curve (0..100 -> 0..1) so sliders feel natural and musical.
 */
function volumeToGain(volume: number): number {
  const normalized = clamp(volume, 0, 100) / 100;
  if (normalized <= 0) return 0;
  return Math.pow(normalized, 1.55);
}

/**
 * Maps warmth 0..100 logarithmically from ~800 Hz (cozy/muffled) to ~18000 Hz (clear/open).
 */
function warmthToFrequency(warmth: number, sampleRate: number): number {
  const normalized = clamp(warmth, 0, 100) / 100;
  const freq = WARMTH_MIN_HZ * Math.pow(WARMTH_MAX_HZ / WARMTH_MIN_HZ, normalized);
  return Math.min(freq, sampleRate * 0.45);
}

/**
 * Click-free AudioParam smoothing that safely holds the current interpolated value
 * before starting the new exponential approach (`setTargetAtTime`).
 */
function smoothParam(
  param: AudioParam,
  targetValue: number,
  now: number,
  timeConstant: number,
): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    try {
      param.cancelAndHoldAtTime(now);
    } catch {
      // Fall through cleanly if browser rejects cancelAndHoldAtTime
    }
  }
  param.setTargetAtTime(targetValue, now, timeConstant);
}

/**
 * Pure Web Audio API procedural ambient sound engine.
 *
 * Master chain:
 *   channel gains -> mixBus -> warmthFilter (lowpass) -> compressor (limiter)
 *   -> fadeGain -> masterGain -> analyser -> ctx.destination
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private mixBus: GainNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private fadeGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private chimeBus: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private analyserData = new Uint8Array(ANALYSER_FFT_SIZE / 2);

  private readonly volumes: MixVolumes = createMixVolumes();
  private evolution: MixVolumes | null = null;
  private readonly visualLevels = createMixVolumes();

  setEvolution(levels: MixVolumes | null): void {
    if (levels === this.evolution) return;
    this.evolution = levels;
    if (!this.ctx || !this.masterPlaying) return;
    for (const [id, channel] of this.activeChannels) {
      if (!this.volumes[id]) continue;
      const level = this.volumes[id] * (levels?.[id] ?? 1);
      smoothParam(channel.gainNode.gain, volumeToGain(level), this.ctx.currentTime, 0.36);
      channel.handle.setIntensity?.(level / 100);
    }
  }

  getVisualLevels(base: MixVolumes): MixVolumes {
    if (!this.evolution) return base;
    for (const id of SOUND_IDS) this.visualLevels[id] = base[id] * this.evolution[id];
    return this.visualLevels;
  }
  private readonly activeChannels = new Map<SoundId, ActiveChannel>();
  private readonly teardownTimers = new Map<SoundId, number>();

  private masterPlaying = false;
  private masterVolume = 80;
  private masterMuted = false;
  private warmth = 70;
  private fadeMultiplier = 1;

  private idleSuspendTimer: number | null = null;
  private chimeActiveUntilMs = 0;

  /**
   * Lazily creates the AudioContext & master chain and resumes playback if suspended.
   */
  async ensureRunning(): Promise<void> {
    this.cancelIdleSuspend();
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Autoplay restriction may reject outside a user gesture; stay resilient.
      }
    }
  }

  /**
   * Returns true when the underlying AudioContext exists and is actively running.
   */
  isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /**
   * Starts or pauses ambient mix playback with smooth click-free ramps and zero-CPU idle teardown.
   */
  async setMasterPlaying(playing: boolean): Promise<void> {
    this.masterPlaying = playing;

    if (playing) {
      this.cancelIdleSuspend();
      await this.ensureRunning();
      // Guard against concurrent pause called while awaiting resume()
      if (!this.masterPlaying || !this.ctx || !this.mixBus) return;

      const now = this.ctx.currentTime;
      smoothParam(this.mixBus.gain, 1, now, 0.055);
      this.reconcileAllChannels();
      return;
    }

    // Pausing playback: smoothly ramp down mixBus & active channels, then release idle CPU.
    if (this.ctx && this.mixBus) {
      const now = this.ctx.currentTime;
      smoothParam(this.mixBus.gain, 0, now, 0.05);
      this.reconcileAllChannels();
      this.scheduleIdleSuspend(IDLE_SUSPEND_DELAY_MS);
    }
  }

  /**
   * Sets the master output volume (0..100) with smooth anti-click ramping.
   */
  setMasterVolume(volume: number): void {
    this.masterVolume = clamp(volume, 0, 100);
    this.applyMasterGain();
  }

  /**
   * Mutes or unmutes the master output smoothly.
   */
  setMasterMuted(muted: boolean): void {
    this.masterMuted = Boolean(muted);
    this.applyMasterGain();
  }

  /**
   * Adjusts master warmth filter (0..100 -> ~800 Hz cozy/muffled to ~18000 Hz clear/open).
   */
  setWarmth(warmth: number): void {
    this.warmth = clamp(warmth, 0, 100);
    if (!this.ctx || !this.warmthFilter) return;

    const cutoff = warmthToFrequency(this.warmth, this.ctx.sampleRate);
    smoothParam(this.warmthFilter.frequency, cutoff, this.ctx.currentTime, 0.04);
  }

  /**
   * Sets an individual channel volume (0..100). Lazily spawns when active and tears down when 0.
   */
  setSoundVolume(id: SoundId, volume: number): void {
    const clamped = clamp(volume, 0, 100);
    this.volumes[id] = clamped;

    if (this.masterPlaying && clamped > 0 && (!this.ctx || this.ctx.state === 'suspended')) {
      void this.ensureRunning().then(() => {
        if (this.masterPlaying) {
          this.reconcileChannel(id);
        }
      });
      return;
    }

    this.reconcileChannel(id);
  }

  /**
   * Atomically applies a full 24-channel volume map and desired playing state.
   */
  async applyMix(volumes: MixVolumes, playing: boolean): Promise<void> {
    for (const id of SOUND_IDS) {
      this.volumes[id] = clamp(volumes[id] ?? 0, 0, 100);
    }
    await this.setMasterPlaying(playing);
  }

  /**
   * Sets the sleep-timer fade multiplier (0..1) smoothly without altering stored master volume.
   */
  setFadeMultiplier(multiplier: number): void {
    this.fadeMultiplier = clamp(multiplier, 0, 1);
    if (!this.ctx || !this.fadeGain) return;

    smoothParam(this.fadeGain.gain, this.fadeMultiplier, this.ctx.currentTime, 0.05);
  }

  /**
   * Plays a gentle resonant Tibetan singing bowl chime (works even when ambient mix is paused).
   */
  async playChime(type: ChimeType = 'focusEnd'): Promise<void> {
    await this.ensureRunning();
    if (!this.ctx || !this.chimeBus || this.ctx.state !== 'running') return;

    this.cancelIdleSuspend();
    const ringMs = triggerSingingBowlChime(this.ctx, this.chimeBus, type);
    const endTimestamp = performance.now() + ringMs;
    if (endTimestamp > this.chimeActiveUntilMs) {
      this.chimeActiveUntilMs = endTimestamp;
    }

    if (!this.masterPlaying) {
      this.scheduleIdleSuspend(ringMs + 350);
    }
  }

  /**
   * Reads live FFT frequency magnitudes (0..255) from the master AnalyserNode.
   * Returns a zero-filled/decaying array safely when paused or uninitialized.
   */
  getAnalyserData(target?: Uint8Array): Uint8Array {
    if (this.analyser && this.ctx && this.ctx.state === 'running') {
      this.analyser.getByteFrequencyData(this.analyserData);
    } else {
      for (let i = 0; i < this.analyserData.length; i++) {
        const prev = this.analyserData[i];
        this.analyserData[i] = prev > 2 ? Math.floor(prev * 0.82) : 0;
      }
    }

    if (target) {
      const len = Math.min(target.length, this.analyserData.length);
      for (let i = 0; i < len; i++) {
        target[i] = this.analyserData[i];
      }
      if (target.length > len) {
        target.fill(0, len);
      }
      return target;
    }

    return this.analyserData;
  }

  /**
   * Returns a normalized perceptual audio energy level (0..1) suitable for subtle ambient visuals.
   */
  getEnergyLevel(): number {
    const data = this.getAnalyserData();
    // Focus on bins 1..64 (~180 Hz – 12 kHz) where warm ambient energy concentrates
    const startBin = 1;
    const endBin = Math.min(64, data.length);
    if (endBin <= startBin) return 0;

    let weightedSum = 0;
    let weightTotal = 0;
    for (let i = startBin; i < endBin; i++) {
      // Gently emphasize low-mid warmth over ultra-high hiss
      const weight = i < 24 ? 1.35 : 0.85;
      weightedSum += data[i] * weight;
      weightTotal += weight;
    }

    const avg = weightedSum / weightTotal;
    return clamp(avg / 145, 0, 1);
  }

  /**
   * Releases all active generators, timers, nodes, and closes the AudioContext.
   */
  dispose(): void {
    this.masterPlaying = false;
    this.cancelIdleSuspend();

    for (const timerId of this.teardownTimers.values()) {
      window.clearTimeout(timerId);
    }
    this.teardownTimers.clear();

    for (const channel of this.activeChannels.values()) {
      channel.handle.dispose();
      try {
        channel.gainNode.disconnect();
      } catch {
        // Already disconnected
      }
    }
    this.activeChannels.clear();

    const masterNodes: Array<AudioNode | null> = [
      this.mixBus,
      this.warmthFilter,
      this.compressor,
      this.fadeGain,
      this.chimeBus,
      this.masterGain,
      this.analyser,
    ];
    for (const node of masterNodes) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }

    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      void ctxToClose.close().catch(() => {
        // Ignore close rejection if context was never fully started
      });
    }

    this.mixBus = null;
    this.warmthFilter = null;
    this.compressor = null;
    this.fadeGain = null;
    this.chimeBus = null;
    this.masterGain = null;
    this.analyser = null;
    this.analyserData.fill(0);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master chain:
    // channel gains -> mixBus -> warmthFilter -> compressor -> fadeGain -> masterGain -> analyser -> destination
    const mixBus = ctx.createGain();
    mixBus.gain.value = this.masterPlaying ? 1 : 0;

    const warmthFilter = ctx.createBiquadFilter();
    warmthFilter.type = 'lowpass';
    warmthFilter.Q.value = 0.55;
    warmthFilter.frequency.value = warmthToFrequency(this.warmth, ctx.sampleRate);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.015;
    compressor.release.value = 0.25;

    const fadeGain = ctx.createGain();
    fadeGain.gain.value = this.fadeMultiplier;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.computeEffectiveMasterGain();

    const chimeBus = ctx.createGain();
    chimeBus.gain.value = 0.88;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = ANALYSER_FFT_SIZE;
    analyser.smoothingTimeConstant = ANALYSER_SMOOTHING;

    mixBus.connect(warmthFilter);
    warmthFilter.connect(compressor);
    compressor.connect(fadeGain);
    fadeGain.connect(masterGain);
    chimeBus.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.mixBus = mixBus;
    this.warmthFilter = warmthFilter;
    this.compressor = compressor;
    this.fadeGain = fadeGain;
    this.masterGain = masterGain;
    this.chimeBus = chimeBus;
    this.analyser = analyser;
    this.analyserData = new Uint8Array(analyser.frequencyBinCount);

    return ctx;
  }

  private computeEffectiveMasterGain(): number {
    if (this.masterMuted) return 0;
    return volumeToGain(this.masterVolume);
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.computeEffectiveMasterGain();
    smoothParam(this.masterGain.gain, target, this.ctx.currentTime, 0.03);
  }

  private reconcileAllChannels(): void {
    for (const id of SOUND_IDS) {
      this.reconcileChannel(id);
    }
  }

  private reconcileChannel(id: SoundId): void {
    if (!this.ctx || !this.mixBus) return;

    const volume = this.volumes[id] * (this.evolution?.[id] ?? 1);
    const shouldBeActive = this.masterPlaying && volume > 0;
    const existing = this.activeChannels.get(id);
    const now = this.ctx.currentTime;

    if (shouldBeActive) {
      this.cancelChannelTeardown(id);
      const targetGain = volumeToGain(volume);

      if (existing) {
        smoothParam(existing.gainNode.gain, targetGain, now, 0.045);
        existing.handle.setIntensity?.(volume / 100);
        return;
      }

      // Lazily instantiate channel audio graph at gain 0 and fade in cleanly
      const handle = createSoundGenerator(this.ctx, id);
      const gainNode = this.ctx.createGain();
      gainNode.gain.setValueAtTime(0, now);

      handle.output.connect(gainNode);
      gainNode.connect(this.mixBus);
      handle.setIntensity?.(volume / 100);

      smoothParam(gainNode.gain, targetGain, now, 0.05);
      this.activeChannels.set(id, { handle, gainNode });
      return;
    }

    // Channel should be silent / torn down
    if (existing) {
      smoothParam(existing.gainNode.gain, 0, now, 0.045);
      this.scheduleChannelTeardown(id);
    }
  }

  private cancelChannelTeardown(id: SoundId): void {
    const timerId = this.teardownTimers.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      this.teardownTimers.delete(id);
    }
  }

  private scheduleChannelTeardown(id: SoundId): void {
    if (this.teardownTimers.has(id)) return;

    const timerId = window.setTimeout(() => {
      this.teardownTimers.delete(id);
      // Re-verify channel is still supposed to be inactive before disposing
      if (this.masterPlaying && this.volumes[id] > 0) return;

      const channel = this.activeChannels.get(id);
      if (!channel) return;

      this.activeChannels.delete(id);
      channel.handle.dispose();
      try {
        channel.gainNode.disconnect();
      } catch {
        // Already disconnected
      }
    }, CHANNEL_TEARDOWN_DELAY_MS);

    this.teardownTimers.set(id, timerId);
  }

  private cancelIdleSuspend(): void {
    if (this.idleSuspendTimer !== null) {
      window.clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
  }

  private scheduleIdleSuspend(delayMs: number): void {
    this.cancelIdleSuspend();
    this.idleSuspendTimer = window.setTimeout(() => {
      this.idleSuspendTimer = null;
      if (
        !this.masterPlaying &&
        this.ctx &&
        this.ctx.state === 'running' &&
        performance.now() >= this.chimeActiveUntilMs
      ) {
        void this.ctx.suspend().catch(() => {
          // Ignore if context is already closing or suspended
        });
      }
    }, Math.max(50, Math.round(delayMs)));
  }
}
