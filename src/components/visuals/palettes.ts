import type { MixVolumes, ThemeMood } from '../../types/mixer';

export type RGB = [number, number, number];

export interface MoodAtmosphere {
  zenith: RGB;
  midSky: RGB;
  horizon: RGB;
  ground: RGB;
  mist: RGB;
  accentWarm: RGB;
  accentCool: RGB;
  ridgeFar: RGB;
  ridgeMid: RGB;
  ridgeNear: RGB;
  /** 0..1 strength of soft telephoto rainy nocturnal city skyline */
  skylineStrength: number;
  /** 0..1 strength of serrated evergreen cedar/pine ridges */
  evergreenStrength: number;
  /** 0..1 strength of distant coastal headland silhouette */
  headlandStrength: number;
  /** 0..1 strength of dark subtle horizon framing */
  ridgeStrength: number;
  /** 0..1 subtle off-center lunar / skylight halo presence */
  skylightStrength: number;
  /** 0..1 explicit photographic nocturnal moon disc visibility */
  moonDiscStrength: number;
  /** Normalized skylight / moon source position [x, y] */
  skylightPos: [number, number];
  /** 0..1 depth of subtle medium-format lens edge vignette */
  vignetteStrength: number;
  /** 0..1 ambient distant warm bokeh presence even before cafe track */
  distantWindowBokeh: number;
  /** 0..1 ambient fog bank density */
  fogDensity: number;
  /** 0..1 ambient deep-field star presence (enhanced further by spaceDrone) */
  ambientStars: number;
  /** 0..1 ambient summer firefly & warm garden lantern mist presence */
  summerLanternStrength: number;
}

