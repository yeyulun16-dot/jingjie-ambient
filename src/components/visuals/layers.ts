import type { MixVolumes, SoundId } from '../../types/mixer';
import { rgbCss, type MoodAtmosphere } from './palettes';
import { HorizonSilhouettes } from './silhouettes';
import type { VisualTextures } from './textures';

/** Normalized 0..1 smoothed volumes for all 24 sound channels */
export type NormalizedVolumes = Record<SoundId, number>;

export interface FrameContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  time: number;      // elapsed visual time in seconds (slows smoothly when paused)
  realTime: number;  // real elapsed time in seconds
  dt: number;        // clamped visual delta time in seconds
  realDt: number;    // clamped real delta time in seconds
  energy: number;    // 0..1 smoothed audio energy level
  warmth: number;    // 0..100 smoothed warmth value
  zenFactor: number; // 0..1 smoothed zen mode factor
  density: number;   // 0.68 in eco mode, 1.0 in smooth/static modes
  px: number;        // -1..1 smoothly damped horizontal mouse parallax
  py: number;        // -1..1 smoothly damped vertical mouse parallax
  atmo: MoodAtmosphere;
  vol: NormalizedVolumes;
  textures: VisualTextures;
}

const DAWN_RAY_ORIGINS = [0.64, 0.75, 0.86, 0.52] as const;

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Pre-allocated pool types (Zero per-frame heap allocations)
// ---------------------------------------------------------------------------
interface StarParticle {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  color: string;
  warm: boolean;
  magTier: 1 | 2 | 3 | 4;
}

interface GalacticDustStar {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  phase: number;
}

interface DustCloud {
  t: number;
  offset: number;
  scale: number;
  alpha: number;
  driftPhase: number;
  isDarkRift: boolean;
}

interface MoonCloud {
  x: number;
  y: number;
  scale: number;
  speed: number;
  alpha: number;
  phase: number;
  variant: 0 | 1;
}

interface CabinCloud {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  speed: number;
  alpha: number;
  variant: 0 | 1;
}

interface MeteorState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  duration: number;
  length: number;
  cooldown: number;
}

interface MistPuffParticle {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  speed: number;
  alpha: number;
  layer: 0 | 1;
  phase: number;
}

interface BokehOrb {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  driftX: number;
  driftY: number;
  phase: number;
  pulseSpeed: number;
  variant: 0 | 1 | 2 | 3;
  depthMul: number;
  cafeOnly: boolean;
}

interface TrainStreak {
  x: number;
  y: number;
  length: number;
  thickness: number;
  speed: number;
  alpha: number;
  warmth: number;
  tier: 0 | 1 | 2;
}

interface OceanGlint {
  u: number;
  v: number;
  width: number;
  phase: number;
  speed: number;
  shimmer: number;
}

interface StreamFilament {
  x: number;
  y: number;
  length: number;
  amplitude: number;
  freq: number;
  speed: number;
  alpha: number;
  phase: number;
}

interface StreamSparkle {
  x: number;
  y: number;
  speed: number;
  phase: number;
  size: number;
}

interface Firefly {
  baseX: number;
  baseY: number;
  ampX: number;
  ampY: number;
  freqX: number;
  freqY: number;
  phase: number;
  pulseFreq: number;
  pulsePhase: number;
  size: number;
}

interface DistantBird {
  x: number;
  y: number;
  speed: number;
  wingSpan: number;
  flapSpeed: number;
  phase: number;
  bobAmp: number;
}

interface LowHearthWash {
  x: number;
  y: number;
  rx: number; // horizontal radius fraction of width (wide!)
  ry: number; // vertical radius fraction of height (low!)
  speed: number;
  swayAmp: number;
  phase: number;
  alpha: number;
  tone: 0 | 1 | 2; // 0 = deep mahogany-amber, 1 = molten amber, 2 = warm champagne
}

interface EmberSpark {
  x: number;
  y: number;
  tx0: number;
  ty0: number;
  tx1: number;
  ty1: number;
  tx2: number;
  ty2: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  swirlFreq: number;
  swirlAmp: number;
  phase: number;
  hero: boolean;
}

interface SteamWisp {
  x: number;
  yStart: number;
  height: number;
  width: number;
  phase: number;
  speed: number;
  alpha: number;
}

interface WindRibbon {
  x: number;
  y: number;
  length: number;
  amplitude: number;
  speed: number;
  phase: number;
  alpha: number;
}

interface WindMote {
  x: number;
  y: number;
  size: number;
  speedX: number;
  bobAmp: number;
  bobFreq: number;
  phase: number;
  alpha: number;
}

interface RainDrop {
  x: number;
  y: number;
  speed: number;
  length: number;
}

interface StaticGlassDrop {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  warm: boolean;
  pear: boolean;
  phase: number;
}

interface GravityTrickle {
  x: number;
  y: number;
  radius: number;
  vy: number;
  pauseTimer: number;
  moving: boolean;
  wobblePhase: number;
  warm: boolean;
  trailX: Float32Array;
  trailY: Float32Array;
  trailAlpha: Float32Array;
  trailHead: number;
  sampleAccum: number;
}

interface ResonanceRipple {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  duration: number;
  alpha: number;
  kind: 'brass' | 'silver' | 'ivory';
  paired: boolean; // double harmonic overtone ring for singingBowl
}

interface ThunderState {
  intensity: number;
  secondaryTimer: number;
  secondaryPending: boolean;
  x: number;
  y: number;
  cooldown: number;
}

// ---------------------------------------------------------------------------
// Gallery-Grade 24-Sound Multi-Layer Atmospheric Renderer
// ---------------------------------------------------------------------------
export class AtmosphericRenderer {
  private readonly silhouettes = new HorizonSilhouettes();

  private readonly stars: StarParticle[] = [];
  private readonly galacticStars: GalacticDustStar[] = [];
  private readonly milkyWay: DustCloud[] = [];
  private readonly moonClouds: MoonCloud[] = [];
  private readonly cabinClouds: CabinCloud[] = [];
  private readonly meteor: MeteorState;
  private readonly mistPuffs: MistPuffParticle[] = [];
  private readonly bokehOrbs: BokehOrb[] = [];
  private readonly trainStreaks: TrainStreak[] = [];
  private readonly oceanGlints: OceanGlint[] = [];
  private readonly streamFilaments: StreamFilament[] = [];
  private readonly streamSparkles: StreamSparkle[] = [];
  private readonly fireflies: Firefly[] = [];
  private readonly birds: DistantBird[] = [];
  private readonly hearthWashes: LowHearthWash[] = [];
  private readonly embers: EmberSpark[] = [];
  private readonly steamWisps: SteamWisp[] = [];
  private readonly windRibbons: WindRibbon[] = [];
  private readonly windMotes: WindMote[] = [];
  private readonly rainDrops: RainDrop[] = [];
  private readonly staticDrops: StaticGlassDrop[] = [];
  private readonly trickles: GravityTrickle[] = [];
  private readonly resonanceRipples: ResonanceRipple[] = [];
  private readonly thunder: ThunderState;

  private ridgeScroll = 0;
  private nextRippleIn = 0.85;
  private readonly liveRng: () => number;

