import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../audio';
import { CURATED_PRESETS } from '../data/presets';
import { createMixVolumes, SOUND_IDS, SOUND_MAP } from '../data/sounds';
import type {
  MixVolumes,
  PerformanceMode,
  ScenePreset,
  SoundId,
  ThemeMood,
} from '../types/mixer';
import { MixHistory, type EditGroup, type HistoryDirection } from '../utils/mixHistory';
import { generateSurpriseMix, type SurpriseMixResult } from '../utils/randomMix';
import {
  type PersistedMixerState,
  exportPresetsJson,
  importPresetsJson,
  loadCustomPresets,
  loadMixerState,
  sanitizePerformanceMode,
  saveCustomPresets,
  saveMixerState,
} from '../utils/storage';

const CURATED_PRESET_IDS: ReadonlySet<string> = new Set(CURATED_PRESETS.map((p) => p.id));

export interface SaveCustomPresetInput {
  name: string;
  emoji?: string;
  description?: string;
  mood?: ThemeMood;
}

export interface SaveCustomPresetFn {
  (name: string, emoji?: string, description?: string, mood?: ThemeMood): ScenePreset;
  (input: SaveCustomPresetInput): ScenePreset;
}

export interface ImportCustomPresetsResult {
  count: number;
  imported: number;
  importedCount: number;
  presets: ScenePreset[];
  error?: string;
}

export interface UseMixerStateReturn {
  canUndo: boolean;
  canRedo: boolean;
  surpriseLabel: string | null;
  moveHistory: (direction: HistoryDirection) => boolean;
  flushSave: () => void;
  launchMix: (mix: PersistedMixerState, name: string, muted: boolean) => void;
  volumes: MixVolumes;
  isPlaying: boolean;
  masterVolume: number;
  isMuted: boolean;
  warmth: number;
  activePresetId: string | null;
  activeMood: ThemeMood;
  performanceMode: PerformanceMode;
  customPresets: ScenePreset[];
  activeSoundCount: number;
  togglePlay: () => void;
  setSoundVolume: (id: SoundId, volume: number, gesture?: symbol) => void;
  toggleSound: (id: SoundId) => void;
  setMasterVolume: (volume: number) => void;
  toggleMute: () => void;
  setWarmth: (warmth: number, gesture?: symbol) => void;
  setPerformanceMode: (mode: PerformanceMode) => void;
  applyPreset: (preset: ScenePreset, autoPlay?: boolean) => void;
  applySurpriseMix: () => SurpriseMixResult;
  resetMix: () => void;
  saveCustomPreset: SaveCustomPresetFn;
  deleteCustomPreset: (id: string) => void;
  exportCustomPresets: () => string;
  importCustomPresets: (raw: string) => ImportCustomPresetsResult;
  setFadeMultiplier: (multiplier: number) => void;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function hasAnyActiveSound(volumes: MixVolumes): boolean {
  return SOUND_IDS.some((id) => volumes[id] > 0);
}

function extractActiveVolumes(volumes: MixVolumes): Partial<MixVolumes> {
  const result: Partial<MixVolumes> = {};
  for (const id of SOUND_IDS) {
    if (volumes[id] > 0) {
      result[id] = volumes[id];
    }
  }
  return result;
}

function buildInitialState() {
  const defaultPreset = CURATED_PRESETS[0];
  const saved = loadMixerState();
  const performanceMode = sanitizePerformanceMode(saved?.performanceMode);

  if (saved) {
    return {
      ...saved,
      performanceMode,
    };
  }

  return {
    volumes: createMixVolumes(defaultPreset.volumes),
    muted: false,
    masterVolume: 80,
    warmth: defaultPreset.warmth ?? 65,
    activePresetId: defaultPreset.id,
    activeMood: defaultPreset.mood,
    performanceMode,
  };
}

export function useMixerState(): UseMixerStateReturn {
  const [initialState] = useState(buildInitialState);
  const [history] = useState(() => new MixHistory({
    volumes: initialState.volumes,
    warmth: initialState.warmth,
    activePresetId: initialState.activePresetId,
    activeMood: initialState.activeMood,
    surpriseLabel: null,
  }));
  const [mix, setMix] = useState(history.current);
  const { volumes, warmth, activePresetId, activeMood, surpriseLabel } = mix;
  const [isPlaying, setIsPlaying] = useState(false);
  const [masterVolume, setMasterVolumeState] = useState(initialState.masterVolume);
  const [isMuted, setIsMuted] = useState(initialState.muted === true);
  const [performanceMode, setPerformanceModeState] = useState(initialState.performanceMode);
  const [customPresets, setCustomPresets] = useState(loadCustomPresets);

  const isPlayingRef = useRef(false);
  const lastNonZeroVolumesRef = useRef<Partial<MixVolumes>>(extractActiveVolumes(initialState.volumes));
  const customPresetsRef = useRef(customPresets);

  const activeSoundCount = useMemo(
    () => SOUND_IDS.reduce((count, id) => (volumes[id] > 0 ? count + 1 : count), 0),
    [volumes],
  );

  useEffect(() => { audioEngine.setMasterVolume(masterVolume); }, [masterVolume]);
  useEffect(() => { audioEngine.setMasterMuted(isMuted); }, [isMuted]);
  useEffect(() => { audioEngine.setWarmth(warmth); }, [warmth]);

  // Coalesce writes while dragging, but flush the last edit when leaving the page.
  const pendingSave = useRef<PersistedMixerState | null>(null);
  const flushSave = useCallback(() => {
    if (pendingSave.current) {
      saveMixerState(pendingSave.current);
      pendingSave.current = null;
    }
  }, []);

  useEffect(() => {
    pendingSave.current = { volumes, masterVolume, muted: isMuted, warmth, activePresetId, activeMood, performanceMode };
    const id = window.setTimeout(flushSave, 180);
    return () => window.clearTimeout(id);
  }, [volumes, masterVolume, isMuted, warmth, activePresetId, activeMood, performanceMode, flushSave]);

  useEffect(() => {
    const onVisibilityChange = () => { if (document.hidden) flushSave(); };
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushSave();
    };
  }, [flushSave]);