const BASE_PALETTES: Record<ThemeMood, MoodAtmosphere> = {
  rainy: {
    zenith: [10, 13, 19],        // #0A0D13 deep wet slate
    midSky: [15, 20, 28],        // #0F141C
    horizon: [26, 33, 44],       // #1A212C wet cool silver-slate city mist
    ground: [10, 13, 18],        // #0A0D12
    mist: [152, 168, 186],
    accentWarm: [222, 168, 102], // #DEA866 distant tungsten window amber
    accentCool: [198, 212, 226],
    ridgeFar: [20, 26, 35],
    ridgeMid: [14, 18, 25],
    ridgeNear: [9, 12, 17],
    skylineStrength: 0.92,
    evergreenStrength: 0.0,
    headlandStrength: 0.0,
    ridgeStrength: 0.35,
    skylightStrength: 0.52,
    moonDiscStrength: 0.0,
    skylightPos: [0.74, 0.21],
    vignetteStrength: 0.58,
    distantWindowBokeh: 0.48,
    fogDensity: 0.58,
    ambientStars: 0.0,
    summerLanternStrength: 0.0,
  },
  fireside: {
    zenith: [13, 9, 8],          // #0D0908 deep smoked walnut-obsidian
    midSky: [20, 14, 10],        // #140E0A
    horizon: [31, 20, 13],       // #1F140D warm smoked hearth chiaroscuro
    ground: [18, 11, 8],         // #120B08
    mist: [186, 134, 90],
    accentWarm: [232, 152, 78],  // #E8984E molten hearth amber
    accentCool: [236, 196, 138], // #ECC48A champagne highlight
    ridgeFar: [24, 16, 12],
    ridgeMid: [18, 12, 9],
    ridgeNear: [12, 8, 6],
    skylineStrength: 0.0,
    evergreenStrength: 0.0,
    headlandStrength: 0.0,
    ridgeStrength: 0.0,
    skylightStrength: 0.1,
    moonDiscStrength: 0.0,
    skylightPos: [0.62, 0.78],
    vignetteStrength: 0.8,
    distantWindowBokeh: 0.06,
    fogDensity: 0.22,
    ambientStars: 0.0,
    summerLanternStrength: 0.0,
  },
  ocean: {
    zenith: [8, 12, 19],         // #080C13 nocturnal indigo-slate ink
    midSky: [13, 21, 31],        // #0D151F
    horizon: [24, 37, 50],       // #182532 pale moonlit sea horizon
    ground: [7, 12, 19],         // #070C13 deep nocturnal water
    mist: [188, 204, 218],
    accentWarm: [218, 200, 170],
    accentCool: [224, 232, 240], // #E0E8F0 pale alabaster-silver moonlight
    ridgeFar: [14, 23, 32],
    ridgeMid: [10, 17, 25],
    ridgeNear: [7, 12, 19],
    skylineStrength: 0.0,
    evergreenStrength: 0.0,
    headlandStrength: 0.92,
    ridgeStrength: 0.0,
    skylightStrength: 0.92,
    moonDiscStrength: 0.96,
    skylightPos: [0.72, 0.22],
    vignetteStrength: 0.48,
    distantWindowBokeh: 0.0,
    fogDensity: 0.36,
    ambientStars: 0.46,
    summerLanternStrength: 0.0,
  },
  cafe: {
    zenith: [15, 11, 9],         // #0F0B09 dark espresso-umber
    midSky: [24, 18, 13],        // #18120D
    horizon: [38, 27, 19],       // #261B13 warm tungsten room falloff
    ground: [14, 10, 8],         // #0E0A08
    mist: [204, 166, 124],
    accentWarm: [234, 184, 118], // #EAB876 vintage filament tungsten
    accentCool: [204, 142, 82],  // #CC8E52 rich amber copper
    ridgeFar: [26, 19, 14],
    ridgeMid: [19, 14, 10],
    ridgeNear: [13, 10, 7],
    skylineStrength: 0.32,
    evergreenStrength: 0.0,
    headlandStrength: 0.0,
    ridgeStrength: 0.0,
    skylightStrength: 0.32,
    moonDiscStrength: 0.0,
    skylightPos: [0.74, 0.28],
    vignetteStrength: 0.72,
    distantWindowBokeh: 0.92,
    fogDensity: 0.32,
    ambientStars: 0.0,
    summerLanternStrength: 0.0,
  },
  forest: {
    zenith: [10, 15, 13],        // #0A0F0D deep misty cedar charcoal
    midSky: [16, 25, 21],        // #101915
    horizon: [28, 42, 36],       // #1C2A24 soft pale-sage fog lift
    ground: [9, 14, 12],         // #090E0C
    mist: [168, 192, 180],
    accentWarm: [224, 204, 164],
    accentCool: [188, 210, 198],
    ridgeFar: [21, 33, 28],
    ridgeMid: [14, 23, 19],
    ridgeNear: [9, 15, 13],
    skylineStrength: 0.0,
    evergreenStrength: 1.0,
    headlandStrength: 0.0,
    ridgeStrength: 0.0,
    skylightStrength: 0.56,
    moonDiscStrength: 0.16,
    skylightPos: [0.7, 0.2],
    vignetteStrength: 0.54,
    distantWindowBokeh: 0.0,
    fogDensity: 0.92,
    ambientStars: 0.22,
    summerLanternStrength: 0.0,
  },
  summer: {
    zenith: [8, 16, 18],         // #081012 deep midsummer twilight indigo-emerald
    midSky: [13, 24, 25],        // #0D1819
    horizon: [19, 34, 31],       // #13221F lush midsummer twilight horizon
    ground: [8, 15, 15],         // #080F0F
    mist: [162, 192, 182],       // cool jade-silver garden mist
    accentWarm: [226, 192, 126], // #E2C07E warm garden lantern glow
    accentCool: [188, 216, 206], // soft midsummer moonlight
    ridgeFar: [16, 29, 27],
    ridgeMid: [11, 21, 20],
    ridgeNear: [7, 14, 14],
    skylineStrength: 0.0,
    evergreenStrength: 0.74,     // subtle courtyard / bamboo-cedar silhouette
    headlandStrength: 0.0,
    ridgeStrength: 0.0,
    skylightStrength: 0.48,
    moonDiscStrength: 0.18,
    skylightPos: [0.73, 0.21],
    vignetteStrength: 0.54,
    distantWindowBokeh: 0.24,    // distant soft warm summer porch lantern glow
    fogDensity: 0.58,
    ambientStars: 0.46,
    summerLanternStrength: 0.9,
  },
  cosmos: {
    zenith: [6, 7, 12],          // #06070C true obsidian ink sky (ZERO neon purple)
    midSky: [10, 13, 20],        // #0A0D14
    horizon: [18, 23, 34],       // #121722 subtle astronomical airglow
    ground: [6, 8, 13],          // #06080D
    mist: [162, 178, 202],
    accentWarm: [236, 216, 186],
    accentCool: [206, 222, 242],
    ridgeFar: [12, 16, 24],
    ridgeMid: [9, 12, 18],
    ridgeNear: [6, 8, 13],
    skylineStrength: 0.0,
    evergreenStrength: 0.24,
    headlandStrength: 0.0,
    ridgeStrength: 0.32,
    skylightStrength: 0.26,
    moonDiscStrength: 0.0,
    skylightPos: [0.68, 0.24],
    vignetteStrength: 0.44,
    distantWindowBokeh: 0.0,
    fogDensity: 0.2,
    ambientStars: 1.0,
    summerLanternStrength: 0.0,
  },
  custom: {
    zenith: [11, 12, 16],        // #0B0C10 smoked obsidian
    midSky: [17, 19, 24],        // #111318
    horizon: [25, 28, 35],       // #191C23
    ground: [10, 11, 14],        // #0A0B0E
    mist: [170, 178, 188],
    accentWarm: [223, 190, 143], // #DFBE8F brushed champagne brass
    accentCool: [200, 210, 224],
    ridgeFar: [18, 21, 26],
    ridgeMid: [13, 15, 20],
    ridgeNear: [9, 10, 13],
    skylineStrength: 0.0,
    evergreenStrength: 0.42,
    headlandStrength: 0.0,
    ridgeStrength: 0.34,
    skylightStrength: 0.4,
    moonDiscStrength: 0.0,
    skylightPos: [0.71, 0.23],
    vignetteStrength: 0.56,
    distantWindowBokeh: 0.14,
    fogDensity: 0.44,
    ambientStars: 0.24,
    summerLanternStrength: 0.0,
  },
};

