import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../audio';
import { CURATED_PRESETS } from '../data/presets';
import { createMixVolumes, EMPTY_VOLUMES, SOUND_IDS, SOUND_MAP } from '../data/sounds';
import type {
  MixVolumes,
  PerformanceMode,
  ScenePreset,
  SoundId,
  ThemeMood,
} from '../types/mixer';
import { generateSurpriseMix, type SurpriseMixResult } from '../utils/randomMix';
import {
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
  setSoundVolume: (id: SoundId, volume: number) => void;
  toggleSound: (id: SoundId) => void;
  setMasterVolume: (volume: number) => void;
  toggleMute: () => void;
  setWarmth: (warmth: number) => void;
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

  if (saved && hasAnyActiveSound(saved.volumes)) {
    return {
      ...saved,
      performanceMode,
    };
  }

  return {
    volumes: createMixVolumes(defaultPreset.volumes),
    masterVolume: saved?.masterVolume ?? 80,
    warmth: defaultPreset.warmth ?? 65,
    activePresetId: defaultPreset.id,
    activeMood: defaultPreset.mood,
    performanceMode,
  };
}

export function useMixerState(): UseMixerStateReturn {
  const [initialState] = useState(buildInitialState);

  const [volumes, setVolumes] = useState<MixVolumes>(initialState.volumes);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [masterVolume, setMasterVolumeState] = useState<number>(initialState.masterVolume);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [warmth, setWarmthState] = useState<number>(initialState.warmth);
  const [activePresetId, setActivePresetId] = useState<string | null>(initialState.activePresetId);
  const [activeMood, setActiveMood] = useState<ThemeMood>(initialState.activeMood);
  const [performanceMode, setPerformanceModeState] = useState<PerformanceMode>(
    initialState.performanceMode,
  );
  const [customPresets, setCustomPresets] = useState<ScenePreset[]>(() => loadCustomPresets());

  const volumesRef = useRef<MixVolumes>(volumes);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const masterVolumeRef = useRef<number>(masterVolume);
  const isMutedRef = useRef<boolean>(isMuted);
  const warmthRef = useRef<number>(warmth);
  const activeMoodRef = useRef<ThemeMood>(activeMood);
  const customPresetsRef = useRef<ScenePreset[]>(customPresets);
  const hasInteractedRef = useRef<boolean>(false);

  const lastNonZeroVolumesRef = useRef<Partial<Record<SoundId, number>>>(
    extractActiveVolumes(initialState.volumes),
  );

  volumesRef.current = volumes;
  isPlayingRef.current = isPlaying;
  masterVolumeRef.current = masterVolume;
  isMutedRef.current = isMuted;
  warmthRef.current = warmth;
  activeMoodRef.current = activeMood;
  customPresetsRef.current = customPresets;

  const activeSoundCount = useMemo(
    () => SOUND_IDS.reduce((count, id) => (volumes[id] > 0 ? count + 1 : count), 0),
    [volumes],
  );

  // Keep master scalar parameters synced with the audio engine.
  useEffect(() => {
    audioEngine.setMasterVolume(masterVolume);
  }, [masterVolume]);

  useEffect(() => {
    audioEngine.setMasterMuted(isMuted);
  }, [isMuted]);

  useEffect(() => {
    audioEngine.setWarmth(warmth);
  }, [warmth]);

  // Persist mixer state safely to localStorage.
  useEffect(() => {
    saveMixerState({
      volumes,
      masterVolume,
      warmth,
      activePresetId,
      activeMood,
      performanceMode,
    });
  }, [volumes, masterVolume, warmth, activePresetId, activeMood, performanceMode]);

  // Persist custom presets safely to localStorage.
  useEffect(() => {
    saveCustomPresets(customPresets);
  }, [customPresets]);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      void audioEngine.setMasterPlaying(false);
      return;
    }

    hasInteractedRef.current = true;
    let nextVolumes = volumesRef.current;
    let nextWarmth = warmthRef.current;

    // Never allow Play to stay silent when all channels are 0.
    if (!hasAnyActiveSound(nextVolumes)) {
      const fallbackPreset = CURATED_PRESETS[0];
      nextVolumes = createMixVolumes(fallbackPreset.volumes);
      nextWarmth = fallbackPreset.warmth ?? 65;

      for (const id of SOUND_IDS) {
        if (nextVolumes[id] > 0) {
          lastNonZeroVolumesRef.current[id] = nextVolumes[id];
        }
      }

      volumesRef.current = nextVolumes;
      warmthRef.current = nextWarmth;
      activeMoodRef.current = fallbackPreset.mood;

      setVolumes(nextVolumes);
      setWarmthState(nextWarmth);
      setActivePresetId(fallbackPreset.id);
      setActiveMood(fallbackPreset.mood);
    }

    isPlayingRef.current = true;
    setIsPlaying(true);

    audioEngine.setMasterVolume(masterVolumeRef.current);
    audioEngine.setMasterMuted(isMutedRef.current);
    audioEngine.setWarmth(nextWarmth);
    audioEngine.setFadeMultiplier(1);
    void audioEngine.applyMix(nextVolumes, true);
  }, []);

  const setSoundVolume = useCallback((id: SoundId, volume: number) => {
    const clamped = clampPercent(volume);
    if (clamped > 0) {
      lastNonZeroVolumesRef.current[id] = clamped;
    }

    const nextVolumes: MixVolumes = {
      ...volumesRef.current,
      [id]: clamped,
    };

    volumesRef.current = nextVolumes;
    setVolumes(nextVolumes);
    setActivePresetId(null);

    if (hasInteractedRef.current || isPlayingRef.current) {
      audioEngine.setSoundVolume(id, clamped);
    }
  }, []);

  const toggleSound = useCallback((id: SoundId) => {
    const current = volumesRef.current[id];
    let nextVol: number;

    if (current > 0) {
      lastNonZeroVolumesRef.current[id] = current;
      nextVol = 0;
    } else {
      const restored = lastNonZeroVolumesRef.current[id];
      nextVol = restored && restored > 0 ? restored : SOUND_MAP[id].defaultVolume;
      lastNonZeroVolumesRef.current[id] = nextVol;
    }

    const nextVolumes: MixVolumes = {
      ...volumesRef.current,
      [id]: nextVol,
    };

    volumesRef.current = nextVolumes;
    setVolumes(nextVolumes);
    setActivePresetId(null);

    if (hasInteractedRef.current || isPlayingRef.current) {
      audioEngine.setSoundVolume(id, nextVol);
    }
  }, []);

  const setMasterVolume = useCallback((volume: number) => {
    const clamped = clampPercent(volume);
    masterVolumeRef.current = clamped;
    setMasterVolumeState(clamped);
    audioEngine.setMasterVolume(clamped);

    if (clamped > 0 && isMutedRef.current) {
      isMutedRef.current = false;
      setIsMuted(false);
      audioEngine.setMasterMuted(false);
    }
  }, []);

  const toggleMute = useCallback(() => {
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    setIsMuted(next);
    audioEngine.setMasterMuted(next);
  }, []);

  const setWarmth = useCallback((value: number) => {
    const clamped = clampPercent(value);
    warmthRef.current = clamped;
    setWarmthState(clamped);
    audioEngine.setWarmth(clamped);
  }, []);

  const setPerformanceMode = useCallback((mode: PerformanceMode) => {
    setPerformanceModeState(sanitizePerformanceMode(mode));
  }, []);

  const applyPreset = useCallback((preset: ScenePreset, autoPlay = true) => {
    const nextVolumes = createMixVolumes(preset.volumes);
    for (const id of SOUND_IDS) {
      if (nextVolumes[id] > 0) {
        lastNonZeroVolumesRef.current[id] = nextVolumes[id];
      }
    }

    let nextWarmth = warmthRef.current;
    if (typeof preset.warmth === 'number' && Number.isFinite(preset.warmth)) {
      nextWarmth = clampPercent(preset.warmth);
      warmthRef.current = nextWarmth;
      setWarmthState(nextWarmth);
      audioEngine.setWarmth(nextWarmth);
    }

    volumesRef.current = nextVolumes;
    activeMoodRef.current = preset.mood;

    setVolumes(nextVolumes);
    setActivePresetId(preset.id);
    setActiveMood(preset.mood);

    const shouldPlay = autoPlay ? true : isPlayingRef.current;
    if (shouldPlay) {
      hasInteractedRef.current = true;
      isPlayingRef.current = true;
      setIsPlaying(true);

      audioEngine.setMasterVolume(masterVolumeRef.current);
      audioEngine.setMasterMuted(isMutedRef.current);
      audioEngine.setWarmth(nextWarmth);
      audioEngine.setFadeMultiplier(1);
      void audioEngine.applyMix(nextVolumes, true);
    } else if (hasInteractedRef.current) {
      void audioEngine.applyMix(nextVolumes, false);
    }
  }, []);

  const applySurpriseMix = useCallback((): SurpriseMixResult => {
    const result = generateSurpriseMix();
    for (const id of SOUND_IDS) {
      if (result.volumes[id] > 0) {
        lastNonZeroVolumesRef.current[id] = result.volumes[id];
      }
    }

    hasInteractedRef.current = true;
    volumesRef.current = result.volumes;
    warmthRef.current = result.warmth;
    activeMoodRef.current = result.mood;
    isPlayingRef.current = true;

    setVolumes(result.volumes);
    setWarmthState(result.warmth);
    setActivePresetId(null);
    setActiveMood(result.mood);
    setIsPlaying(true);

    audioEngine.setMasterVolume(masterVolumeRef.current);
    audioEngine.setMasterMuted(isMutedRef.current);
    audioEngine.setWarmth(result.warmth);
    audioEngine.setFadeMultiplier(1);
    void audioEngine.applyMix(result.volumes, true);

    return result;
  }, []);

  const resetMix = useCallback(() => {
    const empty: MixVolumes = { ...EMPTY_VOLUMES };
    volumesRef.current = empty;
    isPlayingRef.current = false;

    setVolumes(empty);
    setActivePresetId(null);
    setIsPlaying(false);

    if (hasInteractedRef.current) {
      void audioEngine.applyMix(empty, false);
    }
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
      const mood: ThemeMood = input.mood ?? activeMoodRef.current;

      const newPreset: ScenePreset = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: trimmedName.slice(0, 40),
        description: trimmedDescription.slice(0, 120),
        emoji: Array.from(trimmedEmoji).slice(0, 4).join(''),
        mood,
        volumes: extractActiveVolumes(volumesRef.current),
        warmth: warmthRef.current,
        isCustom: true,
        createdAt: Date.now(),
      };

      setCustomPresets((prev) => {
        const next = [newPreset, ...prev];
        customPresetsRef.current = next;
        return next;
      });
      setActivePresetId(newPreset.id);
      if (input.mood) {
        activeMoodRef.current = mood;
        setActiveMood(mood);
      }

      return newPreset;
    },
    [],
  );

  const deleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => {
      const next = prev.filter((preset) => preset.id !== id);
      customPresetsRef.current = next;
      return next;
    });
    setActivePresetId((prevId) => (prevId === id ? null : prevId));
  }, []);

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

    setCustomPresets((prev) => {
      const incomingIds = new Set(normalized.map((p) => p.id));
      const keptExisting = prev.filter((p) => !incomingIds.has(p.id));
      const merged = [...normalized, ...keptExisting];
      customPresetsRef.current = merged;
      return merged;
    });

    return {
      count: normalized.length,
      imported: normalized.length,
      importedCount: normalized.length,
      presets: normalized,
    };
  }, []);

  const setFadeMultiplier = useCallback((multiplier: number) => {
    const clamped = Number.isFinite(multiplier) ? Math.max(0, Math.min(1, multiplier)) : 1;
    audioEngine.setFadeMultiplier(clamped);
  }, []);

  return {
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
