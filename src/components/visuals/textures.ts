/**
 * Pre-rendered procedural offscreen textures for gallery-grade 60fps rendering:
 * - Gaussian monochrome analog film grain tile (zero 8-bit gradient banding)
 * - Vintage Zeiss/Leica 50mm f/1.4 optical bokeh discs (spherical-aberration edge rim)
 * - True refractive windowpane raindrops (circular & pear-shaped, lower refraction crescent)
 * - Photographic nocturnal lunar disc with organic maria + natural multi-puff moonlit clouds
 * - Glowing golden-jade firefly sprite, incandescent ember halos, and mood-tinted mist puffs
 */

export interface VisualTextures {
  grainCanvas: HTMLCanvasElement;
  grainPattern: CanvasPattern | null;
  bokehWarmDisc: HTMLCanvasElement;
  bokehWarmHex: HTMLCanvasElement;
  bokehCopperDisc: HTMLCanvasElement;
  bokehIvoryDisc: HTMLCanvasElement;
  bokehCoolDisc: HTMLCanvasElement;
  dropCoolRound: HTMLCanvasElement;
  dropWarmRound: HTMLCanvasElement;
  dropCoolPear: HTMLCanvasElement;
  dropWarmPear: HTMLCanvasElement;
  lunarDisc: HTMLCanvasElement;
  cloudClusterA: HTMLCanvasElement;
  cloudClusterB: HTMLCanvasElement;
  fireflySprite: HTMLCanvasElement;
  emberSprite: HTMLCanvasElement;
  starGlowWarm: HTMLCanvasElement;
  starGlowCool: HTMLCanvasElement;
  mistCool: HTMLCanvasElement;
  mistSage: HTMLCanvasElement;
  mistWarm: HTMLCanvasElement;
  darkRiftPuff: HTMLCanvasElement;
}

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

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create offscreen 2D canvas context');
  }
  return [c, ctx];
}

