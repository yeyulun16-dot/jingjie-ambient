import { SOUND_IDS } from '../data/sounds.ts';
import type { MixVolumes, SoundId, ThemeMood } from '../types/mixer';

// Each cue balances the foreground, distant details and a steadier background.
type Cue = [name: string, foreground: number, detail: number, bed: number];
export type EvolutionProfile = ThemeMood | 'rail' | 'cruise' | 'flow';

export function chooseProfile(mood: ThemeMood, volumes: MixVolumes): EvolutionProfile {
  if (volumes.train > 0 && mood === 'rainy') return 'rail';
  if (volumes.cabin > 0 && mood === 'cosmos') return 'cruise';
  if (mood === 'forest' && volumes.alphaWave > 0) return 'flow';
  return mood;
}

const scores: Record<EvolutionProfile, Cue[]> = {
  rail: [
    ['驶离站台', .62, .47, .88], ['穿过雨幕', .99, .78, .76],
    ['平稳巡行', .69, .5, .98], ['夜色渐深', .44, .36, .82],
  ],
  cruise: [
    ['穿过云层', .75, .62, .87], ['高空巡航', .94, .74, .98],
    ['长夜微光', .65, .47, .81], ['云海舒展', .86, .63, .94],
  ],
  flow: [
    ['渐入专注', .84, .95, .96], ['心流舒展', .98, .68, .91],
    ['沉静思考', .86, .44, .98], ['舒缓呼吸', .75, .73, .85],
  ],
  rainy: [
    ['雨丝渐疏', .54, .12, .98], ['细雨连绵', .78, .34, .88],
    ['雨幕渐密', 1, .68, .78], ['远雷滚动', .91, 1, .74], ['雨歇檐滴', .46, .17, .95],
  ],
  fireside: [
    ['余烬微光', .65, .7, .95], ['窗外风起', .78, 1, .87],
    ['炉火正旺', 1, .52, .81], ['风声渐远', .89, .32, .98],
  ],
  ocean: [
    ['海风渐起', .55, 1, .91], ['潮水涌来', 1, .65, .97],
    ['浪花散开', .78, .86, .85], ['退潮', .46, .5, .95],
  ],
  cafe: [
    ['窗边细雨', .66, 1, .94], ['人声渐近', .96, .58, .82],
    ['夜读片刻', .58, .74, 1], ['街灯将熄', .45, .56, .83],
  ],
  forest: [
    ['林间晨雾', .66, .38, .94], ['清风穿林', .89, .72, .88],
    ['晨光渐盛', 1, 1, .98], ['幽谷渐静', .76, .52, .81],
  ],
  summer: [
    ['晚风轻拂', .68, .92, .88], ['虫鸣起伏', 1, .56, .98],
    ['夜雨微凉', .52, 1, .78], ['庭院渐静', .76, .36, .94],
  ],
  cosmos: [
    ['缓慢升空', .7, .49, .85], ['星云舒展', 1, .83, .98],
    ['星河回响', .79, 1, .87], ['沉入静夜', .55, .38, .82],
  ],
  custom: [
    ['渐入', .7, .53, .96], ['舒展', 1, .75, .85],
    ['回响', .75, 1, .99], ['渐静', .55, .46, .81],
  ],
};

function lane(id: SoundId, mood: EvolutionProfile): 1 | 2 | 3 {
  if (id === 'rain' || id === 'rainRoof') return mood === 'cafe' || mood === 'summer' ? 2 : 1;
  if (id === 'fireplace') return mood === 'rainy' ? 3 : 1;
  if (['thunder', 'wind', 'birds', 'windChime', 'singingBowl', 'keyboard', 'clock'].includes(id)) return 2;
  if (['train', 'vinyl', 'cabin', 'fan', 'alphaWave', 'brownNoise', 'pinkNoise', 'whiteNoise'].includes(id)) return 3;
  return 1;
}

export function nextCue(mood: EvolutionProfile, previous: number, random = Math.random) {
  const score = scores[mood];
  // Vary the route, duration and individual tracks without exceeding a user's faders.
  const index = previous < 0 ? 0 : (previous + (random() < .2 ? 2 : 1)) % score.length;
  const cue = score[index];
  const levels = {} as MixVolumes;
  for (const id of SOUND_IDS) levels[id] = cue[lane(id, mood)] * (.93 + random() * .07);
  return { index, name: cue[0], levels, seconds: (previous < 0 ? 12 : 22) + random() * 22 };
}

export function interpolate(from: MixVolumes, to: MixVolumes, progress: number) {
  const t = Math.max(0, Math.min(1, progress));
  const blend = t * t * (3 - 2 * t);
  const result = {} as MixVolumes;
  for (const id of SOUND_IDS) result[id] = from[id] + (to[id] - from[id]) * blend;
  return result;
}
