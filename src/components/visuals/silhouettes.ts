import { rgbCss, type MoodAtmosphere } from './palettes';

const EVERGREEN_BASE_Y = [0.46, 0.515, 0.57, 0.63] as const;
const EVERGREEN_SCROLL_MUL = [0.22, 0.42, 0.72, 1.12] as const;
const EVERGREEN_PX_MUL = [3.5, 5.2, 7.0, 9.2] as const;
const EVERGREEN_PY_MUL = [2.5, 3.8, 5.0, 6.4] as const;
const EVERGREEN_ALPHA = [0.72, 0.82, 0.9, 0.94] as const;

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

interface HazyWindowCluster {
  x: number;
  yOffset: number; // fraction of viewport height above skyline base
  radius: number;
  alpha: number;
  warm: boolean;
  phase: number;
  layer: 0 | 1;
}

interface UtilityPole {
  x: number;
  height: number;
  hasCrossarm: boolean;
}

/**
 * Pre-computed architectural & botanical horizon silhouettes (zero per-frame allocations):
 * - Telephoto out-of-focus rainy city skyline (pre-blurred offscreen layers for Leica shallow DOF)
 * - 4 receding serrated evergreen cedar/pine mountain ridges
 * - Distant misty coastal headland
 * - Night train passing utility/catenary poles
 */
export class HorizonSilhouettes {
  private readonly farSkylineCanvas: HTMLCanvasElement;
  private readonly nearSkylineCanvas: HTMLCanvasElement;
  private readonly hazyWindows: HazyWindowCluster[] = [];
  private readonly evergreenProfiles: Float32Array[] = [];
  private readonly profileSamples = 320;
  private readonly poles: UtilityPole[] = [];

  constructor() {
    const rand = createRng(884217);

    // 1. Pre-rendered telephoto depth-of-field rainy nocturnal city skylines (ZERO crisp CAD boxes)
    this.farSkylineCanvas = this.buildBlurredSkylinePlane(0, rand);
    this.nearSkylineCanvas = this.buildBlurredSkylinePlane(1, rand);

    // 2. 4 receding serrated evergreen cedar/pine ridge profiles
    for (let layer = 0; layer < 4; layer++) {
      const arr = new Float32Array(this.profileSamples + 1);
      const seed = 1.3 + layer * 2.17;
      const spireAmp = 0.0085 + layer * 0.0048;
      const macroAmp = 0.068 - layer * 0.009;

      for (let i = 0; i <= this.profileSamples; i++) {
        const u = i / this.profileSamples;
        const macro =
          Math.sin(u * Math.PI * (2.0 + layer * 0.35) + seed) * 0.5 +
          Math.sin(u * Math.PI * (4.3 + layer * 0.5) + seed * 1.8) * 0.28 +
          Math.cos(u * Math.PI * 1.4 - seed * 0.9) * 0.22;

        const spirePhase = u * (48 + layer * 14) + seed * 7.3;
        const spireTri = 1 - Math.abs((((spirePhase % 1) + 1) % 1) * 2 - 1);
        const spireMod = 0.45 + 0.55 * Math.sin(u * Math.PI * (19 + layer * 7) + seed * 3.1);
        const microJitter = (rand() - 0.5) * 0.42;
        const treeTip = Math.pow(Math.max(0, spireTri), 1.45) * spireMod + microJitter * 0.3;

        arr[i] = macro * macroAmp + treeTip * spireAmp;
      }
      this.evergreenProfiles.push(arr);
    }

    // 3. Night train passing silhouette catenary / utility poles
    for (let i = 0; i < 6; i++) {
      this.poles.push({
        x: i / 6 + rand() * 0.06,
        height: 0.24 + (i % 2) * 0.04,
        hasCrossarm: i % 2 === 0,
      });
    }
  }