  constructor() {
    const rand = createRng(20260719);
    this.liveRng = createRng(918273);

    // 1. Deep-field astronomical starfield (440 stars across 4 visual magnitudes)
    const starPalette: Array<{ rgb: string; warm: boolean }> = [
      { rgb: '240,245,252', warm: false },
      { rgb: '248,234,212', warm: true },
      { rgb: '198,218,248', warm: false },
      { rgb: '238,220,190', warm: true },
      { rgb: '226,234,244', warm: false },
    ];

    for (let i = 0; i < 440; i++) {
      let magTier: 1 | 2 | 3 | 4;
      let radius: number;
      let baseAlpha: number;

      if (i < 7) {
        magTier = 1;
        radius = 1.55 + rand() * 0.45;
        baseAlpha = 0.82 + rand() * 0.16;
      } else if (i < 45) {
        magTier = 2;
        radius = 1.15 + rand() * 0.35;
        baseAlpha = 0.56 + rand() * 0.28;
      } else if (i < 160) {
        magTier = 3;
        radius = 0.78 + rand() * 0.32;
        baseAlpha = 0.32 + rand() * 0.28;
      } else {
        magTier = 4;
        radius = 0.44 + rand() * 0.34;
        baseAlpha = 0.14 + rand() * 0.22;
      }

      const pick = starPalette[Math.floor(rand() * starPalette.length)];
      this.stars.push({
        x: rand(),
        y: Math.pow(rand(), 1.12) * 0.74,
        radius,
        baseAlpha,
        twinkleSpeed: 0.42 + rand() * 1.65,
        twinklePhase: rand() * Math.PI * 2,
        color: pick.rgb,
        warm: pick.warm,
        magTier,
      });
    }

    // 240 microscopic galactic stardust clusters along Milky Way spine
    const mwX0 = 0.04;
    const mwY0 = 0.72;
    const mwX1 = 0.96;
    const mwY1 = 0.05;
    const mwDx = mwX1 - mwX0;
    const mwDy = mwY1 - mwY0;

    for (let i = 0; i < 240; i++) {
      const t = rand();
      const spread = (rand() + rand() + rand() - 1.5) * 0.13;
      this.galacticStars.push({
        x: mwX0 + mwDx * t - mwDy * spread,
        y: mwY0 + mwDy * t + mwDx * spread,
        radius: 0.38 + rand() * 0.42,
        alpha: 0.12 + rand() * 0.32,
        phase: rand() * Math.PI * 2,
      });
    }

    // Milky Way nebular dust + dark Great Rift lanes
    for (let i = 0; i < 20; i++) {
      this.milkyWay.push({
        t: i / 19 + (rand() - 0.5) * 0.05,
        offset: (rand() - 0.5) * 0.075,
        scale: 0.8 + rand() * 0.85,
        alpha: 0.055 + rand() * 0.06,
        driftPhase: rand() * Math.PI * 2,
        isDarkRift: false,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.milkyWay.push({
        t: 0.12 + (i / 7) * 0.76 + (rand() - 0.5) * 0.04,
        offset: (rand() - 0.5) * 0.028,
        scale: 0.45 + rand() * 0.4,
        alpha: 0.24 + rand() * 0.18,
        driftPhase: rand() * Math.PI * 2,
        isDarkRift: true,
      });
    }

    // Natural multi-puff organic moon clouds (ZERO flat horizontal bars)
    const cloudSeeds: Array<[number, number, number]> = [
      [0.64, 0.24, 1.05],
      [0.82, 0.19, 0.88],
      [0.44, 0.28, 1.18],
      [0.24, 0.21, 0.92],
    ];
    for (let i = 0; i < cloudSeeds.length; i++) {
      const [cx, cy, sc] = cloudSeeds[i];
      this.moonClouds.push({
        x: cx,
        y: cy,
        scale: sc,
        speed: 0.0038 + rand() * 0.0038,
        alpha: 0.46 + rand() * 0.24,
        phase: rand() * Math.PI * 2,
        variant: (i % 2) as 0 | 1,
      });
    }

    // High-altitude cloud-sea strata for `cabin` (10 万米巡航)
    for (let i = 0; i < 16; i++) {
      const depthT = i / 15;
      this.cabinClouds.push({
        x: rand() * 1.4 - 0.2,
        y: 0.55 + depthT * 0.34 + (rand() - 0.5) * 0.04,
        scaleX: 0.95 + depthT * 0.85 + rand() * 0.4,
        scaleY: 0.52 + depthT * 0.4 + rand() * 0.2,
        speed: 0.012 + depthT * 0.028,
        alpha: 0.2 + (1 - depthT * 0.35) * 0.24,
        variant: (i % 2) as 0 | 1,
      });
    }

    this.meteor = {
      active: false,
      x: 0.68,
      y: 0.12,
      vx: -0.26,
      vy: 0.11,
      age: 0,
      duration: 1.2,
      length: 0.11,
      cooldown: 4.0,
    };

    // 2. Layered valley mist puffs (16 banks across 2 depths)
    for (let i = 0; i < 16; i++) {
      const layer: 0 | 1 = i < 8 ? 0 : 1;
      this.mistPuffs.push({
        x: rand() * 1.3 - 0.15,
        y: layer === 0 ? 0.42 + rand() * 0.13 : 0.51 + rand() * 0.14,
        scaleX: 1.25 + rand() * 1.45,
        scaleY: 0.65 + rand() * 0.65,
        speed: (layer === 0 ? 0.0055 : 0.0105) + rand() * 0.006,
        alpha: (layer === 0 ? 0.11 : 0.14) + rand() * 0.09,
        layer,
        phase: rand() * Math.PI * 2,
      });
    }

    // 3. Leica/Zeiss 50mm f/1.4 optical bokeh orbs (34 total)
    for (let i = 0; i < 34; i++) {
      const cafeOnly = i >= 12;
      const sideBias = rand();
      let bx: number;
      if (sideBias < 0.62) {
        bx = 0.5 + rand() * 0.47;
      } else if (sideBias < 0.88) {
        bx = 0.03 + rand() * 0.25;
      } else {
        bx = 0.28 + rand() * 0.22;
      }
      const by = cafeOnly ? 0.12 + rand() * 0.56 : 0.34 + rand() * 0.26;
      const sizeTier = rand();
      const radius = cafeOnly
        ? sizeTier > 0.78
          ? 0.052 + rand() * 0.042
          : sizeTier > 0.32
            ? 0.022 + rand() * 0.03
            : 0.009 + rand() * 0.014
        : 0.012 + rand() * 0.028;

      this.bokehOrbs.push({
        x: bx,
        y: by,
        radius,
        alpha: cafeOnly ? 0.26 + rand() * 0.38 : 0.2 + rand() * 0.26,
        driftX: (rand() - 0.5) * 0.007,
        driftY: (rand() - 0.5) * 0.005,
        phase: rand() * Math.PI * 2,
        pulseSpeed: 0.22 + rand() * 0.52,
        variant: (i % 4) as 0 | 1 | 2 | 3,
        depthMul: radius > 0.045 ? 1.25 : radius > 0.022 ? 0.85 : 0.45,
        cafeOnly,
      });
    }

    // 4. Night train horizon anamorphic light streaks (28)
    for (let i = 0; i < 28; i++) {
      const tier: 0 | 1 | 2 = i < 10 ? 0 : i < 21 ? 1 : 2;
      this.trainStreaks.push({
        x: rand() * 1.4 - 0.2,
        y:
          tier === 0
            ? 0.41 + rand() * 0.08
            : tier === 1
              ? 0.47 + rand() * 0.1
              : 0.54 + rand() * 0.11,
        length:
          tier === 0
            ? 0.04 + rand() * 0.05
            : tier === 1
              ? 0.1 + rand() * 0.12
              : 0.19 + rand() * 0.2,
        thickness: tier === 0 ? 1.5 + rand() * 1.0 : tier === 1 ? 2.4 + rand() * 1.7 : 3.5 + rand() * 2.4,
        speed: tier === 0 ? 0.14 + rand() * 0.08 : tier === 1 ? 0.38 + rand() * 0.18 : 0.78 + rand() * 0.36,
        alpha: tier === 0 ? 0.22 + rand() * 0.2 : tier === 1 ? 0.3 + rand() * 0.26 : 0.28 + rand() * 0.24,
        warmth: rand() < 0.65 ? 1 : rand() < 0.86 ? 0 : 2,
        tier,
      });
    }

    // 5. Nocturnal ocean moon-glitter specular slivers (72)
    for (let i = 0; i < 72; i++) {
      const v = Math.pow(rand(), 1.42);
      this.oceanGlints.push({
        u: rand() + rand() - 1,
        v,
        width: 6 + v * 52 + rand() * 18,
        phase: rand() * Math.PI * 2,
        speed: 0.85 + rand() * 1.7,
        shimmer: 0.35 + rand() * 0.65,
      });
    }

    // 6. Mountain stream braided ripples (18) + sparkling caustic lace (28)
    for (let i = 0; i < 18; i++) {
      this.streamFilaments.push({
        x: rand() * 1.3 - 0.15,
        y: 0.53 + rand() * 0.24,
        length: 0.14 + rand() * 0.22,
        amplitude: 2.5 + rand() * 5.2,
        freq: 0.018 + rand() * 0.016,
        speed: 0.045 + rand() * 0.055,
        alpha: 0.09 + rand() * 0.11,
        phase: rand() * Math.PI * 2,
      });
    }
    for (let i = 0; i < 28; i++) {
      this.streamSparkles.push({
        x: rand(),
        y: 0.54 + rand() * 0.23,
        speed: 0.025 + rand() * 0.045,
        phase: rand() * Math.PI * 2,
        size: 1.2 + rand() * 2.2,
      });
    }

    // 7. Summer evening bioluminescent golden-jade fireflies (38)
    for (let i = 0; i < 38; i++) {
      // Favor right open courtyard & lower garden margins
      const rightBias = rand() < 0.68;
      this.fireflies.push({
        baseX: rightBias ? 0.42 + rand() * 0.54 : 0.05 + rand() * 0.38,
        baseY: 0.28 + rand() * 0.44,
        ampX: 0.024 + rand() * 0.046,
        ampY: 0.018 + rand() * 0.036,
        freqX: 0.18 + rand() * 0.26,
        freqY: 0.24 + rand() * 0.32,
        phase: rand() * Math.PI * 2,
        pulseFreq: 0.35 + rand() * 0.58,
        pulsePhase: rand() * Math.PI * 2,
        size: 10 + rand() * 16,
      });
    }

    // 8. Morning distant silhouetted gliding birds (6)
    for (let i = 0; i < 6; i++) {
      this.birds.push({
        x: 0.15 + rand() * 0.78,
        y: 0.18 + rand() * 0.22,
        speed: 0.012 + rand() * 0.01,
        wingSpan: 5.5 + rand() * 4.5,
        flapSpeed: 2.2 + rand() * 1.4,
        phase: rand() * Math.PI * 2,
        bobAmp: 4 + rand() * 6,
      });
    }

    // 9. Low, wide, organically undulating molten-amber hearth washes (ZERO vertical stripes!)
    this.hearthWashes.push(
      { x: 0.54, y: 1.02, rx: 0.56, ry: 0.34, speed: 0.85, swayAmp: 0.035, phase: 0.2, alpha: 0.26, tone: 0 },
      { x: 0.32, y: 1.03, rx: 0.38, ry: 0.26, speed: 1.15, swayAmp: 0.03, phase: 1.7, alpha: 0.2, tone: 0 },
      { x: 0.72, y: 1.01, rx: 0.4, ry: 0.28, speed: 1.05, swayAmp: 0.032, phase: 3.1, alpha: 0.24, tone: 1 },
      { x: 0.52, y: 1.02, rx: 0.32, ry: 0.22, speed: 1.45, swayAmp: 0.028, phase: 4.5, alpha: 0.26, tone: 1 },
      { x: 0.58, y: 1.04, rx: 0.24, ry: 0.17, speed: 1.85, swayAmp: 0.025, phase: 0.9, alpha: 0.24, tone: 2 },
    );

    // 120 calligraphic multi-scale glowing embers
    for (let i = 0; i < 120; i++) {
      const spark: EmberSpark = {
        x: 0.56,
        y: 0.9,
        tx0: 0.56,
        ty0: 0.9,
        tx1: 0.56,
        ty1: 0.9,
        tx2: 0.56,
        ty2: 0.9,
        vy: 0.08,
        size: 2.5,
        age: 0,
        life: 4,
        swirlFreq: 1.2,
        swirlAmp: 0.02,
        phase: 0,
        hero: i < 20,
      };
      this.resetEmber(spark, rand, true);
      this.embers.push(spark);
    }

    // 10. Cafe silky curling steam tendrils (8)
    for (let i = 0; i < 8; i++) {
      const rightSide = i < 6;
      this.steamWisps.push({
        x: rightSide ? 0.54 + rand() * 0.34 : 0.1 + rand() * 0.18,
        yStart: 0.68 + rand() * 0.16,
        height: 0.3 + rand() * 0.24,
        width: 16 + rand() * 26,
        phase: rand() * Math.PI * 2,
        speed: 0.36 + rand() * 0.28,
        alpha: 0.048 + rand() * 0.046,
      });
    }

    // 11. Wind laminar air-mist ribbons (10) & floating dust/pollen motes (68)
    for (let i = 0; i < 10; i++) {
      this.windRibbons.push({
        x: rand() * 1.4 - 0.2,
        y: 0.14 + rand() * 0.52,
        length: 0.2 + rand() * 0.26,
        amplitude: 8 + rand() * 18,
        speed: 0.055 + rand() * 0.065,
        phase: rand() * Math.PI * 2,
        alpha: 0.04 + rand() * 0.058,
      });
    }
    for (let i = 0; i < 68; i++) {
      this.windMotes.push({
        x: rand(),
        y: 0.1 + rand() * 0.72,
        size: 0.75 + rand() * 1.5,
        speedX: 0.014 + rand() * 0.032,
        bobAmp: 0.008 + rand() * 0.018,
        bobFreq: 0.45 + rand() * 0.9,
        phase: rand() * Math.PI * 2,
        alpha: 0.14 + rand() * 0.26,
      });
    }

    // 12. 3-plane slanted rain streaks (260 total: 110 far, 105 mid, 45 near)
    for (let i = 0; i < 260; i++) {
      const plane: 0 | 1 | 2 = i < 110 ? 0 : i < 215 ? 1 : 2;
      this.rainDrops.push({
        x: rand() * 1.3 - 0.15,
        y: rand() * 1.2 - 0.1,
        speed:
          plane === 0
            ? 0.46 + rand() * 0.2
            : plane === 1
              ? 0.85 + rand() * 0.32
              : 1.38 + rand() * 0.44,
        length:
          plane === 0
            ? 14 + rand() * 14
            : plane === 1
              ? 26 + rand() * 22
              : 48 + rand() * 34,
      });
    }

    // 13. 72 True Refractive Windowpane Condensation Droplets
    for (let i = 0; i < 72; i++) {
      const zone = rand();
      let gx: number;
      let gy: number;
      if (zone < 0.46) {
        gx = 0.56 + rand() * 0.42;
        gy = 0.06 + rand() * 0.66;
      } else if (zone < 0.76) {
        gx = 0.015 + Math.pow(rand(), 1.5) * 0.18;
        gy = 0.08 + rand() * 0.7;
      } else {
        gx = 0.16 + rand() * 0.74;
        gy = 0.04 + Math.pow(rand(), 1.4) * 0.2;
      }
      const isLarger = rand() > 0.66;
      const radius = isLarger ? 3.2 + rand() * 3.0 : 1.5 + rand() * 1.8;
      this.staticDrops.push({
        x: gx,
        y: gy,
        radius,
        alpha: isLarger ? 0.58 + rand() * 0.32 : 0.36 + rand() * 0.32,
        warm: rand() < 0.44,
        pear: isLarger && rand() < 0.62,
        phase: rand() * Math.PI * 2,
      });
    }

    // 5 Live Gravity Trickle Droplets with pre-seeded meandering wet trails
    const trickleStarts = [0.64, 0.77, 0.88, 0.11, 0.93];
    for (let i = 0; i < 5; i++) {
      const startX = trickleStarts[i] + (rand() - 0.5) * 0.04;
      const startY = 0.16 + rand() * 0.36;
      const wobblePhase = rand() * Math.PI * 2;
      const trailLen = 14;
      const trailX = new Float32Array(trailLen);
      const trailY = new Float32Array(trailLen);
      const trailAlpha = new Float32Array(trailLen);
      for (let k = 0; k < trailLen; k++) {
        const backSteps = trailLen - 1 - k;
        const ty = Math.max(0.02, startY - backSteps * 0.011);
        const tx = startX - Math.sin(ty * 34 + wobblePhase) * 0.0022;
        trailX[k] = tx;
        trailY[k] = ty;
        trailAlpha[k] = k >= 6 ? ((k - 5) / 8) * 0.78 : 0;
      }
      this.trickles.push({
        x: startX,
        y: startY,
        radius: 3.4 + rand() * 2.1,
        vy: 0.032 + rand() * 0.028,
        pauseTimer: 1.2 + rand() * 2.4,
        moving: i < 3,
        wobblePhase,
        warm: i % 2 === 0,
        trailX,
        trailY,
        trailAlpha,
        trailHead: trailLen - 1,
        sampleAccum: 0,
      });
    }

    // 14. Expanding silver-brass resonance ripples (windChime, singingBowl, keyboard)
    for (let i = 0; i < 14; i++) {
      this.resonanceRipples.push({
        active: false,
        x: 0.64,
        y: 0.36,
        radius: 0,
        maxRadius: 0.2,
        age: 0,
        duration: 5.0,
        alpha: 0.16,
        kind: 'brass',
        paired: false,
      });
    }

    // 15. Distant thunder sheet-lightning state
    this.thunder = {
      intensity: 0,
      secondaryTimer: 0,
      secondaryPending: false,
      x: 0.36,
      y: 0.18,
      cooldown: 4.5,
    };
  }

  private resetEmber(spark: EmberSpark, rand: () => number, initialScatter: boolean): void {
    const spread = (rand() + rand() - 1) * 0.46;
    spark.x = 0.56 + spread;
    spark.y = initialScatter ? 0.18 + rand() * 0.78 : 0.96 + rand() * 0.08;
    spark.tx0 = spark.x;
    spark.ty0 = spark.y;
    spark.tx1 = spark.x;
    spark.ty1 = spark.y;
    spark.tx2 = spark.x;
    spark.ty2 = spark.y;
    spark.vy = spark.hero ? 0.074 + rand() * 0.088 : 0.058 + rand() * 0.11;
    spark.size = spark.hero ? 3.2 + rand() * 2.4 : 1.4 + rand() * 2.4;
    spark.life = 3.6 + rand() * 4.8;
    spark.age = initialScatter ? rand() * spark.life : 0;
    spark.swirlFreq = 0.9 + rand() * 1.7;
    spark.swirlAmp = 0.018 + rand() * 0.036;
    spark.phase = rand() * Math.PI * 2;
  }

  // -------------------------------------------------------------------------
  // Main Render Orchestrator (Back -> Front Painter's Order)
  // -------------------------------------------------------------------------
  public render(frame: FrameContext): void {
    this.updateThunder(frame);

    this.drawAtmosphericSky(frame);
    this.drawCosmosLayer(frame);
    this.drawLunarAndClouds(frame);
    this.drawDawnRaysAndBirds(frame);
    this.drawHorizonsAndMist(frame);
    this.drawCabinCloudSea(frame);
    this.drawHorizonBokeh(frame);
    this.drawTrainStreaks(frame);
    this.drawOceanLayer(frame);
    this.drawStreamLayer(frame);
    this.drawAcousticSculpture(frame);
    this.drawFireplaceLayer(frame);
    this.drawFirefliesLayer(frame);
    this.drawCafeSteam(frame);
    this.drawWindLayer(frame);
    this.drawRainAndWindowGlass(frame);
    this.drawFinishingPass(frame);
  }

  // -------------------------------------------------------------------------
  // 1. Sky Gradient, Skylight Diffusion, Summer Lantern Mist & Thunder
  // -------------------------------------------------------------------------
  private updateThunder(frame: FrameContext): void {
    const thunderAmt = frame.vol.thunder;
    if (thunderAmt <= 0.02) {
      this.thunder.intensity *= Math.exp(-frame.realDt * 5.5);
      this.thunder.secondaryPending = false;
      return;
    }

    this.thunder.intensity *= Math.exp(-frame.realDt * 3.4);

    if (this.thunder.secondaryPending) {
      this.thunder.secondaryTimer -= frame.realDt;
      if (this.thunder.secondaryTimer <= 0) {
        this.thunder.secondaryPending = false;
        this.thunder.intensity = Math.max(
          this.thunder.intensity,
          (0.38 + this.liveRng() * 0.34) * (0.4 + thunderAmt * 0.6),
        );
      }
    }

    this.thunder.cooldown -= frame.dt;
    if (this.thunder.cooldown <= 0) {
      const baseInterval = 18 - thunderAmt * 8.5;
      this.thunder.cooldown = Math.max(5.5, baseInterval * (0.65 + this.liveRng() * 0.7));
      this.thunder.x = 0.18 + this.liveRng() * 0.64;
      this.thunder.y = 0.12 + this.liveRng() * 0.18;
      this.thunder.intensity = (0.45 + this.liveRng() * 0.4) * (0.35 + thunderAmt * 0.65);

      if (this.liveRng() < 0.65) {
        this.thunder.secondaryPending = true;
        this.thunder.secondaryTimer = 0.16 + this.liveRng() * 0.22;
      }
    }
  }

  private drawAtmosphericSky(frame: FrameContext): void {
    const { ctx, width, height, atmo, time, energy, px, py } = frame;

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0.0, rgbCss(atmo.zenith));
    grad.addColorStop(0.34, rgbCss(atmo.midSky));
    grad.addColorStop(0.56, rgbCss(atmo.horizon));
    grad.addColorStop(0.84, rgbCss(atmo.ground));
    grad.addColorStop(1.0, rgbCss(atmo.ground));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Wide nocturnal skylight / lunar atmospheric diffusion (far parallax ±3px)
    const skyPower = atmo.skylightStrength;
    if (skyPower > 0.02) {
      const sx = atmo.skylightPos[0] * width + px * 3;
      const sy = atmo.skylightPos[1] * height + py * 2.5;
      const maxDim = Math.max(width, height);
      const breathe = 1 + Math.sin(time * 0.22) * 0.025 + energy * 0.03;

      const haloR = maxDim * 0.44 * breathe;
      const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, haloR);
      const coreAlpha = 0.095 * skyPower;
      halo.addColorStop(0.0, rgbCss(atmo.accentCool, coreAlpha));
      halo.addColorStop(0.32, rgbCss(atmo.mist, coreAlpha * 0.48));
      halo.addColorStop(0.7, rgbCss(atmo.mist, coreAlpha * 0.13));
      halo.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);
    }

