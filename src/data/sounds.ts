import type { MixVolumes, SoundCategory, SoundId, SoundMeta } from '../types/mixer';

export const SOUND_CATEGORIES: { id: SoundCategory | 'all'; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'nature', label: '自然气象' },
  { id: 'atmosphere', label: '氛围场景' },
  { id: 'noise', label: '纯净白噪' },
  { id: 'focus', label: '书房静心' },
];

export const SOUNDS: SoundMeta[] = [
  // 自然气象 (nature, 6)
  {
    id: 'rain',
    name: '细雨檐声',
    subtitle: '绵密窗雨轻叩夜色玻璃',
    techTag: 'GLASS · RAIN',
    category: 'nature',
    icon: 'CloudRain',
    accentColor: '#7BA7CC',
    defaultVolume: 60,
  },
  {
    id: 'rainRoof',
    name: '篷顶雨声',
    subtitle: '温厚雨点轻敲木檐布篷',
    techTag: 'ROOF · RAIN',
    category: 'nature',
    icon: 'Umbrella',
    accentColor: '#6E93B5',
    defaultVolume: 54,
  },
  {
    id: 'thunder',
    name: '远山隐雷',
    subtitle: '低沉温润的远空闷雷回响',
    techTag: 'SUB · 90HZ',
    category: 'nature',
    icon: 'CloudLightning',
    accentColor: '#8C8EB8',
    defaultVolume: 42,
  },
  {
    id: 'ocean',
    name: '潮汐拍岸',
    subtitle: '舒缓悠长的暮海潮汐吐息',
    techTag: 'TIDE · 0.1HZ',
    category: 'nature',
    icon: 'Waves',
    accentColor: '#6AA6A8',
    defaultVolume: 58,
  },
  {
    id: 'stream',
    name: '山涧清溪',
    subtitle: '潺潺流淌的幽谷冷泉水声',
    techTag: 'BROOK · BP',
    category: 'nature',
    icon: 'Droplets',
    accentColor: '#6DA98E',
    defaultVolume: 52,
  },
  {
    id: 'wind',
    name: '松林微风',
    subtitle: '掠过针叶林梢的轻柔晚风',
    techTag: 'PINE · 420HZ',
    category: 'nature',
    icon: 'Wind',
    accentColor: '#8BB5A2',
    defaultVolume: 46,
  },

  // 氛围场景 (atmosphere, 6)
  {
    id: 'fireplace',
    name: '壁炉薪火',
    subtitle: '温暖噼啪的松木炭火燃响',
    techTag: 'HEARTH · EMBER',
    category: 'atmosphere',
    icon: 'Flame',
    accentColor: '#CF8A5B',
    defaultVolume: 56,
  },
  {
    id: 'birds',
    name: '晨林鸟鸣',
    subtitle: '薄雾疏林间的清脆林鸟轻啼',
    techTag: 'DAWN · CHIRP',
    category: 'atmosphere',
    icon: 'Bird',
    accentColor: '#9BB57E',
    defaultVolume: 44,
  },
  {
    id: 'crickets',
    name: '夏夜虫鸣',
    subtitle: '夏末庭院里悠扬起伏的虫唱',
    techTag: 'NIGHT · 4.2K',
    category: 'atmosphere',
    icon: 'Bug',
    accentColor: '#7CA882',
    defaultVolume: 48,
  },
  {
    id: 'cafe',
    name: '街角咖啡',
    subtitle: '暖灯下的朦胧私语与轻柔杯盏',
    techTag: 'ROOM · WARM',
    category: 'atmosphere',
    icon: 'Coffee',
    accentColor: '#BD966D',
    defaultVolume: 52,
  },
  {
    id: 'train',
    name: '夜行列车',
    subtitle: '穿过夜色的铁轨律动摇篮曲',
    techTag: 'RAIL · CADENCE',
    category: 'atmosphere',
    icon: 'TrainFront',
    accentColor: '#C79B5E',
    defaultVolume: 55,
  },
  {
    id: 'clock',
    name: '书房挂钟',
    subtitle: '老式胡桃木机械钟摆的从容滴答',
    techTag: 'PENDULUM · 1HZ',
    category: 'atmosphere',
    icon: 'Clock',
    accentColor: '#C2A67D',
    defaultVolume: 38,
  },

  // 纯净白噪 (noise, 6)
  {
    id: 'whiteNoise',
    name: '纯净白噪',
    subtitle: '柔和修饰的全频段丝绒听觉幕布',
    techTag: 'WHITE · 12K',
    category: 'noise',
    icon: 'AudioLines',
    accentColor: '#D4CFC4',
    defaultVolume: 42,
  },
  {
    id: 'pinkNoise',
    name: '丝绒粉噪',
    subtitle: '每倍频程均衡衰减的柔润护耳粉噪',
    techTag: 'PINK · -3DB',
    category: 'noise',
    icon: 'Sparkles',
    accentColor: '#C793A2',
    defaultVolume: 48,
  },
  {
    id: 'brownNoise',
    name: '深邃棕噪',
    subtitle: '浑厚沉稳的低频瀑布感，屏蔽纷扰',
    techTag: 'BROWN · LP',
    category: 'noise',
    icon: 'Radio',
    accentColor: '#B89270',
    defaultVolume: 56,
  },
  {
    id: 'greenNoise',
    name: '自然绿噪',
    subtitle: '聚焦中频的自然森林频谱，久听不倦',
    techTag: 'GREEN · 500HZ',
    category: 'noise',
    icon: 'Trees',
    accentColor: '#74A88B',
    defaultVolume: 54,
  },
  {
    id: 'fan',
    name: '柔风电扇',
    subtitle: '平稳柔和的卧室微风与低沉扇叶声',
    techTag: 'AIRFLOW · FAN',
    category: 'noise',
    icon: 'Fan',
    accentColor: '#8FA8B8',
    defaultVolume: 48,
  },
  {
    id: 'cabin',
    name: '巡航机舱',
    subtitle: '万米高空恒压客舱的包裹式安心低鸣',
    techTag: 'CABIN · 35KFT',
    category: 'noise',
    icon: 'Plane',
    accentColor: '#8C99B8',
    defaultVolume: 58,
  },

  // 书房静心 (focus, 6)
  {
    id: 'keyboard',
    name: '木质键盘',
    subtitle: '克制温润的胡桃木客制化机械轻敲',
    techTag: 'TACTILE · THOCK',
    category: 'focus',
    icon: 'Keyboard',
    accentColor: '#9DA7B3',
    defaultVolume: 44,
  },
  {
    id: 'vinyl',
    name: '黑胶底纹',
    subtitle: '黑胶唱针轻落沟槽的复古微尘暖噪',
    techTag: 'VINYL · 33RPM',
    category: 'focus',
    icon: 'Disc3',
    accentColor: '#BA8F69',
    defaultVolume: 42,
  },
  {
    id: 'spaceDrone',
    name: '星际余韵',
    subtitle: '缓缓呼吸的深空和弦泛音冥想声场',
    techTag: 'DRONE · C2',
    category: 'focus',
    icon: 'Orbit',
    accentColor: '#988EC4',
    defaultVolume: 50,
  },
  {
    id: 'windChime',
    name: '檐下风铃',
    subtitle: '微风轻拂铜竹风铃的稀疏五声余韵',
    techTag: 'CHIME · PENT',
    category: 'focus',
    icon: 'Bell',
    accentColor: '#CFB884',
    defaultVolume: 40,
  },
  {
    id: 'singingBowl',
    name: '静心颂钵',
    subtitle: '喜马拉雅铜钵悠长澄澈的泛音共振',
    techTag: 'BOWL · 174HZ',
    category: 'focus',
    icon: 'CircleDot',
    accentColor: '#D4A76A',
    defaultVolume: 42,
  },
  {
    id: 'alphaWave',
    name: '轻柔α波',
    subtitle: '10Hz 舒缓双耳节拍，轻柔引导心流状态',
    techTag: 'ALPHA · 10HZ',
    category: 'focus',
    icon: 'Activity',
    accentColor: '#87A2C9',
    defaultVolume: 40,
  },
];

