import { SOUND_IDS } from '../data/sounds.ts';
import { CURATED_PRESETS } from '../data/presets.ts';
import type { ScenePreset, TimerMode, TimerState } from '../types/mixer';
import { dayKey, type FocusDays } from './focusLog.ts';
import {
  CUSTOM_PRESETS_KEY, MIXER_STATE_KEY, isRecord, isValidThemeMood, sanitizeScenePreset,
  type PersistedMixerState,
} from './storage.ts';

export const FOCUS_KEY = 'jingjie_focus_v1';
export const EVOLUTION_KEY = 'jingjie_evolution_v1';
export const TIMER_KEY = 'jingjie_timer_v1';
export const PLANS_KEY = 'jingjie_plans_v1';
export const MINI_KEY = 'jingjie_mini_v1';

export interface TimerPreferences {
  mode: TimerMode;
  focusMinutes: number;
  breakMinutes: number;
  sleepPresetMinutes: number;
  chimeEnabled: boolean;
  smartPause: boolean;
}

export const defaultTimer: TimerPreferences = {
  mode: 'sleep', focusMinutes: 25, breakMinutes: 5, sleepPresetMinutes: 30,
  chimeEnabled: true, smartPause: true,
};

export function preferencesOf(timer: TimerState, smartPause: boolean): TimerPreferences {
  const { mode, focusMinutes, breakMinutes, sleepPresetMinutes, chimeEnabled } = timer;
  return { mode, focusMinutes, breakMinutes, sleepPresetMinutes, chimeEnabled, smartPause };
}

export interface MiniPreferences {
  pinned: boolean;
  snap: boolean;
  fade: boolean;
  position: { x: number; y: number } | null;
}
export const defaultMini: MiniPreferences = { pinned: true, snap: true, fade: true, position: null };

export type ViewMode = 'main' | 'zen' | 'mini' | 'tray';
export interface Plan {
  name: string;
  scene: string;
  task: string;
  mix: PersistedMixerState;
  muted: boolean;
  timer: TimerPreferences;
  evolution: boolean;
  view: ViewMode;
}

export interface Workspace {
  mix: PersistedMixerState;
  presets: ScenePreset[];
  days: FocusDays;
  plans: Plan[];
  timer: TimerPreferences;
  mini: MiniPreferences;
  evolution: boolean;
}

function integer(n: unknown, min: number, max: number) {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
}
function label(v: unknown, max: number) {
  return typeof v === 'string' && v.length <= max;
}
export function validTimer(v: unknown): v is TimerPreferences {
  return isRecord(v) && (v.mode === 'sleep' || v.mode === 'pomodoro') &&
    integer(v.focusMinutes, 1, 120) && integer(v.breakMinutes, 1, 60) &&
    integer(v.sleepPresetMinutes, 1, 240) && typeof v.chimeEnabled === 'boolean' &&
    typeof v.smartPause === 'boolean';
}
export function validMini(v: unknown): v is MiniPreferences {
  return isRecord(v) && typeof v.pinned === 'boolean' && typeof v.snap === 'boolean' &&
    typeof v.fade === 'boolean' && (v.position === null || (isRecord(v.position) &&
      integer(v.position.x, -100000, 100000) && integer(v.position.y, -100000, 100000)));
}
function validMix(v: unknown): v is PersistedMixerState {
  if (!isRecord(v) || !isRecord(v.volumes)) return false;
  const values = v.volumes;
  return (v.muted === undefined || typeof v.muted === 'boolean') &&
    isValidThemeMood(v.activeMood) && integer(v.masterVolume, 0, 100) &&
    integer(v.warmth, 0, 100) && (v.activePresetId === null || label(v.activePresetId, 128)) &&
    Object.keys(values).length === SOUND_IDS.length && SOUND_IDS.every(id => integer(values[id], 0, 100));
}