/** Fine monochrome silver-halide analog film grain tile (256x256) */
function buildFilmGrainCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rand = mulberry32(41093);

  for (let i = 0; i < data.length; i += 4) {
    const g = (rand() + rand() + rand()) / 3;
    const v = Math.max(0, Math.min(255, Math.round(g * 255)));
    data[i] = Math.min(255, v + 3);
    data[i + 1] = v;
    data[i + 2] = Math.max(0, v - 4);
    data[i + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Vintage Zeiss/Leica 50mm f/1.4 optical bokeh disc:
 * Creamy velvety inner gradient + authentic crisp spherical-aberration bright outer rim.
 */
function buildBokehDisc(
  r: number,
  g: number,
  b: number,
  hexAperture: boolean,
): HTMLCanvasElement {
  const size = 160;
  const half = size / 2;
  const radius = size * 0.41;
  const [canvas, ctx] = createCanvas(size, size);

  ctx.save();
  ctx.translate(half, half);

  const outerHalo = ctx.createRadialGradient(0, 0, radius * 0.65, 0, 0, half);
  outerHalo.addColorStop(0.0, `rgba(${r},${g},${b},0.22)`);
  outerHalo.addColorStop(0.55, `rgba(${r},${g},${b},0.065)`);
  outerHalo.addColorStop(1.0, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = outerHalo;
  ctx.beginPath();
  ctx.arc(0, 0, half, 0, Math.PI * 2);
  ctx.fill();

  const traceAperturePath = (rad: number) => {
    ctx.beginPath();
    if (hexAperture) {
      const sides = 7;
      const cornerPull = 0.96;
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2 - Math.PI / 7;
        const a1 = ((i + 1) / sides) * Math.PI * 2 - Math.PI / 7;
        const am = (a0 + a1) * 0.5;
        const x0 = Math.cos(a0) * rad;
        const y0 = Math.sin(a0) * rad;
        const xm = Math.cos(am) * rad * cornerPull;
        const ym = Math.sin(am) * rad * cornerPull;
        const x1 = Math.cos(a1) * rad;
        const y1 = Math.sin(a1) * rad;
        if (i === 0) ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(xm, ym, x1, y1);
      }
      ctx.closePath();
    } else {
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
    }
  };

  traceAperturePath(radius);

  const hiR = Math.min(255, r + 32);
  const hiG = Math.min(255, g + 28);
  const hiB = Math.min(255, b + 20);
  const body = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  body.addColorStop(0.0, `rgba(${r},${g},${b},0.22)`);
  body.addColorStop(0.55, `rgba(${r},${g},${b},0.26)`);
  body.addColorStop(0.76, `rgba(${r},${g},${b},0.32)`);
  body.addColorStop(0.88, `rgba(${hiR},${hiG},${hiB},0.58)`);
  body.addColorStop(0.95, `rgba(${hiR},${hiG},${hiB},0.42)`);
  body.addColorStop(1.0, `rgba(${r},${g},${b},0.0)`);
  ctx.fillStyle = body;
  ctx.fill();

  ctx.save();
  ctx.clip();

  traceAperturePath(radius * 0.91);
  ctx.strokeStyle = `rgba(${hiR},${hiG},${hiB},0.34)`;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 248, 236, 0.065)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  const sheen = ctx.createRadialGradient(
    -radius * 0.28,
    -radius * 0.3,
    0,
    -radius * 0.28,
    -radius * 0.3,
    radius * 0.85,
  );
  sheen.addColorStop(0, 'rgba(255, 250, 240, 0.16)');
  sheen.addColorStop(1, 'rgba(255, 250, 240, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

  ctx.restore();
  ctx.restore();
  return canvas;
}

/**
 * Refined refractive windowpane raindrop sprite (circular or gravity pear-shaped):
 * Crisp translucent glass dome + luminous curved lower optical refraction crescent + specular dot.
 */
function buildRefractiveDroplet(
  r: number,
  g: number,
  b: number,
  pearShaped: boolean,
): HTMLCanvasElement {
  const w = 64;
  const h = pearShaped ? 80 : 64;
  const cx = w * 0.5;
  const cy = pearShaped ? h * 0.56 : h * 0.5;
  const rx = 20;
  const ry = pearShaped ? 27 : 20;
  const [canvas, ctx] = createCanvas(w, h);

  const traceDrop = (ox: number, oy: number, scale = 1) => {
    const sx = rx * scale;
    const sy = ry * scale;
    ctx.beginPath();
    if (pearShaped) {
      ctx.moveTo(ox, oy - sy);
      ctx.bezierCurveTo(
        ox + sx * 0.46,
        oy - sy * 0.52,
        ox + sx * 1.06,
        oy + sy * 0.08,
        ox + sx * 0.94,
        oy + sy * 0.56,
      );
      ctx.bezierCurveTo(
        ox + sx * 0.8,
        oy + sy * 1.02,
        ox - sx * 0.8,
        oy + sy * 1.02,
        ox - sx * 0.94,
        oy + sy * 0.56,
      );
      ctx.bezierCurveTo(
        ox - sx * 1.06,
        oy + sy * 0.08,
        ox - sx * 0.46,
        oy - sy * 0.52,
        ox,
        oy - sy,
      );
      ctx.closePath();
    } else {
      ctx.ellipse(ox, oy, sx, sy * 1.04, 0, 0, Math.PI * 2);
    }
  };

  // Soft cast micro-shadow beneath glass droplet
  ctx.save();
  traceDrop(cx + 0.8, cy + 2.6, 1.02);
  ctx.fillStyle = 'rgba(2, 4, 8, 0.36)';
  ctx.fill();
  ctx.restore();

  // Translucent dome body (inverted optical luminance: dark upper sky, bright lower ground/light)
  ctx.save();
  traceDrop(cx, cy, 1.0);
  const bodyGrad = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
  bodyGrad.addColorStop(0.0, 'rgba(6, 10, 16, 0.44)');
  bodyGrad.addColorStop(0.36, `rgba(${Math.round(r * 0.36)},${Math.round(g * 0.38)},${Math.round(b * 0.42)},0.18)`);
  bodyGrad.addColorStop(0.74, `rgba(${r},${g},${b},0.34)`);
  bodyGrad.addColorStop(1.0, `rgba(${Math.min(255, r + 46)},${Math.min(255, g + 44)},${Math.min(255, b + 38)},0.74)`);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  ctx.clip();

  // Luminous lower internal caustic refraction bloom
  const lowerGlow = ctx.createRadialGradient(
    cx,
    cy + ry * 0.82,
    1.2,
    cx,
    cy + ry * 0.72,
    rx * 1.12,
  );
  lowerGlow.addColorStop(0.0, `rgba(${Math.min(255, r + 58)},${Math.min(255, g + 54)},${Math.min(255, b + 48)},0.92)`);
  lowerGlow.addColorStop(0.42, `rgba(${r},${g},${b},0.36)`);
  lowerGlow.addColorStop(1.0, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = lowerGlow;
  ctx.fillRect(0, 0, w, h);

  // Delicate curved bright lower-rim refraction crescent
  ctx.strokeStyle = `rgba(${Math.min(255, r + 62)},${Math.min(255, g + 58)},${Math.min(255, b + 52)},0.86)`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy + (pearShaped ? ry * 0.24 : 0), rx * 0.88, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();

  // Dark upper inner meniscus edge
  ctx.strokeStyle = 'rgba(4, 6, 11, 0.52)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy - (pearShaped ? ry * 0.12 : 0), rx * 0.9, Math.PI * 1.14, Math.PI * 1.86);
  ctx.stroke();

  // Crisp upper-left pinpoint specular highlight
  const specX = cx - rx * 0.34;
  const specY = cy - ry * (pearShaped ? 0.12 : 0.34);
  const specGrad = ctx.createRadialGradient(specX, specY, 0, specX, specY, rx * 0.3);
  specGrad.addColorStop(0.0, 'rgba(255, 254, 250, 0.96)');
  specGrad.addColorStop(0.32, 'rgba(244, 248, 255, 0.48)');
  specGrad.addColorStop(1.0, 'rgba(240, 245, 255, 0)');
  ctx.fillStyle = specGrad;
  ctx.beginPath();
  ctx.arc(specX, specY, rx * 0.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  traceDrop(cx, cy, 1.0);
  ctx.strokeStyle = `rgba(${Math.min(255, r + 28)},${Math.min(255, g + 28)},${Math.min(255, b + 28)},0.28)`;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  return canvas;
}

/** Photographic pale alabaster nocturnal moon disc (160x160) with subtle organic lunar maria */
function buildLunarDisc(): HTMLCanvasElement {
  const size = 160;
  const half = size / 2;
  const moonR = 26;
  const [canvas, ctx] = createCanvas(size, size);

  const corona = ctx.createRadialGradient(half, half, moonR * 0.85, half, half, half);
  corona.addColorStop(0.0, 'rgba(232, 238, 245, 0.36)');
  corona.addColorStop(0.28, 'rgba(212, 224, 236, 0.14)');
  corona.addColorStop(0.65, 'rgba(182, 200, 220, 0.036)');
  corona.addColorStop(1.0, 'rgba(160, 182, 206, 0)');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(half, half, moonR, 0, Math.PI * 2);
  ctx.clip();

  const surface = ctx.createRadialGradient(
    half - moonR * 0.24,
    half - moonR * 0.24,
    moonR * 0.1,
    half,
    half,
    moonR * 1.05,
  );
  surface.addColorStop(0.0, 'rgba(248, 250, 252, 0.94)');
  surface.addColorStop(0.65, 'rgba(228, 235, 242, 0.84)');
  surface.addColorStop(0.92, 'rgba(196, 208, 222, 0.68)');
  surface.addColorStop(1.0, 'rgba(176, 192, 210, 0.42)');
  ctx.fillStyle = surface;
  ctx.fillRect(half - moonR, half - moonR, moonR * 2, moonR * 2);

  const maria: Array<[number, number, number, number, number]> = [
    [-0.22, -0.18, 0.38, 0.28, 0.14],
    [0.24, -0.06, 0.32, 0.26, 0.13],
    [0.06, 0.18, 0.36, 0.22, 0.1],
    [-0.3, 0.22, 0.24, 0.18, 0.09],
    [0.34, 0.24, 0.2, 0.15, 0.11],
  ];
  for (let i = 0; i < maria.length; i++) {
    const [mx, my, rx, ry, a] = maria[i];
    ctx.save();
    ctx.translate(half + mx * moonR, half + my * moonR);
    ctx.scale(1, ry / rx);
    const mg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * moonR);
    mg.addColorStop(0, `rgba(110, 126, 146, ${a})`);
    mg.addColorStop(0.7, `rgba(125, 140, 158, ${(a * 0.45).toFixed(3)})`);
    mg.addColorStop(1, 'rgba(130, 145, 162, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, rx * moonR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  const limb = ctx.createRadialGradient(half, half, moonR * 0.88, half, half, moonR * 1.18);
  limb.addColorStop(0, 'rgba(245, 248, 252, 0)');
  limb.addColorStop(0.5, 'rgba(236, 242, 248, 0.24)');
  limb.addColorStop(1, 'rgba(236, 242, 248, 0)');
  ctx.fillStyle = limb;
  ctx.beginPath();
  ctx.arc(half, half, moonR * 1.18, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

/**
 * Natural organic multi-puff feathered silver-rimmed moon cloud cluster (ZERO flat horizontal bars).
 * Built from 16 asymmetric overlapping puffs with subtle silver moonlit edges and softer indigo core.
 */
function buildOrganicCloudCluster(seed: number): HTMLCanvasElement {
  const w = 360;
  const h = 190;
  const [canvas, ctx] = createCanvas(w, h);
  const rand = mulberry32(seed);

  // Soft scattered organic cumulus/altocumulus cloud puffs
  const puffCount = 16;
  for (let i = 0; i < puffCount; i++) {
    const t = i / (puffCount - 1);
    const px = w * (0.18 + t * 0.64 + (rand() - 0.5) * 0.14);
    // Natural billowing arch — higher near center, tapering softly at cloud wings
    const arch = Math.sin(t * Math.PI);
    const py = h * (0.56 - arch * 0.16 + (rand() - 0.5) * 0.22);
    const rx = (28 + arch * 44 + rand() * 24);
    const ry = rx * (0.54 + rand() * 0.28);
    const alpha = (0.06 + arch * 0.11 + rand() * 0.05);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((rand() - 0.5) * 0.35);
    ctx.scale(1, ry / rx);

    // Silver-lit outer cloud rim blending softly into translucent nocturnal mist
    const grad = ctx.createRadialGradient(
      (rand() - 0.5) * rx * 0.25,
      rx * 0.14,
      0,
      0,
      0,
      rx,
    );
    grad.addColorStop(0.0, `rgba(218, 230, 242, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.48, `rgba(182, 200, 220, ${(alpha * 0.52).toFixed(3)})`);
    grad.addColorStop(0.78, `rgba(148, 168, 192, ${(alpha * 0.16).toFixed(3)})`);
    grad.addColorStop(1.0, 'rgba(130, 152, 178, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return canvas;
}

/** Bioluminescent golden-jade firefly halo sprite (64x64) for midsummer dusk */
function buildFireflySprite(): HTMLCanvasElement {
  const size = 64;
  const half = size / 2;
  const [canvas, ctx] = createCanvas(size, size);

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(252, 254, 224, 1.0)');
  grad.addColorStop(0.14, 'rgba(226, 238, 156, 0.86)');
  grad.addColorStop(0.38, 'rgba(176, 208, 118, 0.32)');
  grad.addColorStop(0.72, 'rgba(122, 166, 98, 0.08)');
  grad.addColorStop(1.0, 'rgba(92, 138, 86, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** Incandescent ember spark glow sprite (white-gold core -> molten ember orange) */
function buildEmberSprite(): HTMLCanvasElement {
  const size = 64;
  const half = size / 2;
  const [canvas, ctx] = createCanvas(size, size);

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 250, 232, 1.0)');
  grad.addColorStop(0.14, 'rgba(252, 214, 138, 0.86)');
  grad.addColorStop(0.38, 'rgba(226, 126, 52, 0.34)');
  grad.addColorStop(0.72, 'rgba(182, 70, 24, 0.08)');
  grad.addColorStop(1.0, 'rgba(140, 40, 14, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** Delicate astronomical micro-halo for 1st & 2nd magnitude stars */
function buildStarGlow(r: number, g: number, b: number): HTMLCanvasElement {
  const size = 48;
  const half = size / 2;
  const [canvas, ctx] = createCanvas(size, size);
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.18, `rgba(${r},${g},${b},0.48)`);
  grad.addColorStop(0.5, `rgba(${r},${g},${b},0.10)`);
  grad.addColorStop(1.0, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** Multi-lobed soft feathered mist bank sprite (280x150) */
function buildMistPuff(r: number, g: number, b: number, peakScale = 1): HTMLCanvasElement {
  const w = 280;
  const h = 150;
  const [canvas, ctx] = createCanvas(w, h);

  const lobes: Array<[number, number, number, number]> = [
    [0.5, 0.54, 0.44, 0.28 * peakScale],
    [0.32, 0.56, 0.34, 0.22 * peakScale],
    [0.68, 0.52, 0.35, 0.22 * peakScale],
    [0.44, 0.42, 0.28, 0.16 * peakScale],
    [0.59, 0.44, 0.26, 0.14 * peakScale],
  ];

  for (let i = 0; i < lobes.length; i++) {
    const [lx, ly, lr, alpha] = lobes[i];
    const cx = lx * w;
    const cy = ly * h;
    const rx = lr * w;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.46);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(alpha * 0.38).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return canvas;
}

export function createVisualTextures(ctx: CanvasRenderingContext2D): VisualTextures {
  const grainCanvas = buildFilmGrainCanvas();
  const grainPattern = ctx.createPattern(grainCanvas, 'repeat');

  return {
    grainCanvas,
    grainPattern,
    bokehWarmDisc: buildBokehDisc(234, 186, 120, false),
    bokehWarmHex: buildBokehDisc(226, 168, 102, true),
    bokehCopperDisc: buildBokehDisc(198, 130, 72, false),
    bokehIvoryDisc: buildBokehDisc(242, 226, 198, false),
    bokehCoolDisc: buildBokehDisc(206, 218, 232, false),
    dropCoolRound: buildRefractiveDroplet(188, 206, 226, false),
    dropWarmRound: buildRefractiveDroplet(226, 178, 118, false),
    dropCoolPear: buildRefractiveDroplet(190, 208, 228, true),
    dropWarmPear: buildRefractiveDroplet(228, 178, 116, true),
    lunarDisc: buildLunarDisc(),
    cloudClusterA: buildOrganicCloudCluster(73109),
    cloudClusterB: buildOrganicCloudCluster(94823),
    fireflySprite: buildFireflySprite(),
    emberSprite: buildEmberSprite(),
    starGlowWarm: buildStarGlow(244, 224, 192),
    starGlowCool: buildStarGlow(204, 222, 246),
    mistCool: buildMistPuff(196, 212, 228, 1.0),
    mistSage: buildMistPuff(180, 206, 194, 1.0),
    mistWarm: buildMistPuff(214, 178, 140, 0.95),
    darkRiftPuff: buildMistPuff(5, 6, 11, 1.5),
  };
}