  useEffect(() => {
    saveCustomPresets(customPresets);
  }, [customPresets]);

  const syncMix = useCallback((play: boolean) => {
    const next = history.current;
    Object.assign(lastNonZeroVolumesRef.current, extractActiveVolumes(next.volumes));
    setMix(next);
    isPlayingRef.current = play;
    setIsPlaying(play);
    void audioEngine.applyMix(next.volumes, play);
  }, [history]);

  const applyPreset = useCallback((preset: ScenePreset, autoPlay = true) => {
    history.edit({
      volumes: createMixVolumes(preset.volumes),
      warmth: typeof preset.warmth === 'number' && Number.isFinite(preset.warmth)
        ? clampPercent(preset.warmth) : history.current.warmth,
      activeMood: preset.mood,
      activePresetId: preset.id,
      surpriseLabel: null,
    });
    syncMix(autoPlay || isPlayingRef.current);
  }, [history, syncMix]);

  const launchMix = useCallback((saved: PersistedMixerState, name: string, muted: boolean) => {
    const { volumes, warmth, activeMood, activePresetId, masterVolume } = saved;
    const linked = activePresetId && (CURATED_PRESET_IDS.has(activePresetId) ||
      customPresetsRef.current.some(p => p.id === activePresetId));
    history.edit({ volumes, warmth, activeMood, activePresetId: linked ? activePresetId : null,
      surpriseLabel: linked ? null : name });
    setMasterVolumeState(masterVolume);
    setIsMuted(muted);
    audioEngine.setMasterMuted(muted);
    audioEngine.setMasterVolume(masterVolume);
    syncMix(hasAnyActiveSound(volumes));
  }, [history, syncMix]);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      void audioEngine.setMasterPlaying(false);
    } else if (!hasAnyActiveSound(history.current.volumes)) {
      applyPreset(CURATED_PRESETS[0]);
    } else {
      syncMix(true);
    }
  }, [applyPreset, history, syncMix]);

  const updateChannel = useCallback((id: SoundId, volume: number, group?: EditGroup) => {
    const clamped = clampPercent(volume);
    const current = history.current;
    if (current.volumes[id] === clamped) return;
    if (clamped > 0) lastNonZeroVolumesRef.current[id] = clamped;
    history.edit({
      ...current,
      volumes: { ...current.volumes, [id]: clamped },
      activePresetId: null,
      surpriseLabel: null,
    }, group);
    setMix(history.current);
    if (isPlayingRef.current) audioEngine.setSoundVolume(id, clamped);
  }, [history]);

  const setSoundVolume = useCallback((id: SoundId, volume: number, gesture?: symbol) => {
    updateChannel(id, volume, gesture ?? id);
  }, [updateChannel]);

  const toggleSound = useCallback((id: SoundId) => {
    const restored = lastNonZeroVolumesRef.current[id] ?? SOUND_MAP[id].defaultVolume;
    updateChannel(id, history.current.volumes[id] > 0 ? 0 : restored);
  }, [history, updateChannel]);

  const setMasterVolume = useCallback((volume: number) => {
    const clamped = clampPercent(volume);
    setMasterVolumeState(clamped);
    if (clamped > 0) setIsMuted(false);
  }, []);

  const toggleMute = useCallback(() => setIsMuted(prev => !prev), []);

  const setWarmth = useCallback((value: number, gesture?: symbol) => {
    const next = { ...history.current, warmth: clampPercent(value) };
    if (history.edit(next, gesture ?? 'warmth')) setMix(history.current);
  }, [history]);

  const setPerformanceMode = useCallback((mode: PerformanceMode) => {
    setPerformanceModeState(sanitizePerformanceMode(mode));
  }, []);

  const applySurpriseMix = useCallback((): SurpriseMixResult => {
    const result = generateSurpriseMix();
    history.edit({
      volumes: result.volumes,
      warmth: result.warmth,
      activeMood: result.mood,
      activePresetId: null,
      surpriseLabel: result.label,
    });
    syncMix(true);
    return result;
  }, [history, syncMix]);

  const resetMix = useCallback(() => {
    history.edit({
      ...history.current,
      volumes: createMixVolumes(),
      activePresetId: null,
      surpriseLabel: null,
    });
    syncMix(false);
  }, [history, syncMix]);

  const moveHistory = useCallback((direction: HistoryDirection) => {
    if (!history.move(direction)) return false;
    syncMix(isPlayingRef.current && hasAnyActiveSound(history.current.volumes));
    return true;
  }, [history, syncMix]);

  const replacePresets = useCallback((next: ScenePreset[]) => {
    customPresetsRef.current = next;
    setCustomPresets(next);
  }, []);

  const saveCustomPreset: SaveCustomPresetFn = useCallback(
    (
      nameOrInput: string | SaveCustomPresetInput,
      emojiArg?: string,
      descriptionArg?: string,
      moodArg?: ThemeMood,
    ): ScenePreset => {
      const input: SaveCustomPresetInput =
        typeof nameOrInput === 'string'
          ? {
              name: nameOrInput,
              emoji: emojiArg,
              description: descriptionArg,
              mood: moodArg,
            }
          : nameOrInput;

      const trimmedName = input.name.trim() || '我的专属混音';
      const trimmedEmoji = input.emoji?.trim() || '·';
      const trimmedDescription = input.description?.trim() ?? '';
      const mood: ThemeMood = input.mood ?? history.current.activeMood;

      const newPreset: ScenePreset = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: trimmedName.slice(0, 40),
        description: trimmedDescription.slice(0, 120),
        emoji: Array.from(trimmedEmoji).slice(0, 4).join(''),
        mood,
        volumes: extractActiveVolumes(history.current.volumes),
        warmth: history.current.warmth,
        isCustom: true,
        createdAt: Date.now(),
      };

      replacePresets([newPreset, ...customPresetsRef.current]);
      history.markSaved(newPreset.id, mood);
      setMix(history.current);
      return newPreset;
    },
    [history, replacePresets],
  );

  const deleteCustomPreset = useCallback((id: string) => {
    replacePresets(customPresetsRef.current.filter(preset => preset.id !== id));
    history.detachPresets(new Set([id]));
    setMix(history.current);
  }, [history, replacePresets]);

  const exportCustomPresets = useCallback((): string => {
    return exportPresetsJson(customPresetsRef.current);
  }, []);

  const importCustomPresets = useCallback((raw: string): ImportCustomPresetsResult => {
    const parsed = importPresetsJson(raw);
    if (parsed.error) {
      return {
        count: 0,
        imported: 0,
        importedCount: 0,
        presets: [],
        error: parsed.error,
      };
    }

    const normalized = parsed.presets.map((preset, index) => {
      const safeId = CURATED_PRESET_IDS.has(preset.id)
        ? `custom-${preset.id}-${Date.now()}-${index}`
        : preset.id;
      return {
        ...preset,
        id: safeId,
        isCustom: true,
      };
    });

    const incomingIds = new Set(normalized.map(p => p.id));
    const keptExisting = customPresetsRef.current.filter(p => !incomingIds.has(p.id));
    replacePresets([...normalized, ...keptExisting]);
    history.detachPresets(incomingIds);
    setMix(history.current);

    return {
      count: normalized.length,
      imported: normalized.length,
      importedCount: normalized.length,
      presets: normalized,
    };
  }, [history, replacePresets]);

  const setFadeMultiplier = useCallback((multiplier: number) => {
    const clamped = Number.isFinite(multiplier) ? Math.max(0, Math.min(1, multiplier)) : 1;
    audioEngine.setFadeMultiplier(clamped);
  }, []);

  return {
    flushSave,
    launchMix,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    moveHistory,
    surpriseLabel,
    volumes,
    isPlaying,
    masterVolume,
    isMuted,
    warmth,
    activePresetId,
    activeMood,
    performanceMode,
    customPresets,
    activeSoundCount,
    togglePlay,
    setSoundVolume,
    toggleSound,
    setMasterVolume,
    toggleMute,
    setWarmth,
    setPerformanceMode,
    applyPreset,
    applySurpriseMix,
    resetMix,
    saveCustomPreset,
    deleteCustomPreset,
    exportCustomPresets,
    importCustomPresets,
    setFadeMultiplier,
  };
}
