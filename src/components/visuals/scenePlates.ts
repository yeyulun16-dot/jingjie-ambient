import type { MixVolumes, ThemeMood } from '../../types/mixer';

export type ScenePlateKey =
  | 'rainy'
  | 'fireside'
  | 'ocean'
  | 'cafe'
  | 'forest'
  | 'summer'
  | 'cosmos'
  | 'flight';

const PLATE_URLS: Record<ScenePlateKey, string> = {
  rainy: '/scenes/rainy.jpg',
  fireside: '/scenes/fireside.jpg',
  ocean: '/scenes/ocean.jpg',
  cafe: '/scenes/cafe.jpg',
  forest: '/scenes/forest.jpg',
  summer: '/scenes/summer.jpg',
  cosmos: '/scenes/cosmos.jpg',
  flight: '/scenes/flight.jpg',
};

/**
 * Infers the most atmospheric built-in darkroom plate when mood === 'custom'.
 */
function inferCustomPlateKey(volumes: MixVolumes): ScenePlateKey {
  if ((volumes.cabin ?? 0) >= 40) return 'flight';

  const scores: Array<[ScenePlateKey, number]> = [
    ['fireside', (volumes.fireplace ?? 0) * 1.25],
    ['ocean', (volumes.ocean ?? 0) * 1.2],
    ['cafe', (volumes.cafe ?? 0) * 1.15 + (volumes.vinyl ?? 0) * 0.45 + (volumes.keyboard ?? 0) * 0.3],
    ['summer', (volumes.crickets ?? 0) * 1.2 + (volumes.windChime ?? 0) * 0.55],
    ['cosmos', (volumes.spaceDrone ?? 0) * 1.15 + (volumes.singingBowl ?? 0) * 0.5],
    ['forest', (volumes.birds ?? 0) * 1.0 + (volumes.stream ?? 0) * 0.85 + (volumes.wind ?? 0) * 0.65 + (volumes.greenNoise ?? 0) * 0.5],
    ['rainy', (volumes.rain ?? 0) * 1.05 + (volumes.rainRoof ?? 0) * 1.0 + (volumes.thunder ?? 0) * 0.7 + (volumes.train ?? 0) * 0.75],
  ];

  let bestKey: ScenePlateKey = 'rainy';
  let bestScore = 0;
  for (let i = 0; i < scores.length; i++) {
    if (scores[i][1] > bestScore) {
      bestScore = scores[i][1];
      bestKey = scores[i][0];
    }
  }
  return bestKey;
}

/**
 * Resolves the exact photographic plate URL for the active state.
 */
export function resolveScenePlateUrl(
  mood: ThemeMood,
  activePresetId: string | null | undefined,
  volumes: MixVolumes,
  customPhotoUrl: string | null | undefined,
): string {
  if (customPhotoUrl && customPhotoUrl.trim().length > 0) {
    return customPhotoUrl.trim();
  }
  if (activePresetId === 'midnight-flight' || (volumes.cabin ?? 0) >= 40) {
    return PLATE_URLS.flight;
  }
  if (mood === 'custom') {
    return PLATE_URLS[inferCustomPlateKey(volumes)];
  }
  return PLATE_URLS[mood] ?? PLATE_URLS.rainy;
}

export interface LoadedPlate {
  url: string;
  image: HTMLImageElement;
  aspect: number;
}

/**
 * Lightweight image cache for instant zero-stutter scene cross-dissolves.
 */
export class ScenePlateCache {
  private readonly loaded = new Map<string, LoadedPlate>();
  private readonly inflight = new Map<string, Promise<LoadedPlate | null>>();

  public getLoaded(url: string): LoadedPlate | null {
    return this.loaded.get(url) ?? null;
  }

  public load(url: string): Promise<LoadedPlate | null> {
    const existing = this.loaded.get(url);
    if (existing) return Promise.resolve(existing);

    const pending = this.inflight.get(url);
    if (pending) return pending;

    const promise = new Promise<LoadedPlate | null>((resolve) => {
      const img = new Image();
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = 'anonymous';
      }
      img.decoding = 'async';

      const finish = (ok: boolean) => {
        this.inflight.delete(url);
        if (ok && img.naturalWidth > 0 && img.naturalHeight > 0) {
          const entry: LoadedPlate = {
            url,
            image: img,
            aspect: img.naturalWidth / img.naturalHeight,
          };
          // Keep cache bounded when user tries multiple custom dataURLs
          if (this.loaded.size > 14) {
            for (const key of this.loaded.keys()) {
              if (!key.startsWith('/scenes/')) {
                this.loaded.delete(key);
                break;
              }
            }
          }
          this.loaded.set(url, entry);
          resolve(entry);
        } else {
          resolve(null);
        }
      };

      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      img.src = url;
    });

    this.inflight.set(url, promise);
    return promise;
  }
}
