/**
 * Tactile matte bead-blasted anodized aluminum & woven acoustic chassis backdrop
 * for `'hardware'` mode (`声学器物`), painted ONCE on enter/resize (0% ongoing GPU!),
 * PLUS a graceful 2D cover-aspect darkroom photograph fallback if WebGL is unavailable.
 */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedBrushTile: HTMLCanvasElement | null = null;
let cachedGrilleTile: HTMLCanvasElement | null = null;

/** Cached fine horizontal CNC micro-brushed bead-blasted aluminum tile (256x128) */
function getBrushedMetalTile(): HTMLCanvasElement {
  if (cachedBrushTile) return cachedBrushTile;
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const rand = mulberry32(84291);

  for (let y = 0; y < h; y++) {
    // Subtle per-row horizontal machined brush streak
    const rowStreak = (rand() - 0.5) * 9.0;
    let prev = 0;
    for (let x = 0; x < w; x++) {
      // Smooth low-pass horizontal grain for genuine anodized aluminum feel
      const n = (rand() - 0.5) * 14.0;
      prev = prev * 0.72 + n * 0.28;
      const v = Math.max(0, Math.min(255, Math.round(128 + rowStreak + prev)));
      const idx = (y * w + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = Math.min(255, v + 2);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedBrushTile = c;
  return c;
}

/** Subtle Bang & Olufsen / Braun micro-perforated acoustic weave pattern (12x12) */
function getAcousticWeaveTile(): HTMLCanvasElement {
  if (cachedGrilleTile) return cachedGrilleTile;
  const s = 12;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.beginPath();
  ctx.arc(3, 3, 1.05, 0, Math.PI * 2);
  ctx.arc(9, 9, 1.05, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
  ctx.beginPath();
  ctx.arc(3, 4.1, 0.75, 0, Math.PI * 2);
  ctx.arc(9, 10.1, 0.75, 0, Math.PI * 2);
  ctx.fill();

  cachedGrilleTile = c;
  return c;
}

/**
 * Paints ONE crisp, zero-GPU tactile dark bead-blasted anodized aluminum chassis backdrop.
 */
export function renderHardwareChassisBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  warmth: number,
): void {
  // 1. Deep matte anodized obsidian-titanium base gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
  baseGrad.addColorStop(0.0, '#0C0D10');
  baseGrad.addColorStop(0.28, '#131519');
  baseGrad.addColorStop(0.62, '#101216');
  baseGrad.addColorStop(1.0, '#090A0D');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Soft overhead studio directional key-light catch on brushed dark metal
  const warmMix = Math.max(0, Math.min(1, (100 - warmth) / 100));
  const keyR = Math.round(218 + warmMix * 16);
  const keyG = Math.round(202 + warmMix * 4);
  const keyB = Math.round(182 - warmMix * 24);
  const keyGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.14,
    0,
    width * 0.5,
    height * 0.24,
    Math.max(width, height) * 0.74,
  );
  keyGrad.addColorStop(0.0, `rgba(${keyR}, ${keyG}, ${keyB}, 0.068)`);
  keyGrad.addColorStop(0.42, `rgba(${keyR}, ${keyG}, ${keyB}, 0.026)`);
  keyGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = keyGrad;
  ctx.fillRect(0, 0, width, height);

  // 3. Subtle horizontal CNC micro-brushed bead-blasted grain
  const brushPattern = ctx.createPattern(getBrushedMetalTile(), 'repeat');
  if (brushPattern) {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.085;
    ctx.fillStyle = brushPattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 4. Whisper-subtle acoustic grille weave band framing the upper studio deck
  const grillePattern = ctx.createPattern(getAcousticWeaveTile(), 'repeat');
  if (grillePattern) {
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = grillePattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 5. Recessed perimeter studio vignette grounding the machined hardware slab
  const vigR = Math.max(width, height) * 0.78;
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.44,
    vigR * 0.28,
    width * 0.5,
    height * 0.48,
    vigR,
  );
  vig.addColorStop(0.0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(0.68, 'rgba(5, 6, 8, 0.28)');
  vig.addColorStop(1.0, 'rgba(3, 4, 6, 0.68)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Graceful 2D fallback renderer if WebGL is disabled or unsupported in the environment.
 */
export function render2DFallbackPhoto(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  imgA: HTMLImageElement | null,
  imgB: HTMLImageElement | null,
  mix: number,
  warmth: number,
  zen: number,
  px: number,
  py: number,
): void {
  ctx.fillStyle = '#0A0B0E';
  ctx.fillRect(0, 0, width, height);

  const drawCover = (img: HTMLImageElement, alpha: number) => {
    if (alpha <= 0.002 || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
    const overscan = 1.035;
    const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight) * overscan;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const dx = (width - drawW) * 0.5 + px * width * 0.011;
    const dy = (height - drawH) * 0.5 + py * height * 0.011;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
  };

  if (imgA && mix < 0.998) {
    drawCover(imgA, 1);
  }
  if (imgB) {
    drawCover(imgB, Math.max(0, Math.min(1, mix)));
  }

  // Subtle warmth tint
  const warmShift = (50 - warmth) / 50;
  if (warmShift > 0.05) {
    ctx.fillStyle = `rgba(216, 146, 74, ${(warmShift * 0.08).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  } else if (warmShift < -0.05) {
    ctx.fillStyle = `rgba(182, 206, 232, ${(-warmShift * 0.05).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  // Vignette & legibility scrims
  const vigR = Math.max(width, height) * 0.78;
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    vigR * 0.34,
    width * 0.5,
    height * 0.48,
    vigR,
  );
  vig.addColorStop(0, 'rgba(4, 5, 8, 0)');
  vig.addColorStop(1, 'rgba(4, 5, 8, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  const topScrim = ctx.createLinearGradient(0, 0, 0, Math.min(120, height * 0.16));
  topScrim.addColorStop(0, `rgba(7, 8, 11, ${(0.44 * (1 - zen * 0.5)).toFixed(3)})`);
  topScrim.addColorStop(1, 'rgba(7, 8, 11, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, Math.min(120, height * 0.16));

  const botH = Math.min(height * 0.4, 290 - zen * 140);
  const botScrim = ctx.createLinearGradient(0, height - botH, 0, height);
  botScrim.addColorStop(0, 'rgba(7, 8, 11, 0)');
  botScrim.addColorStop(1, `rgba(7, 8, 11, ${(0.56 * (1 - zen * 0.48)).toFixed(3)})`);
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, height - botH, width, botH);
}
