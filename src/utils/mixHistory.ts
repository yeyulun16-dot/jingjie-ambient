import { SOUND_IDS } from '../data/sounds.ts';
import type { MixVolumes, SoundId, ThemeMood } from '../types/mixer';

// Playback, output level, mute and timer state are independent of mix edits.
export interface MixSnapshot {
  volumes: MixVolumes;
  warmth: number;
  activeMood: ThemeMood;
  activePresetId: string | null;
  surpriseLabel: string | null;
}

export type EditGroup = SoundId | 'warmth' | symbol;
export type HistoryDirection = 'undo' | 'redo';

const HISTORY_LIMIT = 50;
const MERGE_MS = 450;

function sameSound(a: MixSnapshot, b: MixSnapshot): boolean {
  return a.warmth === b.warmth && a.activeMood === b.activeMood &&
    (a.volumes === b.volumes || SOUND_IDS.every(id => a.volumes[id] === b.volumes[id]));
}

export class MixHistory {
  private past: MixSnapshot[] = [];
  private future: MixSnapshot[] = [];
  private lastGroup?: EditGroup;
  private lastTime = 0;
  current: MixSnapshot;

  constructor(initial: MixSnapshot) {
    this.current = initial;
  }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  edit(next: MixSnapshot, group?: EditGroup, now = performance.now()): boolean {
    if (this.current.activePresetId === next.activePresetId &&
        this.current.surpriseLabel === next.surpriseLabel && sameSound(this.current, next)) {
      return false;
    }
    // A pointer gesture owns a symbol until release. Wheel/key repeats use a short timeout.
    const merge = group !== undefined && this.lastGroup === group &&
      (typeof group === 'symbol' || now - this.lastTime <= MERGE_MS);
    if (!merge) {
      this.past.push(this.current);
      if (this.past.length > HISTORY_LIMIT) this.past.shift();
    }
    this.future.length = 0;
    this.lastTime = now;
    this.lastGroup = group;
    this.current = next;
    // Returning a fader to its starting point also restores the original scene label.
    if (merge && sameSound(this.past[this.past.length - 1], next)) {
      this.current = this.past.pop()!;
      this.lastGroup = undefined;
    }
    return true;
  }

  move(direction: HistoryDirection): boolean {
    const undo = direction === 'undo';
    const target = (undo ? this.past : this.future).pop();
    if (!target) return false;
    (undo ? this.future : this.past).push(this.current);
    this.lastGroup = undefined;
    this.current = target;
    return true;
  }

  // Saving a preset names the current mix without creating a separate undo step.
  markSaved(id: string, mood: ThemeMood) {
    this.current = { ...this.current, activePresetId: id, activeMood: mood, surpriseLabel: null };
    this.lastGroup = undefined;
  }

  detachPresets(ids: ReadonlySet<string>) {
    const detach = (mix: MixSnapshot) =>
      mix.activePresetId && ids.has(mix.activePresetId) ? { ...mix, activePresetId: null } : mix;
    this.current = detach(this.current);
    this.past = this.past.map(detach);
    this.future = this.future.map(detach);
  }
}
