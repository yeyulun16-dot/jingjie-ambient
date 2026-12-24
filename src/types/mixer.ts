export type SoundId =
  | 'rain'
  | 'rainRoof'
  | 'thunder'
  | 'ocean'
  | 'stream'
  | 'wind'
  | 'fireplace'
  | 'birds'
  | 'crickets'
  | 'cafe'
  | 'train'
  | 'clock'
  | 'whiteNoise'
  | 'pinkNoise'
  | 'brownNoise'
  | 'greenNoise'
  | 'fan'
  | 'cabin'
  | 'keyboard'
  | 'vinyl'
  | 'spaceDrone'
  | 'windChime'
  | 'singingBowl'
  | 'alphaWave';

export type SoundCategory = 'nature' | 'atmosphere' | 'noise' | 'focus';

export interface SoundMeta {
  id: SoundId;
  name: string;
  subtitle: string;
  techTag: string;
  category: SoundCategory;
  icon: string;
  accentColor: string;
  defaultVolume: number;
}

export type MixVolumes = Record<SoundId, number>;

export type ThemeMood =
  | 'rainy'
  | 'fireside'
  | 'ocean'
  | 'cafe'
  | 'forest'
  | 'summer'
  | 'cosmos'
  | 'custom';

export interface ScenePreset {
  id: string;
  name: string;
  description: string;
  emoji: string;
  mood: ThemeMood;
  volumes: Partial<MixVolumes>;
  warmth?: number;
  isCustom?: boolean;
  createdAt?: number;
}

export type TimerMode = 'sleep' | 'pomodoro';
export type PomodoroPhase = 'focus' | 'break';

export type PerformanceMode = 'static' | 'eco' | 'smooth';
export type VisualStageMode = 'window' | 'hardware';

export interface TimerState {
  mode: TimerMode;
  isRunning: boolean;
  remainingSeconds: number;
  totalSeconds: number;
  sleepPresetMinutes: number;
  fadeOutSeconds: number;
  isFadingOut: boolean;
  pomodoroPhase: PomodoroPhase;
  focusMinutes: number;
  breakMinutes: number;
  completedSessions: number;
  chimeEnabled: boolean;
}