export function cloneAtmosphere(src: MoodAtmosphere): MoodAtmosphere {
  return {
    zenith: [src.zenith[0], src.zenith[1], src.zenith[2]],
    midSky: [src.midSky[0], src.midSky[1], src.midSky[2]],
    horizon: [src.horizon[0], src.horizon[1], src.horizon[2]],
    ground: [src.ground[0], src.ground[1], src.ground[2]],
    mist: [src.mist[0], src.mist[1], src.mist[2]],
    accentWarm: [src.accentWarm[0], src.accentWarm[1], src.accentWarm[2]],
    accentCool: [src.accentCool[0], src.accentCool[1], src.accentCool[2]],
    ridgeFar: [src.ridgeFar[0], src.ridgeFar[1], src.ridgeFar[2]],
    ridgeMid: [src.ridgeMid[0], src.ridgeMid[1], src.ridgeMid[2]],
    ridgeNear: [src.ridgeNear[0], src.ridgeNear[1], src.ridgeNear[2]],
    skylineStrength: src.skylineStrength,
    evergreenStrength: src.evergreenStrength,
    headlandStrength: src.headlandStrength,
    ridgeStrength: src.ridgeStrength,
    skylightStrength: src.skylightStrength,
    moonDiscStrength: src.moonDiscStrength,
    skylightPos: [src.skylightPos[0], src.skylightPos[1]],
    vignetteStrength: src.vignetteStrength,
    distantWindowBokeh: src.distantWindowBokeh,
    fogDensity: src.fogDensity,
    ambientStars: src.ambientStars,
    summerLanternStrength: src.summerLanternStrength,
  };
}