  /**
   * Paints a telephoto out-of-focus nocturnal city plane onto an offscreen canvas ONCE.
   * Uses organic architectural crowns (setbacks, subtle pitched roofs, misty spires)
   * softened with genuine Gaussian optical blur so it feels photographed through rainy glass.
   */
  private buildBlurredSkylinePlane(layer: 0 | 1, rand: () => number): HTMLCanvasElement {
    const w = 1024;
    const h = 340;
    const baseY = h * 0.82;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const blurPx = layer === 0 ? 5.2 : 2.8;
    const fillRgb = layer === 0 ? '20, 26, 36' : '13, 17, 24';

    ctx.save();
    if ('filter' in ctx) {
      ctx.filter = `blur(${blurPx}px)`;
    }

    // Organic misty horizon ridge base beneath skyline
    ctx.beginPath();
    ctx.moveTo(-20, h);
    for (let x = -20; x <= w + 20; x += 24) {
      const nx = x / w;
      const hill =
        Math.sin(nx * Math.PI * 2.2 + layer * 1.4) * 26 +
        Math.cos(nx * Math.PI * 4.5 + layer) * 10;
      ctx.lineTo(x, baseY - 22 - hill);
    }
    ctx.lineTo(w + 20, h);
    ctx.closePath();
    ctx.fillStyle = `rgba(${fillRgb}, ${layer === 0 ? 0.56 : 0.72})`;
    ctx.fill();

    // Organic varied architectural silhouettes (setbacks, sloped roofs, towers, soft mist fade)
    let cursor = -0.02;
    while (cursor < 1.04) {
      if (rand() < (layer === 0 ? 0.16 : 0.2)) {
        cursor += 0.015 + rand() * 0.028;
        continue;
      }

      const bw = layer === 0 ? 0.016 + rand() * 0.034 : 0.022 + rand() * 0.044;
      const rightCluster = Math.exp(-Math.pow((cursor - 0.78) / 0.23, 2));
      const leftCluster = Math.exp(-Math.pow((cursor - 0.12) / 0.15, 2));
      const clusterBoost = 0.58 + rightCluster * 0.8 + leftCluster * 0.42;

      const bhNorm = (layer === 0 ? 0.042 + rand() * 0.105 : 0.028 + rand() * 0.08) * clusterBoost;
      const bx = cursor * w;
      const bwPx = bw * w;
      const bhPx = bhNorm * (h * 2.15);
      const topY = baseY - bhPx;

      // Vertical atmospheric mist fade on each silhouette so tall towers dissolve gently into low clouds
      const bGrad = ctx.createLinearGradient(bx, topY - 12, bx, h);
      bGrad.addColorStop(0.0, `rgba(${fillRgb}, ${layer === 0 ? 0.56 : 0.76})`);
      bGrad.addColorStop(0.55, `rgba(${fillRgb}, ${layer === 0 ? 0.76 : 0.9})`);
      bGrad.addColorStop(1.0, `rgba(${fillRgb}, 0.96)`);
      ctx.fillStyle = bGrad;

      const roofStyle = rand();
      ctx.beginPath();
      if (roofStyle < 0.34) {
        // Gentle sloped modern penthouse roof
        const slant = (rand() - 0.5) * 14;
        ctx.moveTo(bx, h);
        ctx.lineTo(bx, topY + Math.max(0, slant));
        ctx.lineTo(bx + bwPx, topY + Math.max(0, -slant));
        ctx.lineTo(bx + bwPx, h);
      } else if (roofStyle < 0.72) {
        // Two-tier stepped tower silhouette
        const stepW = bwPx * (0.48 + rand() * 0.24);
        const stepH = bhPx * (0.14 + rand() * 0.14);
        const stepX = bx + (bwPx - stepW) * (0.25 + rand() * 0.5);
        ctx.moveTo(bx, h);
        ctx.lineTo(bx, topY);
        ctx.lineTo(stepX, topY);
        ctx.lineTo(stepX, topY - stepH);
        ctx.lineTo(stepX + stepW, topY - stepH);
        ctx.lineTo(stepX + stepW, topY);
        ctx.lineTo(bx + bwPx, topY);
        ctx.lineTo(bx + bwPx, h);
      } else {
        // Soft rounded / chamfered nocturnal high-rise
        ctx.moveTo(bx, h);
        ctx.lineTo(bx, topY + 5);
        ctx.quadraticCurveTo(bx + bwPx * 0.5, topY - 4, bx + bwPx, topY + 5);
        ctx.lineTo(bx + bwPx, h);
      }
      ctx.closePath();
      ctx.fill();

      // Occasional whisper-faint misty rooftop spire
      if (bhNorm > 0.095 && rand() < 0.3) {
        const sx = bx + bwPx * (0.35 + rand() * 0.3);
        const spirePx = (0.018 + rand() * 0.028) * h * 2.0;
        ctx.strokeStyle = `rgba(${fillRgb}, 0.65)`;
        ctx.lineWidth = layer === 0 ? 1.4 : 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, topY);
        ctx.lineTo(sx, topY - spirePx);
        ctx.stroke();
      }

      // Soft warm rain-diffused bokeh window clusters recorded for gentle live breathing
      const clusterCount = Math.floor(rand() * (layer === 0 ? 3 : 4));
      for (let k = 0; k < clusterCount; k++) {
        if (rand() < 0.48) continue;
        this.hazyWindows.push({
          x: cursor + bw * (0.16 + rand() * 0.68),
          yOffset: bhNorm * (0.16 + rand() * 0.68),
          radius: layer === 0 ? 2.8 + rand() * 3.8 : 3.2 + rand() * 5.2,
          alpha: layer === 0 ? 0.14 + rand() * 0.18 : 0.2 + rand() * 0.24,
          warm: rand() < 0.8,
          phase: rand() * Math.PI * 2,
          layer,
        });
      }

      cursor += bw * (0.78 + rand() * 0.34);
    }

