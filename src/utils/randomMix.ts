import { EMPTY_VOLUMES } from '../data/sounds';
import type { MixVolumes, SoundId, ThemeMood } from '../types/mixer';

interface MoodFamily {
  mood: ThemeMood;
  labels: readonly string[];
  warmthRange: readonly [number, number];
  corePool: readonly SoundId[];
  companionPool: readonly SoundId[];
  accentPool: readonly SoundId[];
}

export interface SurpriseMixResult {
  volumes: MixVolumes;
  mood: ThemeMood;
  warmth: number;
  label: string;
}

const MOOD_FAMILIES: readonly MoodFamily[] = [
  {
    mood: 'rainy',
    labels: ['雨夜檐下静听', '微雨暖灯漫想', '夜雨窗台独处'],
    warmthRange: [52, 72],
    corePool: ['rain', 'rainRoof'],
    companionPool: ['thunder', 'fireplace', 'vinyl', 'brownNoise'],
    accentPool: ['clock', 'cafe', 'keyboard', 'windChime'],
  },
  {
    mood: 'fireside',
    labels: ['冬夜壁炉暖语', '炭火黑胶小憩', '松风伴火守夜'],
    warmthRange: [42, 60],
    corePool: ['fireplace'],
    companionPool: ['rain', 'rainRoof', 'wind', 'vinyl', 'brownNoise'],
    accentPool: ['clock', 'thunder', 'pinkNoise', 'singingBowl'],
  },
  {
    mood: 'ocean',
    labels: ['潮声暮色漫游', '海风轻拂之境', '听涛放空时刻'],
    warmthRange: [66, 84],
    corePool: ['ocean'],
    companionPool: ['wind', 'rain', 'pinkNoise', 'greenNoise'],
    accentPool: ['windChime', 'spaceDrone', 'singingBowl', 'birds'],
  },
  {
    mood: 'cafe',
    labels: ['街角雨后书桌', '黑胶咖啡慢时光', '午后灵感拾遗'],
    warmthRange: [62, 78],
    corePool: ['cafe', 'vinyl'],
    companionPool: ['rain', 'rainRoof', 'keyboard', 'fireplace'],
    accentPool: ['clock', 'brownNoise', 'pinkNoise', 'stream'],
  },
  {
    mood: 'forest',
    labels: ['晨雾林间幽径', '山涧清泉醒神', '薄雾松风晨读'],
    warmthRange: [68, 86],
    corePool: ['birds', 'stream'],
    companionPool: ['wind', 'greenNoise', 'rain'],
    accentPool: ['windChime', 'singingBowl', 'clock'],
  },
  {
    mood: 'summer',
    labels: ['夏夜庭院纳凉', '青石檐下虫语', '晚风轻铃入夜'],
    warmthRange: [58, 76],
    corePool: ['crickets'],
    companionPool: ['fan', 'windChime', 'wind', 'rainRoof'],
    accentPool: ['stream', 'greenNoise', 'clock', 'thunder'],
  },
  {
    mood: 'rainy',
    labels: ['夜雨慢车旅途', '铁轨微光随想', '穿过雾夜的列车'],
    warmthRange: [48, 66],
    corePool: ['train'],
    companionPool: ['rainRoof', 'rain', 'brownNoise', 'wind'],
    accentPool: ['vinyl', 'pinkNoise', 'thunder', 'alphaWave'],
  },
  {
    mood: 'custom',
    labels: ['纯净白噪屏蔽场', '频谱专注结界', '零干扰静谧心流'],
    warmthRange: [46, 68],
    corePool: ['greenNoise', 'brownNoise', 'whiteNoise', 'pinkNoise'],
    companionPool: ['fan', 'alphaWave', 'rain', 'stream'],
    accentPool: ['clock', 'keyboard', 'vinyl', 'wind'],
  },
  {
    mood: 'cosmos',
    labels: ['万米云端漫游', '平流层静谧客舱', '深夜巡航助眠舱'],
    warmthRange: [40, 58],
    corePool: ['cabin', 'fan'],
    companionPool: ['whiteNoise', 'brownNoise', 'greenNoise', 'pinkNoise'],
    accentPool: ['alphaWave', 'spaceDrone', 'rainRoof'],
  },
  {
    mood: 'cosmos',
    labels: ['颂钵深空冥想', '星尘泛音入梦', '静谧宇宙呼吸'],
    warmthRange: [36, 54],
    corePool: ['spaceDrone', 'singingBowl'],
    companionPool: ['pinkNoise', 'alphaWave', 'ocean', 'windChime'],
    accentPool: ['rain', 'stream', 'brownNoise', 'crickets'],
  },
];

let lastFamilyIndex = -1;

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickOne<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickUnique(pool: readonly SoundId[], exclude: ReadonlySet<SoundId>): SoundId | null {
  const candidates = pool.filter((id) => !exclude.has(id));
  if (candidates.length === 0) return null;
  return pickOne(candidates);
}

export function generateSurpriseMix(): SurpriseMixResult {
  let familyIndex = Math.floor(Math.random() * MOOD_FAMILIES.length);
  if (MOOD_FAMILIES.length > 1 && familyIndex === lastFamilyIndex) {
    familyIndex =
      (familyIndex + 1 + Math.floor(Math.random() * (MOOD_FAMILIES.length - 1))) %
      MOOD_FAMILIES.length;
  }
  lastFamilyIndex = familyIndex;

  const family = MOOD_FAMILIES[familyIndex];
  const volumes: MixVolumes = { ...EMPTY_VOLUMES };
  const chosen = new Set<SoundId>();

  // 1. Primary anchor track (54..72)
  const core = pickOne(family.corePool);
  chosen.add(core);
  volumes[core] = randomInt(54, 72);

  // 2. One or two harmonious companion layers (28..48)
  const companionCount = Math.random() < 0.5 ? 1 : 2;
  for (let i = 0; i < companionCount; i += 1) {
    const companion = pickUnique(family.companionPool, chosen);
    if (!companion) break;
    chosen.add(companion);
    volumes[companion] = randomInt(28, 48);
  }

  // 3. Subtle atmospheric accent layer (16..32), keeping total at 3..4 sounds
  const accent = pickUnique(family.accentPool, chosen);
  if (accent && chosen.size < 4) {
    chosen.add(accent);
    volumes[accent] = randomInt(16, 32);
  }

  // Fallback guarantee: always at least 3 distinct tracks
  if (chosen.size < 3) {
    const extra = pickUnique(family.companionPool, chosen);
    if (extra) {
      chosen.add(extra);
      volumes[extra] = randomInt(22, 36);
    }
  }

  const warmth = randomInt(family.warmthRange[0], family.warmthRange[1]);
  const label = pickOne(family.labels);

  return {
    volumes,
    mood: family.mood,
    warmth,
    label,
  };
}
