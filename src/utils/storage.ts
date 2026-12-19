import { EMPTY_VOLUMES, SOUND_IDS } from '../data/sounds.ts';
import type {
  MixVolumes,
  PerformanceMode,
  ScenePreset,
  SoundId,
  ThemeMood,
} from '../types/mixer';

export const MIXER_STATE_KEY = 'jingjie_mixer_state_v1';
export const CUSTOM_PRESETS_KEY = 'jingjie_custom_presets_v1';

const DEFAULT_PERFORMANCE_MODE: PerformanceMode = 'eco';

const VALID_PERFORMANCE_MODES: ReadonlySet<PerformanceMode> = new Set<PerformanceMode>([
  'static',
  'eco',
  'smooth',
]);

const VALID_MOODS: ReadonlySet<ThemeMood> = new Set<ThemeMood>([
  'rainy',
  'fireside',
  'ocean',
  'cafe',
  'forest',
  'summer',
  'cosmos',
  'custom',
]);

const VALID_SOUND_IDS: ReadonlySet<string> = new Set<string>(SOUND_IDS);

export interface PersistedMixerState {
  volumes: MixVolumes;
  muted?: boolean;
  masterVolume: number;
  warmth: number;
  activePresetId: string | null;
  activeMood: ThemeMood;
  performanceMode?: PerformanceMode;
}

export type SavedMixerState = PersistedMixerState;

