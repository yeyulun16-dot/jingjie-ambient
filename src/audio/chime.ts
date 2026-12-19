/**
 * Warm resonant Tibetan singing bowl / bell chime synthesizer.
 * Uses classic bronze-bowl modal partials with gentle beating pairs and warm decay.
 */

export type ChimeType = 'focusEnd' | 'breakEnd';

interface BowlNoteSpec {
  readonly frequency: number;
  readonly delaySec: number;
  readonly gain: number;
  readonly decaySec: number;
  readonly pan: number;
}

interface PartialSpec {
  readonly ratio: number;
  readonly amplitude: number;
  readonly decayScale: number;
  readonly attackSec: number;
}

// Singing bowl partials: fundamental + gentle beating twin + warm harmonic + bronze bell overtones
const BOWL_PARTIALS: readonly PartialSpec[] = [
  { ratio: 1.0, amplitude: 1.0, decayScale: 1.0, attackSec: 0.018 },
  { ratio: 1.0028, amplitude: 0.52, decayScale: 0.94, attackSec: 0.028 },
  { ratio: 2.001, amplitude: 0.28, decayScale: 0.62, attackSec: 0.015 },
  { ratio: 2.756, amplitude: 0.16, decayScale: 0.44, attackSec: 0.01 },
  { ratio: 2.764, amplitude: 0.09, decayScale: 0.4, attackSec: 0.014 },
  { ratio: 5.404, amplitude: 0.045, decayScale: 0.24, attackSec: 0.008 },
];

const CHIME_SEQUENCES: Record<ChimeType, readonly BowlNoteSpec[]> = {
  // Peaceful descending fifth (G4 -> C4): grounding signal that focus is complete
  focusEnd: [
    { frequency: 392.0, delaySec: 0.02, gain: 0.22, decaySec: 4.1, pan: -0.18 },
    { frequency: 261.63, delaySec: 0.68, gain: 0.26, decaySec: 4.9, pan: 0.18 },
  ],
  // Gentle ascending fifth + ninth shimmer (C4 -> G4 -> D5): warm invitation back to focus
  breakEnd: [
    { frequency: 261.63, delaySec: 0.02, gain: 0.2, decaySec: 3.6, pan: -0.22 },
    { frequency: 392.0, delaySec: 0.54, gain: 0.22, decaySec: 4.1, pan: 0.16 },
    { frequency: 587.33, delaySec: 1.06, gain: 0.14, decaySec: 4.3, pan: 0.0 },
  ],
};

function disconnectSafe(nodes: AudioNode[]): void {
  for (const node of nodes) {
    try {
      node.disconnect();
    } catch {
      // Already disconnected
    }
  }
}

function scheduleBowlStrike(
  ctx: AudioContext,
  destination: AudioNode,
  note: BowlNoteSpec,
): number {
  const startTime = ctx.currentTime + note.delaySec;

  const panner: AudioNode =
    typeof ctx.createStereoPanner === 'function'
      ? (() => {
          const p = ctx.createStereoPanner();
          p.pan.value = note.pan;
          return p;
        })()
      : ctx.createGain();

  // Warm bronze-smoothing lowpass filter that gently darkens as the bowl decays
  const toneFilter = ctx.createBiquadFilter();
  toneFilter.type = 'lowpass';
  toneFilter.Q.value = 0.5;
  toneFilter.frequency.setValueAtTime(Math.min(4200, ctx.sampleRate * 0.42), startTime);
  toneFilter.frequency.exponentialRampToValueAtTime(1150, startTime + note.decaySec);

  toneFilter.connect(panner);
  panner.connect(destination);

  // Soft felt mallet strike bloom
  const malletOsc = ctx.createOscillator();
  const malletEnv = ctx.createGain();
  malletOsc.type = 'triangle';
  malletOsc.frequency.setValueAtTime(note.frequency * 1.5, startTime);
  malletOsc.frequency.exponentialRampToValueAtTime(note.frequency, startTime + 0.03);

  malletEnv.gain.setValueAtTime(0.0001, startTime);
  malletEnv.gain.linearRampToValueAtTime(note.gain * 0.16, startTime + 0.004);
  malletEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045);

  malletOsc.connect(malletEnv);
  malletEnv.connect(toneFilter);
  malletOsc.onended = () => disconnectSafe([malletOsc, malletEnv]);
  malletOsc.start(startTime);
  malletOsc.stop(startTime + 0.055);

  // Resonant modal partials
  let activePartials = BOWL_PARTIALS.length;
  for (const partial of BOWL_PARTIALS) {
    const partialFreq = note.frequency * partial.ratio;
    if (partialFreq >= ctx.sampleRate * 0.45) {
      activePartials -= 1;
      continue;
    }

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const decay = note.decaySec * partial.decayScale;
    const peak = note.gain * partial.amplitude * 0.65;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(partialFreq, startTime);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + partial.attackSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + partial.attackSec + decay);

    osc.connect(env);
    env.connect(toneFilter);

    osc.onended = () => {
      disconnectSafe([osc, env]);
      activePartials -= 1;
      if (activePartials <= 0) {
        disconnectSafe([toneFilter, panner]);
      }
    };

    osc.start(startTime);
    osc.stop(startTime + partial.attackSec + decay + 0.04);
  }

  return (note.delaySec + note.decaySec + 0.15) * 1000;
}

/**
 * Triggers a warm Tibetan singing bowl chime into `destination`.
 * Returns the approximate total ring duration in milliseconds.
 */
export function triggerSingingBowlChime(
  ctx: AudioContext,
  destination: AudioNode,
  type: ChimeType = 'focusEnd',
): number {
  const sequence = CHIME_SEQUENCES[type];
  let maxDurationMs = 0;

  for (const note of sequence) {
    const durMs = scheduleBowlStrike(ctx, destination, note);
    if (durMs > maxDurationMs) {
      maxDurationMs = durMs;
    }
  }

  return maxDurationMs;
}