export function getInitialAtmosphere(mood: ThemeMood): MoodAtmosphere {
  return cloneAtmosphere(BASE_PALETTES[mood] ?? BASE_PALETTES.rainy);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function tintRGB(out: RGB, base: RGB, dr: number, dg: number, db: number): void {
  out[0] = clamp(base[0] + dr, 0, 255);
  out[1] = clamp(base[1] + dg, 0, 255);
  out[2] = clamp(base[2] + db, 0, 255);
}

/**
 * Computes the target MoodAtmosphere into `out` without allocating objects.
 */
export function resolveTargetAtmosphere(
  mood: ThemeMood,
  volumes: MixVolumes,
  out: MoodAtmosphere,
): void {
  const base = BASE_PALETTES[mood] ?? BASE_PALETTES.rainy;

  const warmWeight =
    (volumes.fireplace ?? 0) * 1.35 +
    (volumes.cafe ?? 0) * 1.05 +
    (volumes.vinyl ?? 0) * 0.72 +
    (volumes.train ?? 0) * 0.6 +
    (volumes.brownNoise ?? 0) * 0.45 +
    (volumes.birds ?? 0) * 0.55 +
    (volumes.singingBowl ?? 0) * 0.55 +
    (volumes.clock ?? 0) * 0.35;

  const coolWeight =
    (volumes.ocean ?? 0) * 1.15 +
    (volumes.rain ?? 0) * 0.9 +
    (volumes.rainRoof ?? 0) * 0.85 +
    (volumes.wind ?? 0) * 0.75 +
    (volumes.stream ?? 0) * 0.7 +
    (volumes.spaceDrone ?? 0) * 1.1 +
    (volumes.cabin ?? 0) * 0.8 +
    (volumes.whiteNoise ?? 0) * 0.5 +
    (volumes.greenNoise ?? 0) * 0.55 +
    (volumes.fan ?? 0) * 0.4 +
    (volumes.alphaWave ?? 0) * 0.45;

  const total = warmWeight + coolWeight + 1e-4;
  const balance = clamp((warmWeight - coolWeight) / Math.max(total, 65), -1, 1);
  const strength = mood === 'custom' ? 1.0 : 0.26;
  const shift = balance * strength;

  const rShift = shift > 0 ? shift * 9.5 : shift * 3.5;
  const gShift = shift > 0 ? shift * 3.0 : shift * -1.0;
  const bShift = shift > 0 ? -shift * 6.5 : -shift * 8.5;

  // Subtle morning golden mist warmth when `birds` is active
  const dawnLift = clamp((volumes.birds ?? 0) / 100, 0, 1);
  const dawnR = dawnLift * 7.5;
  const dawnG = dawnLift * 6.5;
  const dawnB = dawnLift * 2.5;

  tintRGB(out.zenith, base.zenith, rShift * 0.45 + dawnR * 0.25, gShift * 0.35 + dawnG * 0.25, bShift * 0.45);
  tintRGB(out.midSky, base.midSky, rShift * 0.7 + dawnR * 0.55, gShift * 0.55 + dawnG * 0.5, bShift * 0.7 + dawnB * 0.4);
  tintRGB(out.horizon, base.horizon, rShift * 1.05 + dawnR, gShift * 0.85 + dawnG, bShift * 0.95 + dawnB);
  tintRGB(out.ground, base.ground, rShift * 0.55, gShift * 0.4, bShift * 0.5);

  tintRGB(out.mist, base.mist, rShift * 1.6 + dawnR * 1.2, gShift * 1.0 + dawnG * 0.9, bShift * 1.4);
  tintRGB(out.accentWarm, base.accentWarm, 0, 0, 0);
  tintRGB(out.accentCool, base.accentCool, 0, 0, 0);

  tintRGB(out.ridgeFar, base.ridgeFar, rShift * 0.6, gShift * 0.45, bShift * 0.6);
  tintRGB(out.ridgeMid, base.ridgeMid, rShift * 0.45, gShift * 0.35, bShift * 0.45);
  tintRGB(out.ridgeNear, base.ridgeNear, rShift * 0.3, gShift * 0.25, bShift * 0.3);

  const trainNorm = clamp((volumes.train ?? 0) / 100, 0, 1);
  const cabinNorm = clamp((volumes.cabin ?? 0) / 100, 0, 1);

  out.skylineStrength = base.skylineStrength * (1 - trainNorm * 0.85) * (1 - cabinNorm * 0.8);
  out.evergreenStrength =
    Math.max(base.evergreenStrength, trainNorm * 0.45) * (1 - cabinNorm * 0.75);
  out.headlandStrength = base.headlandStrength * (1 - cabinNorm * 0.8);
  out.ridgeStrength = base.ridgeStrength * (1 - cabinNorm * 0.8);
  out.skylightStrength = base.skylightStrength;
  out.moonDiscStrength = base.moonDiscStrength;
  out.skylightPos[0] = base.skylightPos[0];
  out.skylightPos[1] = base.skylightPos[1];
  out.vignetteStrength = base.vignetteStrength;
  out.distantWindowBokeh = base.distantWindowBokeh * (1 - trainNorm * 0.55) * (1 - cabinNorm * 0.7);
  out.fogDensity = base.fogDensity;
  out.ambientStars = Math.max(base.ambientStars, cabinNorm * 0.65);
  out.summerLanternStrength = Math.max(base.summerLanternStrength, clamp((volumes.crickets ?? 0) / 140, 0, 0.55));

  if (mood === 'custom') {
    const natureMix = ((volumes.wind ?? 0) + (volumes.stream ?? 0) + (volumes.birds ?? 0)) / 240;
    const urbanMix = ((volumes.rain ?? 0) + (volumes.rainRoof ?? 0) * 0.7 + (volumes.cafe ?? 0)) / 220;
    const waterMix = (volumes.ocean ?? 0) / 100;
    const cosmosMix = Math.max(volumes.spaceDrone ?? 0, volumes.cabin ?? 0) / 100;
    const fireMix = (volumes.fireplace ?? 0) / 100;
    const summerMix = (volumes.crickets ?? 0) / 100;

    out.skylineStrength = clamp(urbanMix * 0.82 * (1 - waterMix) * (1 - fireMix * 0.75) * (1 - cabinNorm * 0.8), 0, 0.82);
    out.evergreenStrength = clamp((natureMix * 0.85 + summerMix * 0.55) * (1 - waterMix) * (1 - fireMix * 0.75) * (1 - cabinNorm * 0.8), 0, 0.9);
    out.headlandStrength = clamp(waterMix * 0.85 * (1 - cabinNorm * 0.8), 0, 0.85);
    out.moonDiscStrength = clamp(waterMix * 0.85 * (1 - (volumes.rain ?? 0) / 140), 0, 0.85);
    out.ridgeStrength = clamp(0.3 * (1 - fireMix * 0.85) * (1 - waterMix * 0.8) * (1 - cabinNorm * 0.8), 0, 0.45);
    out.fogDensity = clamp(0.34 + natureMix * 0.45, 0.2, 0.82);
    out.ambientStars = clamp(0.18 + cosmosMix * 0.8 + summerMix * 0.25, 0.1, 0.98);
    out.distantWindowBokeh = clamp(0.1 + ((volumes.cafe ?? 0) + (volumes.rain ?? 0) * 0.4) / 180, 0.05, 0.7);
    out.summerLanternStrength = clamp(summerMix * 0.85, 0, 0.85);
  }
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRGBInPlace(cur: RGB, tgt: RGB, t: number): void {
  cur[0] += (tgt[0] - cur[0]) * t;
  cur[1] += (tgt[1] - cur[1]) * t;
  cur[2] += (tgt[2] - cur[2]) * t;
}

export function stepAtmosphere(
  current: MoodAtmosphere,
  target: MoodAtmosphere,
  alpha: number,
): void {
  lerpRGBInPlace(current.zenith, target.zenith, alpha);
  lerpRGBInPlace(current.midSky, target.midSky, alpha);
  lerpRGBInPlace(current.horizon, target.horizon, alpha);
  lerpRGBInPlace(current.ground, target.ground, alpha);
  lerpRGBInPlace(current.mist, target.mist, alpha);
  lerpRGBInPlace(current.accentWarm, target.accentWarm, alpha);
  lerpRGBInPlace(current.accentCool, target.accentCool, alpha);
  lerpRGBInPlace(current.ridgeFar, target.ridgeFar, alpha);
  lerpRGBInPlace(current.ridgeMid, target.ridgeMid, alpha);
  lerpRGBInPlace(current.ridgeNear, target.ridgeNear, alpha);

  current.skylineStrength = lerpNum(current.skylineStrength, target.skylineStrength, alpha);
  current.evergreenStrength = lerpNum(current.evergreenStrength, target.evergreenStrength, alpha);
  current.headlandStrength = lerpNum(current.headlandStrength, target.headlandStrength, alpha);
  current.ridgeStrength = lerpNum(current.ridgeStrength, target.ridgeStrength, alpha);
  current.skylightStrength = lerpNum(current.skylightStrength, target.skylightStrength, alpha);
  current.moonDiscStrength = lerpNum(current.moonDiscStrength, target.moonDiscStrength, alpha);
  current.skylightPos[0] = lerpNum(current.skylightPos[0], target.skylightPos[0], alpha);
  current.skylightPos[1] = lerpNum(current.skylightPos[1], target.skylightPos[1], alpha);
  current.vignetteStrength = lerpNum(current.vignetteStrength, target.vignetteStrength, alpha);
  current.distantWindowBokeh = lerpNum(
    current.distantWindowBokeh,
    target.distantWindowBokeh,
    alpha,
  );
  current.fogDensity = lerpNum(current.fogDensity, target.fogDensity, alpha);
  current.ambientStars = lerpNum(current.ambientStars, target.ambientStars, alpha);
  current.summerLanternStrength = lerpNum(
    current.summerLanternStrength,
    target.summerLanternStrength,
    alpha,
  );
}

export function rgbCss(c: RGB, a = 1): string {
  const r = Math.round(c[0]);
  const g = Math.round(c[1]);
  const b = Math.round(c[2]);
  if (a >= 0.999) return `rgb(${r},${g},${b})`;
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}