export const SOUND_IDS: readonly SoundId[] = SOUNDS.map((sound) => sound.id);

export const SOUND_MAP: Record<SoundId, SoundMeta> = SOUNDS.reduce(
  (acc, sound) => {
    acc[sound.id] = sound;
    return acc;
  },
  {} as Record<SoundId, SoundMeta>,
);

export const EMPTY_VOLUMES: MixVolumes = {
  rain: 0,
  rainRoof: 0,
  thunder: 0,
  ocean: 0,
  stream: 0,
  wind: 0,
  fireplace: 0,
  birds: 0,
  crickets: 0,
  cafe: 0,
  train: 0,
  clock: 0,
  whiteNoise: 0,
  pinkNoise: 0,
  brownNoise: 0,
  greenNoise: 0,
  fan: 0,
  cabin: 0,
  keyboard: 0,
  vinyl: 0,
  spaceDrone: 0,
  windChime: 0,
  singingBowl: 0,
  alphaWave: 0,
};

export function createMixVolumes(partial?: Partial<MixVolumes>): MixVolumes {
  const next: MixVolumes = { ...EMPTY_VOLUMES };
  if (!partial) return next;
  for (const id of SOUND_IDS) {
    const raw = partial[id];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      next[id] = Math.max(0, Math.min(100, Math.round(raw)));
    }
  }
  return next;
}
