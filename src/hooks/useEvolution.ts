import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio';
import { interpolate, nextCue, type EvolutionProfile } from '../audio/evolution';
import { SOUND_IDS } from '../data/sounds';
import type { MixVolumes } from '../types/mixer';

import { EVOLUTION_KEY as KEY } from '../utils/workspace';
const neutral = Object.fromEntries(SOUND_IDS.map(id => [id, 1])) as MixVolumes;

function start(mood: EvolutionProfile) {
  return { mood, from: neutral, cue: nextCue(mood, -1), elapsed: 0 };
}

export function useEvolution(mood: EvolutionProfile, playing: boolean) {
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(KEY) === 'on'; } catch { return false; }
  });
  const [stage, setStage] = useState('');
  const path = useRef<ReturnType<typeof start>>();

  useEffect(() => {
    try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch { /* session only */ }
    if (!enabled) {
      path.current = undefined;
      setStage('');
      audioEngine.setEvolution(null);
    }
    return () => audioEngine.setEvolution(null);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (path.current?.mood !== mood) {
      path.current = start(mood);
      audioEngine.setEvolution(null);
    }
    const state = path.current;
    setStage(state.cue.name);
    if (!playing) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      state.elapsed += Math.min(4, (now - last) / 1000);
      last = now;
      audioEngine.setEvolution(interpolate(state.from, state.cue.levels, state.elapsed / state.cue.seconds));
      if (state.elapsed >= state.cue.seconds) {
        state.elapsed = 0;
        state.from = state.cue.levels;
        state.cue = nextCue(mood, state.cue.index);
        setStage(state.cue.name);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [enabled, mood, playing]);

  return { enabled, stage, setEnabled, toggle: () => setEnabled(value => !value) };
}