export function validPlans(v: unknown): v is Plan[] {
  return Array.isArray(v) && v.every(p => isRecord(p) && label(p.name, 24) && String(p.name).trim() &&
    label(p.task, 60) && label(p.scene, 80) && validMix(p.mix) && validTimer(p.timer) &&
    typeof p.evolution === 'boolean' && typeof p.muted === 'boolean' &&
    ['main', 'zen', 'mini', 'tray'].includes(String(p.view)) && typeof p.view === 'string') &&
    new Set(v.map(p => p.name)).size === v.length;
}
export function loadValue<T>(key: string, valid: (value: unknown) => value is T, fallback: T): T {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (valid(parsed)) return parsed;
  } catch { /* Storage may be disabled. */ }
  return fallback;
}

function validDays(days: unknown): days is FocusDays {
  return isRecord(days) && Object.entries(days).every(([date, rows]) =>
    /^\d{4}-\d\d-\d\d$/.test(date) && dayKey(new Date(date + 'T12:00:00')) === date &&
    Array.isArray(rows) && rows.every(row => isRecord(row) && label(row.task, 60) &&
      integer(row.ms, 0, Number.MAX_SAFE_INTEGER) && integer(row.rounds, 0, Number.MAX_SAFE_INTEGER)));
}

export function serializeWorkspace(data: Workspace) {
  return JSON.stringify({ app: 'jingjie-workspace', version: 1, exportedAt: new Date().toISOString(), data });
}

export function parseWorkspace(raw: string): { exportedAt: string; data: Workspace } {
  const file = JSON.parse(raw);
  if (!isRecord(file) || file.app !== 'jingjie-workspace' || file.version !== 1 ||
      typeof file.exportedAt !== 'string' || !Number.isFinite(Date.parse(file.exportedAt)) ||
      !isRecord(file.data)) throw Error('无法识别完整备份');
  const d = file.data;
  if (!validMix(d.mix) || !['eco', 'static', 'smooth'].includes(d.mix.performanceMode ?? '') ||
      !validPlans(d.plans) || !validDays(d.days) || !validTimer(d.timer) || !validMini(d.mini) ||
      typeof d.evolution !== 'boolean' || !Array.isArray(d.presets)) throw Error('备份内容不完整');
  const ids = new Set(CURATED_PRESETS.map(p => p.id));
  const presets = d.presets.map((item, i) => {
    const preset = sanitizeScenePreset(item, i);
    if (!preset || preset.id !== item.id || ids.has(preset.id) || !isValidThemeMood(item.mood) ||
        item.name !== preset.name || !label(item.description, 120) ||
        (item.warmth !== undefined && !integer(item.warmth, 0, 100)) ||
        !isRecord(item.volumes) || Object.entries(item.volumes).some(([id, n]) =>
          !SOUND_IDS.some(key => key === id) || !integer(n, 0, 100))) throw Error('场景数据损坏');
    ids.add(preset.id);
    return preset;
  });
  return { exportedAt: file.exportedAt, data: {
    presets, mix: d.mix, timer: d.timer, mini: d.mini, days: d.days, plans: d.plans, evolution: d.evolution,
  } };
}

// Restore only known application keys. Shrinking writes go first to leave room for larger records.
export function restoreWorkspace(storage: Storage, data: Workspace) {
  const entries: [string, string][] = [
    [MIXER_STATE_KEY, JSON.stringify(data.mix)], [CUSTOM_PRESETS_KEY, JSON.stringify(data.presets)],
    [FOCUS_KEY, JSON.stringify(data.days)], [PLANS_KEY, JSON.stringify(data.plans)],
    [TIMER_KEY, JSON.stringify(data.timer)], [MINI_KEY, JSON.stringify(data.mini)],
    [EVOLUTION_KEY, data.evolution ? 'on' : 'off'],
  ];
  const changes = entries.map(([key, value]) => {
    const old = storage.getItem(key);
    return { key, value, old, delta: value.length - (old?.length ?? 0) };
  }).sort((a, b) => a.delta - b.delta);
  let written = 0;
  try {
    for (const { key, value } of changes) {
      storage.setItem(key, value);
      written++;
    }
  } catch (error) {
    for (const { key, old } of changes.slice(0, written).reverse()) {
      if (old === null) storage.removeItem(key);
      else storage.setItem(key, old);
    }
    throw error;
  }
}