    // Subtle warm summer garden lantern haze near lower-right horizon
    if (atmo.summerLanternStrength > 0.03) {
      const lx = width * 0.78 + px * 5;
      const ly = height * 0.58 + py * 3.5;
      const lr = Math.max(width, height) * 0.34;
      const lGlow = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
      const la = 0.11 * atmo.summerLanternStrength;
      lGlow.addColorStop(0.0, `rgba(226, 192, 126, ${la.toFixed(3)})`);
      lGlow.addColorStop(0.45, `rgba(182, 152, 98, ${(la * 0.42).toFixed(3)})`);
      lGlow.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = lGlow;
      ctx.fillRect(0, height * 0.22, width, height * 0.78);
    }

    // Subtle atmospheric horizon mist lift band
    const hY = height * 0.51 + py * 3;
    const bandH = height * 0.24;
    const hGrad = ctx.createLinearGradient(0, hY - bandH, 0, hY + bandH * 0.7);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(0.52, rgbCss(atmo.mist, 0.052 + atmo.fogDensity * 0.036));
    hGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, hY - bandH, width, bandH * 1.7);

    // Distant sheet-lightning luminescence diffused behind upper clouds
    if (this.thunder.intensity > 0.008) {
      const lx = this.thunder.x * width + px * 3;
      const ly = this.thunder.y * height + py * 2;
      const lr = Math.max(width, height) * 0.56;
      const peak = Math.min(0.24, this.thunder.intensity * 0.26);
      const lGrad = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
      lGrad.addColorStop(0.0, `rgba(218, 228, 240, ${peak.toFixed(3)})`);
      lGrad.addColorStop(0.36, `rgba(176, 194, 214, ${(peak * 0.44).toFixed(3)})`);
      lGrad.addColorStop(0.75, `rgba(130, 148, 172, ${(peak * 0.1).toFixed(3)})`);
      lGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = lGrad;
      ctx.fillRect(0, 0, width, height * 0.72);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Deep-Field Astronomical Starscape, Milky Way Dust Veil & Meteors
  // -------------------------------------------------------------------------
  private drawCosmosLayer(frame: FrameContext): void {
    const { ctx, width, height, time, dt, atmo, vol, energy, textures, px, py } = frame;
    const effectiveRain = Math.min(1, vol.rain + vol.rainRoof * 0.85);
    const cloudCover = Math.min(0.85, effectiveRain * 0.65);
    const visibility = Math.max(
      atmo.ambientStars * (1 - cloudCover * 0.7),
      Math.max(vol.spaceDrone, vol.cabin * 0.7) * (1 - cloudCover * 0.22),
    );
    if (visibility <= 0.02) return;

    const starOffX = px * 3.0;
    const starOffY = py * 2.5;

    const dustPower = Math.max(vol.spaceDrone * 1.05, Math.max(0, atmo.ambientStars - 0.48) * 1.35);
    if (dustPower > 0.04) {
      const mwStartX = width * 0.04 + starOffX;
      const mwStartY = height * 0.72 + starOffY;
      const mwEndX = width * 0.96 + starOffX;
      const mwEndY = height * 0.05 + starOffY;
      const dx = mwEndX - mwStartX;
      const dy = mwEndY - mwStartY;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < this.milkyWay.length; i++) {
        const c = this.milkyWay[i];
        if (c.isDarkRift) continue;
        const drift = Math.sin(time * 0.04 + c.driftPhase) * 0.012;
        const cx = mwStartX + dx * (c.t + drift) - dy * c.offset;
        const cy = mwStartY + dy * (c.t + drift) + dx * c.offset;
        const sw = width * 0.26 * c.scale;
        const sh = sw * 0.5;

        ctx.globalAlpha = Math.min(0.22, c.alpha * dustPower * (1 + energy * 0.14));
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.56);
        const sprite = c.t < 0.35 ? textures.mistWarm : textures.mistCool;
        ctx.drawImage(sprite, -sw * 0.5, -sh * 0.5, sw, sh);
        ctx.restore();
      }
      ctx.restore();

      // Subtle dark Great Rift lanes
      ctx.save();
      for (let i = 0; i < this.milkyWay.length; i++) {
        const c = this.milkyWay[i];
        if (!c.isDarkRift) continue;
        const cx = mwStartX + dx * c.t - dy * c.offset;
        const cy = mwStartY + dy * c.t + dx * c.offset;
        const sw = width * 0.18 * c.scale;
        const sh = sw * 0.34;
        ctx.globalAlpha = Math.min(0.45, c.alpha * dustPower);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.56);
        ctx.drawImage(textures.darkRiftPuff, -sw * 0.5, -sh * 0.5, sw, sh);
        ctx.restore();
      }
      ctx.restore();

      const galCount = Math.floor(this.galacticStars.length * frame.density);
      for (let i = 0; i < galCount; i++) {
        const gs = this.galacticStars[i];
        const sx = gs.x * width + starOffX;
        const sy = gs.y * height + starOffY;
        if (sy > height * 0.72) continue;
        const horizonFade = sy > height * 0.52 ? Math.max(0, 1 - (sy / height - 0.52) / 0.2) : 1;
        const shimmer = 0.78 + 0.22 * Math.sin(time * 0.9 + gs.phase);
        const a = gs.alpha * shimmer * dustPower * horizonFade;
        if (a < 0.025) continue;
        ctx.fillStyle = `rgba(218,228,242,${Math.min(0.65, a).toFixed(3)})`;
        ctx.fillRect(sx, sy, gs.radius * 1.4, gs.radius * 1.4);
      }
    }

    // Multi-magnitude pinpoint stars (always keep all mag 1–3; scale mag-4 tapestry by density)
    const twinkleEnergy = 1 + energy * 0.2;
    const starCount = Math.min(this.stars.length, 160 + Math.floor((this.stars.length - 160) * frame.density));

    // Pass 1: Batched optical glow halos for mag 1 & 2 stars (single ctx.save/restore!)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 45; i++) {
      const s = this.stars[i];
      const horizonFade = s.y > 0.5 ? Math.max(0, 1 - (s.y - 0.5) / 0.24) : 1;
      const twinkle = 0.72 + 0.28 * Math.sin(time * s.twinkleSpeed + s.twinklePhase);
      const clampedA = Math.min(0.98, s.baseAlpha * twinkle * visibility * horizonFade * twinkleEnergy);
      if (clampedA <= 0.24) continue;

      const sx = s.x * width + starOffX;
      const sy = s.y * height + starOffY;
      const glowSize = s.magTier === 1 ? s.radius * 11.5 : s.radius * 6.5;
      ctx.globalAlpha = clampedA * (s.magTier === 1 ? 0.62 : 0.34);
      ctx.drawImage(
        s.warm ? textures.starGlowWarm : textures.starGlowCool,
        sx - glowSize * 0.5,
        sy - glowSize * 0.5,
        glowSize,
        glowSize,
      );
    }
    ctx.restore();

    // Pass 2: Pinpoint star cores + zero-allocation 2-pass diffraction hairlines on top 7 stars
    for (let i = 0; i < starCount; i++) {
      const s = this.stars[i];
      const horizonFade = s.y > 0.5 ? Math.max(0, 1 - (s.y - 0.5) / 0.24) : 1;
      const twinkle = 0.72 + 0.28 * Math.sin(time * s.twinkleSpeed + s.twinklePhase);
      const alpha = s.baseAlpha * twinkle * visibility * horizonFade * twinkleEnergy;
      if (alpha < 0.02) continue;

      const clampedA = Math.min(0.98, alpha);
      const sx = s.x * width + starOffX;
      const sy = s.y * height + starOffY;

      ctx.fillStyle = `rgba(${s.color},${clampedA.toFixed(3)})`;
      if (s.magTier === 4) {
        const sz = s.radius * 1.75;
        ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, s.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (s.magTier === 1 && clampedA > 0.35) {
        const arm = s.radius * 6.4;
        const innerArm = arm * 0.48;
        ctx.lineWidth = 0.65;

        ctx.strokeStyle = `rgba(${s.color},${(clampedA * 0.16).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${s.color},${(clampedA * 0.38).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(sx - innerArm, sy);
        ctx.lineTo(sx + innerArm, sy);
        ctx.moveTo(sx, sy - innerArm);
        ctx.lineTo(sx, sy + innerArm);
        ctx.stroke();
      }
    }

    // Rare graceful shooting stars
    if (dustPower > 0.14) {
      if (!this.meteor.active) {
        this.meteor.cooldown -= dt;
        if (this.meteor.cooldown <= 0) {
          this.meteor.active = true;
          this.meteor.age = 0;
          this.meteor.duration = 1.15 + this.liveRng() * 0.35;
          this.meteor.x = 0.48 + this.liveRng() * 0.44;
          this.meteor.y = 0.05 + this.liveRng() * 0.2;
          const speed = 0.25 + this.liveRng() * 0.11;
          this.meteor.vx = -speed;
          this.meteor.vy = speed * (0.34 + this.liveRng() * 0.22);
          this.meteor.length = 0.09 + this.liveRng() * 0.06;
          this.meteor.cooldown = 11.5 + this.liveRng() * 6.0;
        }
      } else {
        this.meteor.age += dt;
        this.meteor.x += this.meteor.vx * dt;
        this.meteor.y += this.meteor.vy * dt;
        const p = this.meteor.age / this.meteor.duration;
        if (p >= 1) {
          this.meteor.active = false;
        } else {
          const env = Math.sin(p * Math.PI);
          const hx = this.meteor.x * width + starOffX;
          const hy = this.meteor.y * height + starOffY;
          const tailScale = this.meteor.length * (0.65 + 0.35 * env);
          const tx = hx - this.meteor.vx * tailScale * width * 2.3;
          const ty = hy - this.meteor.vy * tailScale * height * 2.3;

          const headA = 0.88 * env * Math.min(1, dustPower * 1.15);
          const mGrad = ctx.createLinearGradient(hx, hy, tx, ty);
          mGrad.addColorStop(0.0, `rgba(252, 253, 255, ${headA.toFixed(3)})`);
          mGrad.addColorStop(0.22, `rgba(210, 228, 246, ${(headA * 0.5).toFixed(3)})`);
          mGrad.addColorStop(1.0, 'rgba(176, 198, 224, 0)');

          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          ctx.strokeStyle = mGrad;
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          const hSize = 11 * env;
          ctx.globalAlpha = headA * 0.75;
          ctx.drawImage(textures.starGlowCool, hx - hSize * 0.5, hy - hSize * 0.5, hSize, hSize);
          ctx.restore();
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. Poetic Nocturnal Moon & Organic Multi-Puff Silver-Rimmed Night Clouds
  // -------------------------------------------------------------------------
  private drawLunarAndClouds(frame: FrameContext): void {
    const { ctx, width, height, dt, time, atmo, vol, textures, px, py } = frame;
    const effectiveRain = Math.min(1, vol.rain + vol.rainRoof * 0.85);
    const moonVis = atmo.moonDiscStrength * Math.max(0.15, 1 - effectiveRain * 0.65);
    if (moonVis <= 0.03) return;

    const mx = atmo.skylightPos[0] * width + px * 3.5;
    const my = atmo.skylightPos[1] * height + py * 2.8;
    const minDim = Math.min(width, height);
    const spriteSize = Math.max(120, Math.min(205, minDim * 0.19));

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = Math.min(0.95, moonVis);
    ctx.drawImage(
      textures.lunarDisc,
      mx - spriteSize * 0.5,
      my - spriteSize * 0.5,
      spriteSize,
      spriteSize,
    );
    ctx.restore();

    // Organic multi-puff feathered clouds veiling the moon naturally (ZERO flat horizontal bars)
    const windMul = 1 + vol.wind * 1.6;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < this.moonClouds.length; i++) {
      const cl = this.moonClouds[i];
      cl.x += cl.speed * windMul * dt;
      if (cl.x > 1.26) cl.x = -0.26;

      const cx = cl.x * width + px * 4.8;
      const cy = (cl.y + Math.sin(time * 0.14 + cl.phase) * 0.008) * height + py * 3.4;
      // Preserve natural organic 1.9:1 cumulus cloud proportions (never flat thin strips!)
      const drawW = Math.max(240, width * 0.25 * cl.scale);
      const drawH = drawW * 0.53;

      const dxMoon = (cx - mx) / (width * 0.24);
      const dyMoon = (cy - my) / (height * 0.2);
      const nearMoon = Math.exp(-(dxMoon * dxMoon + dyMoon * dyMoon) * 0.72);

      const sprite = cl.variant === 0 ? textures.cloudClusterA : textures.cloudClusterB;
      ctx.globalAlpha = Math.min(0.75, cl.alpha * moonVis * (0.28 + nearMoon * 0.92));
      ctx.drawImage(sprite, cx - drawW * 0.5, cy - drawH * 0.5, drawW, drawH);
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 4. Morning Dawn Atmospheric Light Rays & Distant Gliding Birds (`birds`)
  // -------------------------------------------------------------------------
  private drawDawnRaysAndBirds(frame: FrameContext): void {
    const { ctx, width, height, dt, time, vol, px, py } = frame;
    const birdsAmt = vol.birds;
    if (birdsAmt <= 0.02) return;

    // 4a. Whisper-soft diagonal dawn light shafts slanting through morning mist (3-4% alpha)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < DAWN_RAY_ORIGINS.length; i++) {
      const rx = DAWN_RAY_ORIGINS[i] * width + px * 4.5;
      const sway = Math.sin(time * 0.18 + i * 1.4) * 16;
      const topW = width * (0.045 + (i % 2) * 0.025);
      const botW = topW * 2.4;
      const slantX = -width * 0.26;
      const rayH = height * 0.72;
      const peakA = (0.026 + (i === 1 ? 0.014 : 0.006)) * birdsAmt;

      const grad = ctx.createLinearGradient(rx, 0, rx + slantX * 0.65, rayH);
      grad.addColorStop(0.0, `rgba(244, 226, 192, ${peakA.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(234, 214, 178, ${(peakA * 0.55).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(220, 200, 168, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(rx - topW * 0.5 + sway, -10);
      ctx.lineTo(rx + topW * 0.5 + sway, -10);
      ctx.lineTo(rx + slantX + botW * 0.5 + sway, rayH);
      ctx.lineTo(rx + slantX - botW * 0.5 + sway, rayH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 4b. Tiny distant silhouetted woodland birds gliding peacefully high across the horizon
    const activeBirds = Math.max(2, Math.round(birdsAmt * this.birds.length));
    ctx.save();
    ctx.strokeStyle = `rgba(14, 22, 19, ${(0.55 * Math.min(1, birdsAmt * 1.2)).toFixed(3)})`;
    ctx.lineCap = 'round';

    for (let i = 0; i < activeBirds; i++) {
      const b = this.birds[i];
      b.x -= b.speed * (0.75 + birdsAmt * 0.45) * dt;
      if (b.x < -0.06) {
        b.x = 1.08 + this.liveRng() * 0.14;
        b.y = 0.16 + this.liveRng() * 0.22;
      }

      const bx = b.x * width + px * 5.2;
      const by = b.y * height + Math.sin(time * 0.9 + b.phase) * b.bobAmp + py * 3.5;
      const flap = Math.sin(time * b.flapSpeed + b.phase);
      const wingLift = flap * (b.wingSpan * 0.42);
      const span = b.wingSpan;

      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(bx - span, by - wingLift);
      ctx.quadraticCurveTo(bx - span * 0.45, by - Math.abs(wingLift) * 0.45 - 1.5, bx, by);
      ctx.quadraticCurveTo(bx + span * 0.45, by - Math.abs(wingLift) * 0.45 - 1.5, bx + span, by - wingLift);
      ctx.stroke();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 5. Mood Horizons (Telephoto Skyline, Evergreen Ridges, Coastal Cape, Train)
  // -------------------------------------------------------------------------
  private drawHorizonsAndMist(frame: FrameContext): void {
    const { ctx, width, height, dt, time, atmo, vol, px, py } = frame;

    const trainSpeed = vol.train * 0.16;
    this.ridgeScroll += (0.0014 + trainSpeed) * dt;

    const oceanAtten = Math.max(0.18, 1 - vol.ocean * 0.82);

    if (atmo.skylineStrength > 0.02) {
      this.silhouettes.drawRainySkyline(
        ctx,
        width,
        height,
        time,
        atmo,
        atmo.skylineStrength * oceanAtten,
        this.thunder.intensity,
        px,
        py,
        frame.textures.starGlowWarm,
        frame.textures.starGlowCool,
        () => this.drawMistGroup(frame, 0),
      );
    }

    const evergreenAlpha = atmo.evergreenStrength * oceanAtten;
    if (evergreenAlpha > 0.02) {
      this.silhouettes.drawEvergreenRidges(
        ctx,
        width,
        height,
        atmo,
        evergreenAlpha,
        this.ridgeScroll,
        this.thunder.intensity,
        px,
        py,
        (mistIdx) => this.drawMistGroup(frame, mistIdx as 0 | 1),
      );
    } else if (atmo.skylineStrength <= 0.02) {
      this.drawMistGroup(frame, 0);
      this.drawMistGroup(frame, 1);
    } else {
      this.drawMistGroup(frame, 1);
    }

    if (atmo.headlandStrength > 0.02 || vol.ocean > 0.15) {
      const headlandAlpha = Math.max(atmo.headlandStrength, vol.ocean * 0.72);
      this.silhouettes.drawCoastalHeadland(
        ctx,
        width,
        height,
        height * 0.5,
        atmo,
        headlandAlpha,
        px,
        py,
      );
    }

    if (vol.train > 0.05) {
      this.silhouettes.drawTrainPoles(ctx, width, height, dt, vol.train, atmo, px, py);
    }
  }

  private selectMistSprite(frame: FrameContext): HTMLCanvasElement {
    const [r, g, b] = frame.atmo.mist;
    if (r - b > 14) return frame.textures.mistWarm;
    if (g > b + 4 && g > r + 4) return frame.textures.mistSage;
    return frame.textures.mistCool;
  }

  private drawMistGroup(frame: FrameContext, layer: 0 | 1): void {
    const { ctx, width, height, dt, time, atmo, vol, px, py } = frame;
    const effectiveRain = Math.min(1, vol.rain + vol.rainRoof * 0.8);
    const density = Math.min(1.25, atmo.fogDensity + vol.wind * 0.35 + effectiveRain * 0.22);
    if (density <= 0.03) return;

    const mistSprite = this.selectMistSprite(frame);
    const windBoost = 1 + vol.wind * 2.4 + vol.train * 3.8;
    const parallaxMul = layer === 0 ? 5.5 : 8.5;

    ctx.save();
    for (let i = 0; i < this.mistPuffs.length; i++) {
      const p = this.mistPuffs[i];
      if (p.layer !== layer) continue;

      p.x += p.speed * windBoost * dt;
      if (p.x > 1.32) p.x = -0.32;

      const xPos = p.x * width + px * parallaxMul;
      const yPos =
        (p.y + Math.sin(time * 0.16 + p.phase) * 0.012) * height + py * (parallaxMul * 0.65);
      const drawW = width * 0.38 * p.scaleX;
      const drawH = height * 0.24 * p.scaleY;

      ctx.globalAlpha = p.alpha * density;
      ctx.drawImage(mistSprite, xPos - drawW * 0.5, yPos - drawH * 0.5, drawW, drawH);
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 6. High-Altitude Moonlit Cloud-Sea Strata (`cabin` — 35,000ft Midnight Cruise)
  // -------------------------------------------------------------------------
  private drawCabinCloudSea(frame: FrameContext): void {
    const { ctx, width, height, dt, vol, textures, px, py } = frame;
    const cabinAmt = vol.cabin;
    if (cabinAmt <= 0.03) return;

    // Soft silver airglow band along the stratospheric cloud deck horizon
    const deckY = height * 0.56 + py * 4;
    const airGrad = ctx.createLinearGradient(0, deckY - 60, 0, deckY + 120);
    airGrad.addColorStop(0.0, 'rgba(176, 198, 224, 0)');
    airGrad.addColorStop(0.46, `rgba(182, 202, 226, ${(0.085 * cabinAmt).toFixed(3)})`);
    airGrad.addColorStop(1.0, 'rgba(16, 22, 34, 0)');
    ctx.fillStyle = airGrad;
    ctx.fillRect(0, deckY - 60, width, 180);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < this.cabinClouds.length; i++) {
      const cc = this.cabinClouds[i];
      cc.x -= cc.speed * (0.7 + cabinAmt * 0.6) * dt;
      if (cc.x < -0.35) cc.x = 1.32;

      const cx = cc.x * width + px * (5 + (i / 16) * 6);
      const cy = cc.y * height + py * (4 + (i / 16) * 4);
      const w = width * 0.34 * cc.scaleX;
      const h = height * 0.24 * cc.scaleY;
      const sprite = cc.variant === 0 ? textures.cloudClusterA : textures.cloudClusterB;

      ctx.globalAlpha = cc.alpha * cabinAmt;
      ctx.drawImage(sprite, cx - w * 0.5, cy - h * 0.5, w, h);
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 7. Leica/Zeiss 50mm f/1.4 Optical Bokeh (Cafe, Rainy Window & Summer Lanterns)
  // -------------------------------------------------------------------------
  private drawHorizonBokeh(frame: FrameContext): void {
    const { ctx, width, height, time, atmo, vol, energy, textures, px, py } = frame;
    const ambientBokeh = atmo.distantWindowBokeh;
    const cafeBokeh = vol.cafe;
    if (ambientBokeh <= 0.03 && cafeBokeh <= 0.03) return;

    const minDim = Math.min(width, height);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < this.bokehOrbs.length; i++) {
      const orb = this.bokehOrbs[i];
      const strength = orb.cafeOnly ? cafeBokeh : Math.max(ambientBokeh, cafeBokeh * 0.94);
      if (strength <= 0.03) continue;

      const parallaxShift = 11.5 * orb.depthMul;
      const ox =
        (orb.x + Math.sin(time * 0.18 + orb.phase) * orb.driftX * 3.2) * width +
        px * parallaxShift;
      const oy =
        (orb.y + Math.cos(time * 0.15 + orb.phase * 1.3) * orb.driftY * 3.2) * height +
        py * (parallaxShift * 0.72);
      const pulse = 0.84 + 0.16 * Math.sin(time * orb.pulseSpeed + orb.phase) + energy * 0.1;
      const size = minDim * orb.radius * 2 * (0.94 + 0.06 * pulse);

      const sprite =
        orb.variant === 0
          ? textures.bokehWarmDisc
          : orb.variant === 1
            ? textures.bokehWarmHex
            : orb.variant === 2
              ? textures.bokehCopperDisc
              : textures.bokehIvoryDisc;

      ctx.globalAlpha = Math.min(0.76, orb.alpha * strength * pulse);
      ctx.drawImage(sprite, ox - size * 0.5, oy - size * 0.5, size, size);
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 8. Night Train Anamorphic Passing Sodium-Vapor Horizon Light Streaks
  // -------------------------------------------------------------------------
  private drawTrainStreaks(frame: FrameContext): void {
    const { ctx, width, height, dt, vol, px, py } = frame;
    const trainAmt = vol.train;
    if (trainAmt <= 0.02) return;

    const speedFactor = 0.65 + trainAmt * 0.78;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'round';

    for (let i = 0; i < this.trainStreaks.length; i++) {
      const s = this.trainStreaks[i];
      s.x -= s.speed * speedFactor * dt;
      if (s.x + s.length < -0.15) {
        s.x = 1.15 + this.liveRng() * 0.45;
      }

      const tierParallax = s.tier === 0 ? 4.5 : s.tier === 1 ? 7.5 : 11;
      const x0 = s.x * width + px * tierParallax;
      const span = s.length * (0.75 + trainAmt * 0.45) * width;
      const x1 = x0 + span;
      const y = s.y * height + py * (tierParallax * 0.6);

      const rgb =
        s.warmth === 1
          ? '236,184,112'
          : s.warmth === 0
            ? '228,234,242'
            : '212,126,64';

      const a = s.alpha * trainAmt;

      ctx.strokeStyle = `rgba(${rgb},${(a * 0.26).toFixed(3)})`;
      ctx.lineWidth = s.thickness * 3.5;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(${rgb},${(a * 0.54).toFixed(3)})`;
      ctx.lineWidth = s.thickness * 1.65;
      ctx.beginPath();
      ctx.moveTo(x0 + span * 0.14, y);
      ctx.lineTo(x1 - span * 0.14, y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(${rgb},${(a * 0.92).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.75, s.thickness * 0.72);
      ctx.beginPath();
      ctx.moveTo(x0 + span * 0.28, y);
      ctx.lineTo(x1 - span * 0.28, y);
      ctx.stroke();
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 9. Perspective Foreshortened Ocean Surface & Seamless Horizon Haze
  // -------------------------------------------------------------------------
  private drawOceanLayer(frame: FrameContext): void {
    const { ctx, width, height, time, atmo, vol, energy, px, py } = frame;
    const oceanAmt = vol.ocean;
    if (oceanAmt <= 0.02) return;

    const horizonY = height * 0.5 + py * 4.5;
    const waterDepth = height - horizonY + 24;

    const seaGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    seaGrad.addColorStop(0.0, rgbCss(atmo.horizon, 0.34 * oceanAmt));
    seaGrad.addColorStop(0.14, `rgba(10, 17, 26, ${(0.76 * oceanAmt).toFixed(3)})`);
    seaGrad.addColorStop(1.0, `rgba(5, 9, 15, ${(0.92 * oceanAmt).toFixed(3)})`);
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, horizonY, width, waterDepth);

    // True perspective-foreshortened ocean wave interference bands (scales cleanly in eco mode)
    const isEco = frame.density < 0.85;
    const bandCount = isEco ? 14 : 20;
    const step = isEco ? Math.max(24, Math.floor(width / 44)) : Math.max(18, Math.floor(width / 60));
    const swell = 1 + energy * 0.26 + vol.wind * 0.34;
    const moonX = atmo.skylightPos[0] * width + px * 5.0;

    for (let b = 0; b < bandCount; b++) {
      const linearT = (b + 0.5) / bandCount;
      const depthT = Math.pow(linearT, 1.85);
      const yBase = horizonY + depthT * waterDepth * 0.94;
      const amp = (0.85 + depthT * 8.2) * swell;
      const freq1 = (0.0085 - depthT * 0.0052) * (1280 / Math.max(640, width));
      const freq2 = freq1 * 2.18;
      const phase1 = time * (0.36 + b * 0.045) + b * 1.15;
      const phase2 = -time * (0.24 + b * 0.032) + b * 2.05;
      const bandPx = px * (4.5 + depthT * 6.5);

      if (b % 3 === 1 || b >= bandCount - 4) {
        ctx.beginPath();
        ctx.moveTo(-16, height + 20);
        for (let x = -16; x <= width + 16 + step; x += step) {
          const sx = x - bandPx;
          const y =
            yBase +
            Math.sin(sx * freq1 + phase1) * amp +
            Math.sin(sx * freq2 + phase2) * (amp * 0.42);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width + 16 + step, height + 20);
        ctx.closePath();
        const bodyA = (0.14 + depthT * 0.22) * oceanAmt;
        const bodyR = Math.round(7 + (1 - depthT) * 9);
        const bodyG = Math.round(13 + (1 - depthT) * 14);
        const bodyB = Math.round(21 + (1 - depthT) * 19);
        ctx.fillStyle = `rgba(${bodyR},${bodyG},${bodyB},${bodyA.toFixed(3)})`;
        ctx.fill();
      }

      ctx.beginPath();
      for (let x = -16; x <= width + 16 + step; x += step) {
        const sx = x - bandPx;
        const y =
          yBase +
          Math.sin(sx * freq1 + phase1) * amp +
          Math.sin(sx * freq2 + phase2) * (amp * 0.42);
        if (x === -16) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const crestAlpha = (0.028 + (1 - depthT * 0.45) * 0.052) * oceanAmt;
      ctx.strokeStyle = rgbCss(atmo.accentCool, crestAlpha);
      ctx.lineWidth = 0.55 + depthT * 0.72;
      ctx.stroke();
    }

    // Feathered elliptical moonlight reflection wash clipped cleanly to water surface (ZERO hard edges)
    const lunarStrength = oceanAmt * (0.42 + atmo.skylightStrength * 0.58);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, width, waterDepth);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';

    const drawFeatheredWaterGlow = (cy: number, rx: number, ry: number, peakAlpha: number) => {
      if (peakAlpha < 0.004 || rx <= 1 || ry <= 1) return;
      ctx.save();
      ctx.translate(moonX, cy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      grad.addColorStop(0.0, rgbCss(atmo.accentCool, peakAlpha));
      grad.addColorStop(0.36, rgbCss(atmo.accentCool, peakAlpha * 0.52));
      grad.addColorStop(0.7, rgbCss(atmo.accentCool, peakAlpha * 0.14));
      grad.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawFeatheredWaterGlow(horizonY + waterDepth * 0.025, width * 0.12, waterDepth * 0.22, 0.17 * lunarStrength);
    drawFeatheredWaterGlow(horizonY + waterDepth * 0.24, width * 0.21, waterDepth * 0.44, 0.082 * lunarStrength);
    drawFeatheredWaterGlow(horizonY + waterDepth * 0.56, width * 0.3, waterDepth * 0.54, 0.036 * lunarStrength);

    ctx.lineCap = 'round';
    const glintCount = Math.floor(this.oceanGlints.length * frame.density);
    for (let i = 0; i < glintCount; i++) {
      const g = this.oceanGlints[i];
      const y = horizonY + 3 + Math.pow(g.v, 1.48) * (waterDepth * 0.88);
      const coneHalfWidth = width * (0.028 + g.v * 0.125);
      const sway = Math.sin(time * 0.72 + g.phase) * (3 + g.v * 15);
      const cx = moonX + g.u * coneHalfWidth + sway + px * (g.v * 5.0);

      const shimmerWave = Math.sin(time * g.speed + g.phase);
      const sparkle = Math.pow(0.5 + 0.5 * shimmerWave, 2.3) * g.shimmer;
      const distFade = Math.pow(Math.max(0, 1 - Math.abs(g.u) * 0.82), 1.35);
      const alpha = (0.075 + sparkle * 0.42) * distFade * lunarStrength * (1 + energy * 0.18);
      if (alpha < 0.018) continue;

      const halfW = g.width * (0.5 + 0.5 * sparkle);
      const lw = 0.65 + g.v * 1.15;

      ctx.strokeStyle = rgbCss(atmo.accentCool, alpha * 0.4);
      ctx.lineWidth = lw * 1.45;
      ctx.beginPath();
      ctx.moveTo(cx - halfW, y);
      ctx.lineTo(cx + halfW, y);
      ctx.stroke();

      ctx.strokeStyle = rgbCss(atmo.accentCool, alpha * 0.94);
      ctx.lineWidth = lw * 0.76;
      ctx.beginPath();
      ctx.moveTo(cx - halfW * 0.46, y);
      ctx.lineTo(cx + halfW * 0.46, y);
      ctx.stroke();
    }

    ctx.restore();

    // Seamless atmospheric horizon mist feather melting sky & sea together (Hiroshi Sugimoto finish)
    const seamH = 34;
    const seamGrad = ctx.createLinearGradient(0, horizonY - seamH, 0, horizonY + seamH);
    seamGrad.addColorStop(0.0, rgbCss(atmo.horizon, 0));
    seamGrad.addColorStop(0.48, rgbCss(atmo.mist, 0.085 * oceanAmt));
    seamGrad.addColorStop(1.0, rgbCss(atmo.horizon, 0));
    ctx.fillStyle = seamGrad;
    ctx.fillRect(0, horizonY - seamH, width, seamH * 2);
  }

  // -------------------------------------------------------------------------
  // 10. Mountain Stream Braided Ripples & Sparkling Caustic Light Lace
  // -------------------------------------------------------------------------
  private drawStreamLayer(frame: FrameContext): void {
    const { ctx, width, height, dt, time, atmo, vol, energy, px, py } = frame;
    const streamAmt = vol.stream;
    if (streamAmt <= 0.02) return;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'round';

    const filCount = Math.max(8, Math.floor(this.streamFilaments.length * frame.density));
    for (let i = 0; i < filCount; i++) {
      const f = this.streamFilaments[i];
      f.x += f.speed * (0.7 + streamAmt * 0.6) * dt;
      if (f.x - f.length > 1.1) {
        f.x = -0.18 - this.liveRng() * 0.15;
      }

      const x0 = f.x * width + px * 8.5;
      const segW = f.length * width;
      const yBase = f.y * height + py * 5.5;
      const alpha =
        f.alpha * streamAmt * (0.85 + 0.15 * Math.sin(time * 0.9 + f.phase) + energy * 0.2);

      // 2-pass feathered caustic curve (zero per-filament gradient allocations)
      const samples = 12;
      ctx.strokeStyle = rgbCss(atmo.accentCool, alpha * 0.45);
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      for (let s = 0; s <= samples; s++) {
        const t = s / samples;
        const fx = x0 + t * segW;
        const fy =
          yBase +
          Math.sin(fx * f.freq + time * 1.35 + f.phase) * f.amplitude +
          Math.cos(fx * f.freq * 1.9 - time * 0.85) * (f.amplitude * 0.35);
        if (s === 0) ctx.moveTo(fx, fy);
        else ctx.lineTo(fx, fy);
      }
      ctx.stroke();

      ctx.strokeStyle = rgbCss(atmo.accentCool, alpha * 0.88);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let s = 2; s <= samples - 2; s++) {
        const t = s / samples;
        const fx = x0 + t * segW;
        const fy =
          yBase +
          Math.sin(fx * f.freq + time * 1.35 + f.phase) * f.amplitude +
          Math.cos(fx * f.freq * 1.9 - time * 0.85) * (f.amplitude * 0.35);
        if (s === 2) ctx.moveTo(fx, fy);
        else ctx.lineTo(fx, fy);
      }
      ctx.stroke();
    }

    const spCount = Math.max(12, Math.floor(this.streamSparkles.length * frame.density));
    for (let i = 0; i < spCount; i++) {
      const sp = this.streamSparkles[i];
      sp.x += sp.speed * (0.65 + streamAmt * 0.7) * dt;
      if (sp.x > 1.05) {
        sp.x = -0.05;
        sp.y = 0.54 + this.liveRng() * 0.23;
      }

      const glint = Math.pow(0.5 + 0.5 * Math.sin(time * 3.1 + sp.phase), 4.0);
      const a = glint * 0.42 * streamAmt * (1 + energy * 0.25);
      if (a < 0.03) continue;

      const sx = sp.x * width + px * 9.0;
      const sy = sp.y * height + py * 6.0;
      const arm = sp.size * (2.2 + glint * 2.4);

      ctx.strokeStyle = rgbCss(atmo.accentCool, a);
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(sx - arm, sy);
      ctx.lineTo(sx + arm, sy);
      ctx.moveTo(sx, sy - arm * 0.55);
      ctx.lineTo(sx, sy + arm * 0.55);
      ctx.stroke();
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 11. Generative Acoustic Sculpture (White/Pink/Brown/Green/Fan/Cabin/Alpha/Vinyl/Clock)
  //     + Exquisite Expanding Silver-Brass Resonance Ripples (windChime / singingBowl / keyboard)
  // -------------------------------------------------------------------------
  private drawAcousticSculpture(frame: FrameContext): void {
    const { ctx, width, height, dt, time, realTime, vol, energy, px, py } = frame;

    const wN = vol.whiteNoise;
    const pN = vol.pinkNoise;
    const bN = vol.brownNoise;
    const gN = vol.greenNoise;
    const fan = vol.fan;
    const cabin = vol.cabin;
    const alphaW = vol.alphaWave;
    const vinyl = vol.vinyl;
    const clock = vol.clock;

    const noiseField = Math.min(
      1,
      Math.max(wN, pN, bN, gN, fan * 0.82, cabin * 0.72, alphaW * 0.9, clock * 0.55, vinyl * 0.45),
    );

    // 11a. Museum-grade 7-strand silk topographic acoustic contour waves
    if (noiseField > 0.02) {
      // Blend refined metallic silk palette from the exact active noise color
      const sumW =
        wN + pN + bN + gN + fan * 0.8 + cabin * 0.7 + alphaW * 0.9 + clock * 0.5 + vinyl * 0.5 + 1e-4;
      const r = Math.round(
        (wN * 234 +
          pN * 230 +
          bN * 212 +
          gN * 168 +
          fan * 0.8 * 214 +
          cabin * 0.7 * 204 +
          alphaW * 0.9 * 222 +
          clock * 0.5 * 226 +
          vinyl * 0.5 * 220) /
          sumW,
      );
      const g = Math.round(
        (wN * 240 +
          pN * 206 +
          bN * 176 +
          gN * 202 +
          fan * 0.8 * 222 +
          cabin * 0.7 * 216 +
          alphaW * 0.9 * 216 +
          clock * 0.5 * 198 +
          vinyl * 0.5 * 194) /
          sumW,
      );
      const b = Math.round(
        (wN * 246 +
          pN * 202 +
          bN * 134 +
          gN * 186 +
          fan * 0.8 * 232 +
          cabin * 0.7 * 234 +
          alphaW * 0.9 * 202 +
          clock * 0.5 * 158 +
          vinyl * 0.5 * 156) /
          sumW,
      );

      const strands = 7;
      const centerY = height * 0.48 + py * 4;
      const step = frame.density < 0.85 ? Math.max(22, Math.floor(width / 54)) : Math.max(16, Math.floor(width / 76));
      const flowSpeedBoost = 1 + fan * 0.75 + cabin * 0.35;
      const clockBeat =
        clock > 0.04 ? Math.pow(Math.max(0, Math.cos(realTime * Math.PI)), 10) * clock * 0.35 : 0;
      const alphaPulse = alphaW > 0.04 ? 1 + Math.sin(time * 1.45) * 0.16 * alphaW : 1;

      // Single shared horizontal fade gradient reused across all 7 silk strands
      const sharedGrad = ctx.createLinearGradient(width * 0.07, 0, width * 0.93, 0);
      sharedGrad.addColorStop(0.0, `rgba(${r},${g},${b},0)`);
      sharedGrad.addColorStop(0.2, `rgba(${r},${g},${b},0.62)`);
      sharedGrad.addColorStop(0.5, `rgba(${r},${g},${b},1)`);
      sharedGrad.addColorStop(0.8, `rgba(${r},${g},${b},0.62)`);
      sharedGrad.addColorStop(1.0, `rgba(${r},${g},${b},0)`);

      ctx.save();
      ctx.strokeStyle = sharedGrad;
      for (let s = 0; s < strands; s++) {
        const distFromCenter = Math.abs(s - 3) / 3;
        const offset = (s - 3) * 11.5;
        const centerBoost = s === 3 ? 1 + clockBeat : 1;
        const baseA =
          (0.036 + (1 - distFromCenter) * 0.078) *
          noiseField *
          (0.84 + energy * 0.46) *
          centerBoost;
        const amp =
          (3.4 + (1 - distFromCenter * 0.4) * 7.2) *
          (0.62 + noiseField * 0.44 + energy * 0.85) *
          alphaPulse;
        const speed = (0.24 + s * 0.055) * flowSpeedBoost;

        ctx.globalAlpha = Math.min(1, baseA);
        ctx.lineWidth = s === 3 ? 0.92 : 0.62;
        ctx.beginPath();

        for (let x = width * 0.07; x <= width * 0.93; x += step) {
          const u = (x - width * 0.07) / (width * 0.86);
          const windowEnv = Math.sin(u * Math.PI);
          const y =
            centerY +
            offset +
            (Math.sin(u * Math.PI * (2.2 + s * 0.36) + time * speed + s * 0.9) * 0.62 +
              Math.sin(u * Math.PI * (4.8 + s * 0.55) - time * speed * 1.25 + s * 1.5) * 0.38) *
              amp *
              windowEnv;
          if (x === width * 0.07) ctx.moveTo(x + px * 5.2, y);
          else ctx.lineTo(x + px * 5.2, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 11b. Exquisite Expanding Ultra-Thin Silver-Brass Resonance Ripples (singingBowl / windChime / keyboard)
    const bowl = vol.singingBowl;
    const chime = vol.windChime;
    const key = vol.keyboard;
    const rippleDrive = Math.max(bowl, chime, key * 0.85, alphaW * 0.38);

    if (rippleDrive > 0.03) {
      const rate = 0.45 + chime * 1.25 + key * 1.2 + bowl * 0.55 + energy * 0.5;
      this.nextRippleIn -= dt * rate;
      if (this.nextRippleIn <= 0) {
        this.nextRippleIn = Math.max(0.85, 2.9 - rippleDrive * 1.4 + this.liveRng() * 1.4);

        // Choose resonance voice based on strongest active resonant instrument
        let kind: 'brass' | 'silver' | 'ivory' = 'ivory';
        let paired = false;
        if (bowl >= chime && bowl >= key && bowl > 0.04) {
          kind = 'brass';
          paired = true;
        } else if (chime >= key && chime > 0.04) {
          kind = 'silver';
          paired = this.liveRng() < 0.4;
        }

        for (let i = 0; i < this.resonanceRipples.length; i++) {
          const rp = this.resonanceRipples[i];
          if (!rp.active) {
            rp.active = true;
            rp.age = 0;
            rp.kind = kind;
            rp.paired = paired;
            rp.duration = kind === 'brass' ? 6.2 + this.liveRng() * 2.4 : 4.2 + this.liveRng() * 2.0;
            // Frame gracefully in open right-center stage
            rp.x = 0.64 + (this.liveRng() - 0.5) * 0.28;
            rp.y = 0.34 + (this.liveRng() - 0.5) * 0.16;
            rp.radius = 0.008;
            rp.maxRadius = kind === 'brass' ? 0.18 + this.liveRng() * 0.12 : 0.11 + this.liveRng() * 0.1;
            rp.alpha = (0.1 + rippleDrive * 0.12) * (0.78 + energy * 0.5);
            break;
          }
        }
      }
    }

    const minDim = Math.min(width, height);
    for (let i = 0; i < this.resonanceRipples.length; i++) {
      const rp = this.resonanceRipples[i];
      if (!rp.active) continue;

      rp.age += dt;
      const p = rp.age / rp.duration;
      if (p >= 1) {
        rp.active = false;
        continue;
      }

      const eased = 1 - Math.pow(1 - p, 2.5);
      const radiusPx = (rp.radius + eased * rp.maxRadius) * minDim;
      const env = Math.sin(p * Math.PI) * (1 - p * 0.52);
      const alpha = rp.alpha * env;
      if (alpha < 0.006) continue;

      const col =
        rp.kind === 'brass'
          ? '226, 194, 146' // warm brushed bronze singing bowl
          : rp.kind === 'silver'
            ? '216, 228, 240' // pale silver eaves wind chime
            : '235, 226, 210'; // soft ivory acoustic ring

      const rx = rp.x * width + px * 6.5;
      const ry = rp.y * height + py * 4.5;

      ctx.strokeStyle = `rgba(${col}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = rp.kind === 'brass' ? 0.8 : 0.68;
      ctx.beginPath();
      ctx.arc(rx, ry, radiusPx, 0, Math.PI * 2);
      ctx.stroke();

      // Secondary inner harmonic overtone ring for Himalayan singing bowl / wind chime
      if (rp.paired && radiusPx > 10) {
        ctx.strokeStyle = `rgba(${col}, ${(alpha * 0.45).toFixed(3)})`;
        ctx.lineWidth = 0.52;
        ctx.beginPath();
        ctx.arc(rx, ry, radiusPx * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // -------------------------------------------------------------------------
  // 12. Low, Wide Organically Undulating Hearth Light (ZERO Vertical Columns) & Embers
  // -------------------------------------------------------------------------
  private drawFireplaceLayer(frame: FrameContext): void {
    const { ctx, width, height, dt, time, vol, energy, textures, px, py } = frame;
    const fireAmt = vol.fireplace;
    if (fireAmt <= 0.02) return;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // 12a. Low, wide, organically undulating molten-amber hearth illumination (hugging lower ~38%)
    const flicker =
      0.92 + 0.05 * Math.sin(time * 2.1) + 0.03 * Math.sin(time * 4.9 + 1.2) + energy * 0.14;

    const washCount = frame.density < 0.85 ? 4 : this.hearthWashes.length;
    for (let i = 0; i < washCount; i++) {
      const hw = this.hearthWashes[i];
      const breath =
        0.86 +
        0.14 * Math.sin(time * hw.speed + hw.phase) +
        0.07 * Math.cos(time * hw.speed * 1.9 + hw.phase * 1.6) +
        energy * 0.12;
      const swayX = Math.sin(time * hw.speed * 0.62 + hw.phase) * hw.swayAmp * width;

      const cx = hw.x * width + swayX + px * (6 + hw.tone * 2);
      const cy = hw.y * height + py * 4;
      const rx = hw.rx * width * (0.94 + 0.06 * breath);
      const ry = hw.ry * height * (0.9 + 0.1 * breath);
      const a = hw.alpha * fireAmt * flicker * breath;

      ctx.save();
      ctx.translate(cx, cy);
      // Wide elliptical aspect (rx > ry) -> hugs lower third organically, ZERO tall vertical stripes!
      ctx.scale(1, ry / Math.max(1, rx));

      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      if (hw.tone === 0) {
        grad.addColorStop(0.0, `rgba(196, 86, 30, ${a.toFixed(3)})`);
        grad.addColorStop(0.42, `rgba(148, 52, 18, ${(a * 0.48).toFixed(3)})`);
        grad.addColorStop(0.76, `rgba(92, 30, 12, ${(a * 0.14).toFixed(3)})`);
        grad.addColorStop(1.0, 'rgba(0,0,0,0)');
      } else if (hw.tone === 1) {
        grad.addColorStop(0.0, `rgba(232, 134, 52, ${a.toFixed(3)})`);
        grad.addColorStop(0.4, `rgba(198, 92, 32, ${(a * 0.46).toFixed(3)})`);
        grad.addColorStop(0.75, `rgba(134, 52, 18, ${(a * 0.12).toFixed(3)})`);
        grad.addColorStop(1.0, 'rgba(0,0,0,0)');
      } else {
        grad.addColorStop(0.0, `rgba(250, 206, 134, ${a.toFixed(3)})`);
        grad.addColorStop(0.38, `rgba(232, 144, 62, ${(a * 0.48).toFixed(3)})`);
        grad.addColorStop(0.74, `rgba(176, 80, 28, ${(a * 0.12).toFixed(3)})`);
        grad.addColorStop(1.0, 'rgba(0,0,0,0)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 12b. Crisp sparkling calligraphic golden embers tracing graceful thermal arcs
    const activeCount = Math.floor((20 + fireAmt * (this.embers.length - 20)) * frame.density);
    const windPush = vol.wind * 0.048;

    for (let i = 0; i < activeCount; i++) {
      const e = this.embers[i];
      e.tx2 = e.tx1;
      e.ty2 = e.ty1;
      e.tx1 = e.tx0;
      e.ty1 = e.ty0;
      e.tx0 = e.x;
      e.ty0 = e.y;

      e.age += dt;
      if (e.age >= e.life || e.y < 0.06) {
        this.resetEmber(e, this.liveRng, false);
        continue;
      }

      const lifeT = e.age / e.life;
      const eddyX =
        Math.sin(time * e.swirlFreq + e.phase + e.y * 9.5) * e.swirlAmp +
        Math.cos(time * e.swirlFreq * 0.52 - e.phase + e.x * 6.0) * e.swirlAmp * 0.58;
      e.x += (eddyX + windPush) * dt;
      e.y -= e.vy * (1.16 - lifeT * 0.44) * dt;

      const fadeIn = Math.min(1, lifeT * 6.0);
      const fadeOut = Math.pow(1 - lifeT, 1.48);
      const pulse = 0.68 + 0.32 * Math.sin(time * 7.2 + e.phase);
      const alpha = fadeIn * fadeOut * pulse * Math.min(1, fireAmt * 1.2);
      if (alpha < 0.015) continue;

      const pMul = e.hero ? 12.5 : 8.0;
      const ox = px * pMul;
      const oy = py * (pMul * 0.7);

      const ex = e.x * width + ox;
      const ey = e.y * height + oy;
      const x0 = e.tx0 * width + ox;
      const y0 = e.ty0 * height + oy;
      const x1 = e.tx1 * width + ox;
      const y1 = e.ty1 * height + oy;
      const x2 = e.tx2 * width + ox;
      const y2 = e.ty2 * height + oy;

      const cr = Math.round(255 - lifeT * 36);
      const cg = Math.round(232 - lifeT * 134);
      const cb = Math.round(172 - lifeT * 142);

      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${(alpha * 0.68).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.65, e.size * 0.42 * (1 - lifeT * 0.35));
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.quadraticCurveTo(x0, y0, x1, y1);
      ctx.stroke();

      ctx.strokeStyle = `rgba(${Math.max(160, cr - 28)},${Math.max(55, cg - 40)},${Math.max(18, cb - 40)},${(alpha * 0.3).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.45, e.size * 0.24 * (1 - lifeT * 0.4));
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const haloSize = e.size * (e.hero ? 5.2 - lifeT * 1.5 : 3.8 - lifeT * 1.2);
      ctx.globalAlpha = Math.min(0.96, alpha);
      ctx.drawImage(
        textures.emberSprite,
        ex - haloSize * 0.5,
        ey - haloSize * 0.5,
        haloSize,
        haloSize,
      );
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 13. Summer Bioluminescent Golden-Jade Fireflies (`crickets` / `summer` mood)
  // -------------------------------------------------------------------------
  private drawFirefliesLayer(frame: FrameContext): void {
    const { ctx, width, height, time, atmo, vol, energy, textures, px, py } = frame;
    const fireflyPower = Math.max(vol.crickets, atmo.summerLanternStrength * 0.72);
    if (fireflyPower <= 0.03) return;

    const count = Math.floor((10 + fireflyPower * (this.fireflies.length - 10)) * frame.density);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < count; i++) {
      const f = this.fireflies[i];
      // Smooth curved organic Lissajous garden drift
      const fx =
        (f.baseX +
          Math.sin(time * f.freqX + f.phase) * f.ampX +
          Math.cos(time * f.freqX * 0.53 - f.phase) * f.ampX * 0.45) *
          width +
        px * 10.5;
      const fy =
        (f.baseY +
          Math.cos(time * f.freqY + f.phase * 1.3) * f.ampY +
          Math.sin(time * f.freqY * 0.48 + f.phase) * f.ampY * 0.4) *
          height +
        py * 7.5;

      // Staggered organic bioluminescent glow pulse (on-off calm breath)
      const pulseRaw = Math.sin(time * f.pulseFreq + f.pulsePhase);
      const glow = Math.pow(Math.max(0, pulseRaw), 2.8);
      const a = (0.04 + glow * 0.82) * fireflyPower * (1 + energy * 0.15);
      if (a < 0.025) continue;

      const drawSize = f.size * (0.75 + glow * 0.65);
      ctx.globalAlpha = Math.min(0.95, a);
      ctx.drawImage(
        textures.fireflySprite,
        fx - drawSize * 0.5,
        fy - drawSize * 0.5,
        drawSize,
        drawSize,
      );
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 14. Cafe Silky Dual-Ribbon Curling Steam Tendrils
  // -------------------------------------------------------------------------
  private drawCafeSteam(frame: FrameContext): void {
    const { ctx, width, height, time, vol, px, py } = frame;
    const cafeAmt = vol.cafe;
    if (cafeAmt <= 0.05) return;

    ctx.save();
    for (let i = 0; i < this.steamWisps.length; i++) {
      const w = this.steamWisps[i];
      const baseX = w.x * width + px * 10;
      const y0 = w.yStart * height + py * 6;
      const h = w.height * height;
      const drift1 = Math.sin(time * w.speed + w.phase) * w.width;
      const drift2 = Math.cos(time * w.speed * 0.72 + w.phase * 1.4) * w.width * 1.35;
      const drift3 = Math.sin(time * w.speed * 0.5 + w.phase * 2.1) * w.width * 0.9;

      const a = w.alpha * cafeAmt;
      const grad = ctx.createLinearGradient(baseX, y0, baseX + drift2, y0 - h);
      grad.addColorStop(0.0, 'rgba(238, 222, 200, 0)');
      grad.addColorStop(0.26, `rgba(238, 222, 200, ${a.toFixed(3)})`);
      grad.addColorStop(0.68, `rgba(228, 210, 186, ${(a * 0.55).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(220, 202, 178, 0)');

      ctx.lineCap = 'round';
      ctx.strokeStyle = grad;
      ctx.lineWidth = 14 + (i % 3) * 6;
      ctx.beginPath();
      ctx.moveTo(baseX, y0);
      ctx.bezierCurveTo(
        baseX + drift1,
        y0 - h * 0.34,
        baseX - drift1 * 0.65 + drift2 * 0.45,
        y0 - h * 0.68,
        baseX + drift2,
        y0 - h,
      );
      ctx.stroke();

      ctx.strokeStyle = `rgba(246, 234, 216, ${(a * 0.65).toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(baseX + 2, y0 - h * 0.08);
      ctx.bezierCurveTo(
        baseX + drift1 * 0.88 + 4,
        y0 - h * 0.38,
        baseX - drift3 * 0.6 + drift2 * 0.35,
        y0 - h * 0.7,
        baseX + drift2 * 0.92,
        y0 - h * 0.94,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 15. Forest Wind Air-Mist Ribbons & Floating Pale Mist/Pollen Motes
  // -------------------------------------------------------------------------
  private drawWindLayer(frame: FrameContext): void {
    const { ctx, width, height, dt, time, atmo, vol, px, py } = frame;
    const windAmt = Math.max(vol.wind, vol.fan * 0.28);
    if (windAmt <= 0.02) return;

    const speedBoost = 0.6 + windAmt * 1.35;

    ctx.save();
    ctx.lineCap = 'round';
    const ribbonCount = Math.max(6, Math.floor(this.windRibbons.length * frame.density));
    for (let i = 0; i < ribbonCount; i++) {
      const r = this.windRibbons[i];
      r.x += r.speed * speedBoost * dt;
      if (r.x - r.length > 1.15) {
        r.x = -0.25 - this.liveRng() * 0.2;
      }

      const x0 = r.x * width + px * 8;
      const len = r.length * width;
      const y0 = r.y * height + py * 5;
      const dy1 = Math.sin(time * 0.6 + r.phase) * r.amplitude;
      const dy2 = Math.cos(time * 0.45 + r.phase * 1.3) * r.amplitude * 0.85;
      const alpha = r.alpha * windAmt;

      // Zero-allocation feathered wind ribbon
      ctx.strokeStyle = rgbCss(atmo.mist, alpha * 0.62);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(
        x0 + len * 0.34,
        y0 + dy1,
        x0 + len * 0.68,
        y0 - dy1 * 0.6 + dy2 * 0.5,
        x0 + len,
        y0 + dy2,
      );
      ctx.stroke();
    }

    const moteCount = Math.floor((14 + windAmt * (this.windMotes.length - 14)) * frame.density);
    for (let i = 0; i < moteCount; i++) {
      const m = this.windMotes[i];
      m.x += m.speedX * speedBoost * dt;
      if (m.x > 1.05) {
        m.x = -0.05;
        m.y = 0.1 + this.liveRng() * 0.72;
      }

      const mx = m.x * width + px * 11;
      const my = (m.y + Math.sin(time * m.bobFreq + m.phase) * m.bobAmp) * height + py * 7.5;
      const fadeEdge = Math.min(1, Math.min(m.x * 6, (1 - m.x) * 6));
      const twinkle = 0.68 + 0.32 * Math.sin(time * 1.4 + m.phase);
      const alpha = Math.max(0, m.alpha * fadeEdge * twinkle * windAmt);
      if (alpha < 0.015) continue;

      ctx.fillStyle = rgbCss(atmo.mist, alpha);
      ctx.beginPath();
      ctx.arc(mx, my, m.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 16. 3-Plane Slanted Rain (`rain` + `rainRoof`), Mist Vignette & Refractive Glass Drops
  // -------------------------------------------------------------------------
  private drawRainAndWindowGlass(frame: FrameContext): void {
    const { ctx, width, height, dt, time, atmo, vol, textures, px, py } = frame;
    const roofAmt = vol.rainRoof;
    const rainAmt = Math.min(1, vol.rain + roofAmt * 0.94);
    if (rainAmt <= 0.015) return;

    // Heavier dramatic texture when `rainRoof` (篷顶雨声) is active
    const roofBoost = 1 + roofAmt * 0.28;
    const slantRad = 0.11 + vol.wind * 0.24 + vol.train * 0.32 + roofAmt * 0.05;
    const tanSlant = Math.tan(slantRad);
    const sinSlant = Math.sin(slantRad);
    const cosSlant = Math.cos(slantRad);

    const farCount = Math.floor((20 + rainAmt * 90) * frame.density);
    const midCount = Math.floor((18 + rainAmt * 87) * frame.density);
    const nearCount = Math.floor((6 + rainAmt * 39) * frame.density);
    const rainSpeedFactor = (0.78 + rainAmt * 0.36) * roofBoost;

    const warmLight = Math.min(1, vol.fireplace * 0.55 + vol.cafe * 0.65);
    const rr = Math.round(
      atmo.accentCool[0] * (1 - warmLight * 0.24) + atmo.accentWarm[0] * (warmLight * 0.24),
    );
    const rg = Math.round(
      atmo.accentCool[1] * (1 - warmLight * 0.24) + atmo.accentWarm[1] * (warmLight * 0.24),
    );
    const rb = Math.round(
      atmo.accentCool[2] * (1 - warmLight * 0.24) + atmo.accentWarm[2] * (warmLight * 0.24),
    );

    const rHi = Math.min(255, rr + 28);
    const gHi = Math.min(255, rg + 28);
    const bHi = Math.min(255, rb + 28);
    const volScale = (0.45 + rainAmt * 0.55) * Math.min(1.18, roofBoost);
    const lenScale = (0.78 + rainAmt * 0.35) * (1 + roofAmt * 0.14);

    ctx.save();
    ctx.lineCap = 'round';

    const drawBatchedPlane = (
      startIdx: number,
      count: number,
      lineWidth: number,
      planeAlpha: number,
      withTips: boolean,
      pShift: number,
    ) => {
      const endIdx = startIdx + count;
      const ox = px * pShift;
      const oy = py * (pShift * 0.65);

      ctx.strokeStyle = `rgba(${rr},${rg},${rb},${Math.min(0.45, planeAlpha * volScale).toFixed(3)})`;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();

      for (let i = startIdx; i < endIdx; i++) {
        const d = this.rainDrops[i];
        const dy = d.speed * rainSpeedFactor * dt;
        d.y += dy;
        d.x -= (dy * height * tanSlant) / Math.max(1, width);

        if (d.y > 1.12 || d.x < -0.18) {
          d.y = -0.08 - this.liveRng() * 0.14;
          d.x = this.liveRng() * 1.32 - 0.08;
        }

        const x1 = d.x * width + ox;
        const y1 = d.y * height + oy;
        const len = d.length * lenScale;
        ctx.moveTo(x1 + len * sinSlant, y1 - len * cosSlant);
        ctx.lineTo(x1, y1);
      }
      ctx.stroke();

      if (withTips) {
        ctx.strokeStyle = `rgba(${rHi},${gHi},${bHi},${Math.min(0.55, planeAlpha * 1.45 * volScale).toFixed(3)})`;
        ctx.lineWidth = lineWidth * 1.05;
        ctx.beginPath();
        for (let i = startIdx; i < endIdx; i++) {
          const d = this.rainDrops[i];
          const x1 = d.x * width + ox;
          const y1 = d.y * height + oy;
          const tipLen = d.length * lenScale * 0.28;
          ctx.moveTo(x1 + tipLen * sinSlant, y1 - tipLen * cosSlant);
          ctx.lineTo(x1, y1);
        }
        ctx.stroke();
      }
    };

    drawBatchedPlane(0, farCount, 0.58, 0.092, false, 5.5);
    drawBatchedPlane(110, midCount, 0.88, 0.165, true, 9.5);
    drawBatchedPlane(215, nearCount, 1.18, 0.26, true, 13.5);
    ctx.restore();

    // Subtle misty glass condensation gradient hugging the outer viewport perimeter
    const glassFactor = Math.max(0, Math.min(1, (rainAmt - 0.14) / 0.72));
    if (glassFactor <= 0.02) return;

    const condR = Math.max(width, height) * 0.72;
    const condGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.46,
      condR * 0.54,
      width * 0.5,
      height * 0.48,
      condR,
    );
    condGrad.addColorStop(0.0, 'rgba(180, 198, 214, 0)');
    condGrad.addColorStop(0.78, `rgba(176, 194, 212, ${(0.018 * glassFactor).toFixed(3)})`);
    condGrad.addColorStop(1.0, `rgba(188, 206, 222, ${(0.052 * glassFactor).toFixed(3)})`);
    ctx.fillStyle = condGrad;
    ctx.fillRect(0, 0, width, height);

    const glassOx = px * 14.0;
    const glassOy = py * 10.0;
    const warmWindowTint = warmLight > 0.16 || atmo.distantWindowBokeh > 0.26;

    // Static optical condensation droplets (scaled sensibly by density in eco mode)
    ctx.save();
    const visibleStatic = Math.floor(
      (18 + glassFactor * (this.staticDrops.length - 18)) * frame.density,
    );
    for (let i = 0; i < visibleStatic; i++) {
      const sd = this.staticDrops[i];
      const bx = sd.x * width + glassOx;
      const by = sd.y * height + glassOy;
      const useWarm = sd.warm && warmWindowTint;
      const sprite = sd.pear
        ? useWarm
          ? textures.dropWarmPear
          : textures.dropCoolPear
        : useWarm
          ? textures.dropWarmRound
          : textures.dropCoolRound;

      const drawW = sd.radius * 2.95;
      const drawH = sd.pear ? drawW * 1.25 : drawW;
      const shimmer = 0.88 + 0.12 * Math.sin(time * 0.8 + sd.phase);

      ctx.globalAlpha = Math.min(0.94, sd.alpha * glassFactor * shimmer);
      ctx.drawImage(sprite, bx - drawW * 0.5, by - drawH * 0.5, drawW, drawH);
    }

    // 2–5 Live Slow-Sliding Gravity Trickle Droplets with vanishing wet trails & micro-beads
    const trickleFactor = Math.max(0, (rainAmt - 0.2) / 0.8);
    if (trickleFactor > 0.02) {
      const activeTrickles = Math.min(this.trickles.length, Math.max(2, Math.ceil(trickleFactor * 5)));
      const trainAero = vol.train;

      for (let i = 0; i < activeTrickles; i++) {
        const tr = this.trickles[i];

        tr.pauseTimer -= dt;
        if (tr.pauseTimer <= 0) {
          tr.moving = !tr.moving;
          tr.pauseTimer = tr.moving
            ? 1.4 + this.liveRng() * 2.8
            : 0.7 + this.liveRng() * 2.2;
        }

        const tLen = tr.trailX.length;
        for (let k = 0; k < tLen; k++) {
          if (tr.trailAlpha[k] > 0) {
            tr.trailAlpha[k] = Math.max(0, tr.trailAlpha[k] - dt * 0.22);
          }
        }

        if (tr.moving || trainAero > 0.25) {
          const speedMul = 0.55 + rainAmt * 0.85;
          const dy = tr.vy * speedMul * (1 - trainAero * 0.35) * dt;
          const dx =
            Math.sin(tr.y * 34 + tr.wobblePhase) * 0.0045 * dt -
            trainAero * 0.068 * speedMul * dt;

          tr.y += dy;
          tr.x += dx;

          tr.sampleAccum += Math.hypot(dx, dy);
          if (tr.sampleAccum > 0.011) {
            tr.sampleAccum = 0;
            tr.trailHead = (tr.trailHead + 1) % tLen;
            tr.trailX[tr.trailHead] = tr.x;
            tr.trailY[tr.trailHead] = tr.y;
            tr.trailAlpha[tr.trailHead] = 0.85;
          }

          if (tr.y > 0.92 || tr.x < 0.02) {
            tr.y = 0.04 + this.liveRng() * 0.14;
            tr.x =
              trainAero > 0.25
                ? 0.52 + this.liveRng() * 0.45
                : i < 3
                  ? 0.58 + this.liveRng() * 0.38
                  : 0.04 + this.liveRng() * 0.14;
            for (let k = 0; k < tLen; k++) {
              tr.trailAlpha[k] = 0;
            }
          }
        }

        ctx.lineCap = 'round';
        let prevIdx = -1;
        for (let stepIdx = 0; stepIdx < tLen; stepIdx++) {
          const idx = (tr.trailHead + 1 + stepIdx) % tLen;
          const ta = tr.trailAlpha[idx];
          if (ta <= 0.03) {
            prevIdx = -1;
            continue;
          }
          const tx = tr.trailX[idx] * width + glassOx;
          const ty = tr.trailY[idx] * height + glassOy;

          if (prevIdx >= 0) {
            const px0 = tr.trailX[prevIdx] * width + glassOx;
            const py0 = tr.trailY[prevIdx] * height + glassOy;
            if (Math.hypot(tx - px0, ty - py0) < width * 0.08) {
              ctx.strokeStyle = `rgba(${rr},${rg},${rb},${(ta * 0.24 * trickleFactor).toFixed(3)})`;
              ctx.lineWidth = 1.15;
              ctx.beginPath();
              ctx.moveTo(px0, py0);
              ctx.lineTo(tx, ty);
              ctx.stroke();
            }
          }

          if (stepIdx % 3 === 1 && ta > 0.16) {
            const beadR = 1.15 + (stepIdx % 2) * 0.55;
            ctx.fillStyle = `rgba(${rHi},${gHi},${bHi},${(ta * 0.38 * trickleFactor).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(tx, ty, beadR, 0, Math.PI * 2);
            ctx.fill();
          }

          prevIdx = idx;
        }

        const gx = tr.x * width + glassOx;
        const gy = tr.y * height + glassOy;
        const useWarm = tr.warm && warmWindowTint;
        const sprite = useWarm ? textures.dropWarmPear : textures.dropCoolPear;
        const drawW = tr.radius * 3.1;
        const drawH = drawW * 1.28;

        ctx.save();
        ctx.translate(gx, gy);
        if (trainAero > 0.12) {
          ctx.rotate(Math.min(0.68, trainAero * 0.72));
        }
        ctx.globalAlpha = Math.min(0.95, 0.86 * trickleFactor);
        ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.56, drawW, drawH);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 17. Warmth Color Grading, Vinyl Patina, Medium-Format Vignette & Film Grain
  // -------------------------------------------------------------------------
  private drawFinishingPass(frame: FrameContext): void {
    const { ctx, width, height, warmth, zenFactor, atmo, vol, textures } = frame;

    // 17a. Warmth + subtle analog vinyl patina tie-in
    const warmBias = (50 - warmth) / 50 + vol.vinyl * 0.24;
    if (warmBias > 0.04) {
      const clampedW = Math.min(1.15, warmBias);
      const wGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.22,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.78,
      );
      const a = clampedW * 0.092;
      wGrad.addColorStop(0, `rgba(217, 155, 88, ${(a * 0.28).toFixed(3)})`);
      wGrad.addColorStop(1, `rgba(186, 118, 56, ${a.toFixed(3)})`);
      ctx.fillStyle = wGrad;
      ctx.fillRect(0, 0, width, height);
    } else if (warmBias < -0.04) {
      const coolAmt = -warmBias;
      const cGrad = ctx.createLinearGradient(0, 0, 0, height * 0.65);
      cGrad.addColorStop(0, `rgba(202, 220, 238, ${(coolAmt * 0.036).toFixed(3)})`);
      cGrad.addColorStop(1, 'rgba(202, 220, 238, 0)');
      ctx.fillStyle = cGrad;
      ctx.fillRect(0, 0, width, height * 0.65);
    }

    // 17b. Medium-format prime-lens optical vignette
    const vigR = Math.max(width, height) * 0.78;
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.44,
      vigR * 0.36,
      width * 0.5,
      height * 0.48,
      vigR,
    );
    vig.addColorStop(0, 'rgba(4, 5, 8, 0)');
    vig.addColorStop(0.68, `rgba(5, 6, 9, ${(0.2 * atmo.vignetteStrength).toFixed(3)})`);
    vig.addColorStop(1, `rgba(4, 5, 8, ${(0.54 * atmo.vignetteStrength).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // 17c. Subtle top & bottom depth scrims harmonized with mood palette
    const tzR = Math.round(atmo.zenith[0] * 0.55);
    const tzG = Math.round(atmo.zenith[1] * 0.55);
    const tzB = Math.round(atmo.zenith[2] * 0.55);
    const topH = Math.min(100, height * 0.14);
    const topAlpha = 0.2 * (1 - zenFactor * 0.5);
    const topScrim = ctx.createLinearGradient(0, 0, 0, topH);
    topScrim.addColorStop(0, `rgba(${tzR}, ${tzG}, ${tzB}, ${topAlpha.toFixed(3)})`);
    topScrim.addColorStop(1, `rgba(${tzR}, ${tzG}, ${tzB}, 0)`);
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, topH);

    const bgR = Math.round(atmo.ground[0] * 0.52);
    const bgG = Math.round(atmo.ground[1] * 0.52);
    const bgB = Math.round(atmo.ground[2] * 0.52);
    const botH = Math.min(height * 0.36, 225 - zenFactor * 100);
    const botAlpha = 0.24 * (1 - zenFactor * 0.5);
    const botScrim = ctx.createLinearGradient(0, height - botH, 0, height);
    botScrim.addColorStop(0, `rgba(${bgR}, ${bgG}, ${bgB}, 0)`);
    botScrim.addColorStop(0.55, `rgba(${bgR}, ${bgG}, ${bgB}, ${(botAlpha * 0.42).toFixed(3)})`);
    botScrim.addColorStop(1, `rgba(${bgR}, ${bgG}, ${bgB}, ${botAlpha.toFixed(3)})`);
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, height - botH, width, botH);

    // 17d. Fine velvety monochrome silver-halide analog film grain (slightly richer with `vinyl`)
    if (textures.grainPattern) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.048 + vol.vinyl * 0.022;
      ctx.fillStyle = textures.grainPattern;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }
}

const SOUND_KEYS: readonly SoundId[] = [
  'rain',
  'rainRoof',
  'thunder',
  'ocean',
  'stream',
  'wind',
  'fireplace',
  'birds',
  'crickets',
  'cafe',
  'train',
  'clock',
  'whiteNoise',
  'pinkNoise',
  'brownNoise',
  'greenNoise',
  'fan',
  'cabin',
  'keyboard',
  'vinyl',
  'spaceDrone',
  'windChime',
  'singingBowl',
  'alphaWave',
];

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function createInitialNormalizedVolumes(volumes: MixVolumes): NormalizedVolumes {
  const out = {} as NormalizedVolumes;
  for (let i = 0; i < SOUND_KEYS.length; i++) {
    const key = SOUND_KEYS[i];
    out[key] = clamp01((volumes[key] ?? 0) / 100);
  }
  return out;
}

export function stepNormalizedVolumes(
  current: NormalizedVolumes,
  targetRaw: MixVolumes,
  alpha: number,
): void {
  for (let i = 0; i < SOUND_KEYS.length; i++) {
    const key = SOUND_KEYS[i];
    const target = clamp01((targetRaw[key] ?? 0) / 100);
    const diff = target - current[key];
    current[key] = Math.abs(diff) < 0.0005 ? target : current[key] + diff * alpha;
  }
}