interface ExportPayload {
  version: 1;
  app: 'lumina-ambient-mixer';
  exportedAt: string;
  presets: ScenePreset[];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampPercent(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function isValidThemeMood(value: unknown): value is ThemeMood {
  return typeof value === 'string' && VALID_MOODS.has(value as ThemeMood);
}

export function sanitizePerformanceMode(value: unknown): PerformanceMode {
  if (typeof value === 'string' && VALID_PERFORMANCE_MODES.has(value as PerformanceMode)) {
    return value as PerformanceMode;
  }
  return DEFAULT_PERFORMANCE_MODE;
}

/**
 * Normalizes any persisted volume map (including legacy 12-sound localStorage snapshots)
 * to the complete 24-sound MixVolumes schema, defaulting missing tracks cleanly to 0.
 */
function sanitizeFullVolumes(input: unknown): MixVolumes {
  const result: MixVolumes = { ...EMPTY_VOLUMES };
  if (!isRecord(input)) return result;
  for (const id of SOUND_IDS) {
    const raw = input[id];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      result[id] = Math.max(0, Math.min(100, Math.round(raw)));
    }
  }
  return result;
}

function sanitizePartialVolumes(input: unknown): Partial<MixVolumes> {
  if (!isRecord(input)) return {};
  const result: Partial<MixVolumes> = {};
  for (const [key, raw] of Object.entries(input)) {
    if (!VALID_SOUND_IDS.has(key)) continue;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    const clamped = Math.max(0, Math.min(100, Math.round(raw)));
    if (clamped > 0) {
      result[key as SoundId] = clamped;
    }
  }
  return result;
}

export function sanitizeScenePreset(input: unknown, index: number): ScenePreset | null {
  if (!isRecord(input)) return null;

  const rawName = typeof input.name === 'string' ? input.name.trim() : '';
  if (!rawName) return null;

  const volumes = sanitizePartialVolumes(input.volumes);
  if (Object.keys(volumes).length === 0) return null;

  const rawId = typeof input.id === 'string' ? input.id.trim() : '';
  const id = rawId.length > 0 && rawId.length <= 80
    ? rawId
    : `custom-${Date.now()}-${index}`;

  const rawDescription = typeof input.description === 'string' ? input.description.trim() : '';
  const rawEmoji = typeof input.emoji === 'string' ? input.emoji.trim() : '';
  const mood: ThemeMood = isValidThemeMood(input.mood) ? input.mood : 'custom';

  const warmth =
    typeof input.warmth === 'number' && Number.isFinite(input.warmth)
      ? Math.max(0, Math.min(100, Math.round(input.warmth)))
      : undefined;

  const createdAt =
    typeof input.createdAt === 'number' && Number.isFinite(input.createdAt)
      ? input.createdAt
      : Date.now();

  const preset: ScenePreset = {
    id,
    name: rawName.slice(0, 40),
    description: rawDescription.slice(0, 120),
    emoji: rawEmoji ? Array.from(rawEmoji).slice(0, 4).join('') : '·',
    mood,
    volumes,
    isCustom: true,
    createdAt,
  };

  if (warmth !== undefined) {
    preset.warmth = warmth;
  }

  return preset;
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadMixerState(): PersistedMixerState | null {
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(MIXER_STATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;

    const volumes = sanitizeFullVolumes(parsed.volumes);
    const masterVolume = clampPercent(parsed.masterVolume, 80);
    const warmth = clampPercent(parsed.warmth, 65);
    const activePresetId =
      typeof parsed.activePresetId === 'string' && parsed.activePresetId.trim().length > 0
        ? parsed.activePresetId.trim()
        : null;
    const activeMood: ThemeMood = isValidThemeMood(parsed.activeMood)
      ? parsed.activeMood
      : 'rainy';
    const performanceMode: PerformanceMode = sanitizePerformanceMode(parsed.performanceMode);

    return {
      volumes,
      muted: parsed.muted === true,
      masterVolume,
      warmth,
      activePresetId,
      activeMood,
      performanceMode,
    };
  } catch {
    return null;
  }
}

export function saveMixerState(state: PersistedMixerState): void {
  const storage = getStorage();
  if (!storage) return;

  try {
    const payload: PersistedMixerState = {
      volumes: sanitizeFullVolumes(state.volumes),
      muted: state.muted === true,
      masterVolume: clampPercent(state.masterVolume, 80),
      warmth: clampPercent(state.warmth, 65),
      activePresetId: state.activePresetId,
      activeMood: isValidThemeMood(state.activeMood) ? state.activeMood : 'rainy',
      performanceMode: sanitizePerformanceMode(state.performanceMode),
    };
    storage.setItem(MIXER_STATE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors gracefully.
  }
}

export function loadCustomPresets(): ScenePreset[] {
  const storage = getStorage();
  if (!storage) return [];

  try {
    const raw = storage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid: ScenePreset[] = [];
    const seenIds = new Set<string>();
    parsed.forEach((item, index) => {
      const preset = sanitizeScenePreset(item, index);
      if (preset && !seenIds.has(preset.id)) {
        seenIds.add(preset.id);
        valid.push(preset);
      }
    });
    return valid;
  } catch {
    return [];
  }
}

export function saveCustomPresets(presets: ScenePreset[]): void {
  const storage = getStorage();
  if (!storage) return;

  try {
    const cleaned = presets
      .map((preset, index) => sanitizeScenePreset(preset, index))
      .filter((preset): preset is ScenePreset => preset !== null);
    storage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota / private mode errors gracefully.
  }
}

export function exportPresetsJson(presets: ScenePreset[]): string {
  const payload: ExportPayload = {
    version: 1,
    app: 'lumina-ambient-mixer',
    exportedAt: new Date().toISOString(),
    presets: presets.map((preset) => ({
      ...preset,
      isCustom: true,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function importPresetsJson(raw: string): { presets: ScenePreset[]; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { presets: [], error: '导入内容不能为空' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { presets: [], error: 'JSON 格式无效，请检查导入文件内容' };
  }

  let candidateList: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    candidateList = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.presets)) {
    candidateList = parsed.presets;
  }

  if (!candidateList) {
    return { presets: [], error: '数据结构不匹配，未找到预设数组' };
  }

  const valid: ScenePreset[] = [];
  const seenIds = new Set<string>();

  candidateList.forEach((item, index) => {
    const preset = sanitizeScenePreset(item, index);
    if (!preset) return;
    let uniqueId = preset.id;
    if (seenIds.has(uniqueId)) {
      uniqueId = `${preset.id}-${index}`;
    }
    seenIds.add(uniqueId);
    valid.push({ ...preset, id: uniqueId });
  });

  if (valid.length === 0) {
    return { presets: [], error: '未解析到有效的混音预设（需包含名称与至少一条有效音轨）' };
  }

  return { presets: valid };
}