    ctx.restore();

    // Soften bottom edge smoothly with destination-out feather? Keep bottom solid dark so it grounds cleanly.
    return canvas;
  }

  /**
   * Renders the telephoto out-of-focus rainy city skyline with rain-diffused warm bokeh windows.
   */
  public drawRainySkyline(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    atmo: MoodAtmosphere,
    strength: number,
    thunderGlow: number,
    px: number,
    py: number,
    warmGlowSprite: HTMLCanvasElement,
    coolGlowSprite: HTMLCanvasElement,
    drawMidMist: () => void,
  ): void {
    if (strength <= 0.02) return;

    const skylineH = height * 0.44;
    const farY = height * 0.31 + py * 4;
    const nearY = height * 0.35 + py * 6.5;

    // Subtle soft atmospheric mountain veil behind the distant city
    ctx.beginPath();
    ctx.moveTo(-24, height);
    const hillStep = Math.max(24, Math.floor(width / 44));
    for (let x = -24; x <= width + 24 + hillStep; x += hillStep) {
      const nx = (x - px * 3.2) / width;
      const hVal =
        Math.sin(nx * Math.PI * 1.9 + 0.8) * 0.042 +
        Math.sin(nx * Math.PI * 4.2 + 2.3) * 0.016;
      ctx.lineTo(x, height * 0.49 - hVal * height + py * 3);
    }
    ctx.lineTo(width + 48, height);
    ctx.closePath();
    ctx.fillStyle = rgbCss(atmo.ridgeFar, 0.42 * strength);
    ctx.fill();

    // Far telephoto-blurred skyline plane
    ctx.save();
    ctx.globalAlpha = Math.min(0.95, 0.78 * strength);
    ctx.drawImage(this.farSkylineCanvas, -28 + px * 4.5, farY, width + 56, skylineH);
    ctx.restore();

    // Soft warm hazy rain-diffused window bokeh clusters on far plane (zero gradient allocations)
    this.drawHazyWindows(
      ctx,
      width,
      height,
      time,
      strength,
      0,
      height * 0.65 + py * 4,
      px * 4.5,
      warmGlowSprite,
      coolGlowSprite,
    );

    // Drifting wet city mist nestled between far and near telephoto planes
    drawMidMist();

    // Nearer telephoto-blurred skyline plane
    ctx.save();
    ctx.globalAlpha = Math.min(0.98, 0.88 * strength);
    ctx.drawImage(this.nearSkylineCanvas, -28 + px * 7.2, nearY, width + 56, skylineH);
    ctx.restore();

    // Soft warm hazy rain-diffused window bokeh clusters on near plane
    this.drawHazyWindows(
      ctx,
      width,
      height,
      time,
      strength,
      1,
      height * 0.69 + py * 6.5,
      px * 7.2,
      warmGlowSprite,
      coolGlowSprite,
    );

    // Subtle distant thunder ambient sheen softly lifting the hazy skyline top
    if (thunderGlow > 0.015) {
      const tGrad = ctx.createLinearGradient(0, nearY, 0, nearY + skylineH * 0.75);
      tGrad.addColorStop(0, `rgba(210, 224, 240, ${(thunderGlow * 0.1 * strength).toFixed(3)})`);
      tGrad.addColorStop(1, 'rgba(210, 224, 240, 0)');
      ctx.fillStyle = tGrad;
      ctx.fillRect(0, nearY, width, skylineH * 0.75);
    }

    // Smooth dark wet ground base seamlessly grounding the bottom of the blurred skyline
    const baseTop = nearY + skylineH * 0.74;
    const baseGrad = ctx.createLinearGradient(0, baseTop, 0, height);
    baseGrad.addColorStop(0, rgbCss(atmo.ridgeNear, 0));
    baseGrad.addColorStop(0.26, rgbCss(atmo.ridgeNear, 0.82 * strength));
    baseGrad.addColorStop(1, rgbCss(atmo.ground, 0.96 * strength));
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, baseTop, width, height - baseTop + 8);
  }

  private drawHazyWindows(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    strength: number,
    layer: 0 | 1,
    baseY: number,
    parallaxX: number,
    warmGlowSprite: HTMLCanvasElement,
    coolGlowSprite: HTMLCanvasElement,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < this.hazyWindows.length; i++) {
      const hw = this.hazyWindows[i];
      if (hw.layer !== layer) continue;

      const wx = hw.x * width + parallaxX;
      const wy = baseY - hw.yOffset * height * 1.15;
      const pulse = 0.82 + 0.18 * Math.sin(time * 0.42 + hw.phase);
      const a = hw.alpha * pulse * strength;
      if (a < 0.02) continue;

      // Rain-diffused soft hazy bokeh glow via pre-rendered sprite (zero per-frame gradient allocations)
      const r = hw.radius * 2.9;
      ctx.globalAlpha = Math.min(0.95, a * 1.18);
      ctx.drawImage(hw.warm ? warmGlowSprite : coolGlowSprite, wx - r, wy - r, r * 2, r * 2);
    }

    ctx.restore();
  }

  /**
   * 4 receding misty cedar/pine mountain ridge silhouettes with fine serrated evergreen treelines.
   */
  public drawEvergreenRidges(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    atmo: MoodAtmosphere,
    strength: number,
    scrollBase: number,
    thunderGlow: number,
    px: number,
    py: number,
    drawMistBetween: (layerIndex: number) => void,
  ): void {
    if (strength <= 0.02) return;

    const N = this.profileSamples;

    for (let l = 0; l < 4; l++) {
      const profile = this.evergreenProfiles[l];
      const baseY = height * EVERGREEN_BASE_Y[l] + py * EVERGREEN_PY_MUL[l];
      const scroll = (scrollBase * EVERGREEN_SCROLL_MUL[l]) % 1;
      const offsetX = px * EVERGREEN_PX_MUL[l];
      const color = l < 2 ? atmo.ridgeFar : l === 2 ? atmo.ridgeMid : atmo.ridgeNear;

      ctx.beginPath();
      ctx.moveTo(-24, height + 20);

      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const x = (u * 1.08 - 0.04) * width + offsetX;
        const samplePos = (((u + scroll) % 1) + 1) % 1 * N;
        const idx0 = Math.floor(samplePos);
        const idx1 = (idx0 + 1) % N;
        const frac = samplePos - idx0;
        const hVal = profile[idx0] + (profile[idx1] - profile[idx0]) * frac;
        const y = baseY - hVal * height;
        ctx.lineTo(x, y);
      }

      ctx.lineTo(width + 24, height + 20);
      ctx.closePath();
      ctx.fillStyle = rgbCss(color, EVERGREEN_ALPHA[l] * strength);
      ctx.fill();

      if (thunderGlow > 0.01 && l < 2) {
        ctx.strokeStyle = `rgba(206, 222, 232, ${(thunderGlow * (0.14 - l * 0.05) * strength).toFixed(3)})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }

      if (l === 1 || l === 2) {
        drawMistBetween(l === 1 ? 0 : 1);
      }
    }
  }

  /**
   * Distant dark misty coastal headland tucked along one horizon edge (seamless with sea horizon).
   */
  public drawCoastalHeadland(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    horizonY: number,
    atmo: MoodAtmosphere,
    strength: number,
    px: number,
    py: number,
  ): void {
    if (strength <= 0.02) return;

    const ox = px * 5.0;
    const oy = py * 4.5;
    const yBase = horizonY + oy;
    const yBottom = yBase + 6;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-20 + ox, yBottom);
    ctx.lineTo(-20 + ox, yBase - height * 0.072);
    ctx.bezierCurveTo(
      width * 0.06 + ox,
      yBase - height * 0.068,
      width * 0.14 + ox,
      yBase - height * 0.044,
      width * 0.21 + ox,
      yBase - height * 0.024,
    );
    ctx.bezierCurveTo(
      width * 0.25 + ox,
      yBase - height * 0.012,
      width * 0.28 + ox,
      yBase - height * 0.003,
      width * 0.32 + ox,
      yBase,
    );
    ctx.lineTo(width * 0.32 + ox, yBottom);
    ctx.closePath();

    const capeGrad = ctx.createLinearGradient(0, yBase - height * 0.075, width * 0.32, yBase);
    capeGrad.addColorStop(0.0, rgbCss(atmo.ridgeNear, 0.82 * strength));
    capeGrad.addColorStop(0.55, rgbCss(atmo.ridgeMid, 0.64 * strength));
    capeGrad.addColorStop(1.0, rgbCss(atmo.ridgeFar, 0.22 * strength));
    ctx.fillStyle = capeGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(width * 0.85 + ox * 0.7, yBottom);
    ctx.lineTo(width * 0.85 + ox * 0.7, yBase);
    ctx.bezierCurveTo(
      width * 0.91 + ox * 0.7,
      yBase - height * 0.018,
      width * 0.96 + ox * 0.7,
      yBase - height * 0.028,
      width + 24 + ox * 0.7,
      yBase - height * 0.022,
    );
    ctx.lineTo(width + 24 + ox * 0.7, yBottom);
    ctx.closePath();
    ctx.fillStyle = rgbCss(atmo.ridgeFar, 0.45 * strength);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Passing dark silhouette utility/catenary poles & sagging wire along night train horizon.
   */
  public drawTrainPoles(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    trainAmt: number,
    atmo: MoodAtmosphere,
    px: number,
    py: number,
  ): void {
    if (trainAmt <= 0.05) return;

    const speed = 0.24 + trainAmt * 0.34;
    const baseY = height * 0.72 + py * 8;

    ctx.save();
    const poleCol = rgbCss(atmo.ridgeNear, Math.min(0.82, trainAmt * 0.92));
    ctx.strokeStyle = poleCol;
    ctx.fillStyle = poleCol;

    for (let i = 0; i < this.poles.length; i++) {
      const p = this.poles[i];
      p.x -= speed * dt;
      if (p.x < -0.08) {
        p.x += 1.16;
      }

      const x = p.x * width + px * 9.5;
      const topY = baseY - p.height * height;

      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x, baseY + 40);
      ctx.lineTo(x, topY);
      ctx.stroke();

      if (p.hasCrossarm) {
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x - 14, topY + 12);
        ctx.lineTo(x + 14, topY + 12);
        ctx.moveTo(x - 10, topY + 24);
        ctx.lineTo(x + 10, topY + 24);
        ctx.stroke();
      }
    }

    const wireY = baseY - height * 0.21;
    ctx.strokeStyle = rgbCss(atmo.ridgeNear, 0.36 * trainAmt);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-20, wireY);
    ctx.quadraticCurveTo(width * 0.5, wireY + 14, width + 20, wireY - 4);
    ctx.stroke();

    ctx.restore();
  }
}
