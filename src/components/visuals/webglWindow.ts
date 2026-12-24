/**
 * Lightweight single-pass WebGL 1.0 Optical Window-Glass Refraction Renderer:
 * - Cover-aspect mapping + smooth 1.1s cinema cross-dissolve between real 35mm darkroom plates
 * - True physical glass raindrop refraction: curved meniscus 2D surface normals refract the real
 *   photograph behind the window (static condensation beads + meandering gravity-sliding drops
 *   with wake trails that physically wipe damp window fog crystal-clear)
 * - ZERO raindrops when uRain <= 0.01 (pure optical darkroom glass)
 * - Physical warmth color grading, subtle fireplace bounce, thunder exposure lift, damped parallax,
 *   medium-format optical vignette, fine monochrome film grain, and top/bottom legibility scrims
 */

export interface WebGLFrameUniforms {
  width: number;
  height: number;
  time: number;
  mix: number;        // 0..1 cross-dissolve from TexA -> TexB
  rain: number;       // 0..1 physical raindrop intensity
  wind: number;       // 0..1 horizontal breeze slant on sliding drops
  fire: number;       // 0..1 fireplace warm lower hearth reflection pulse
  thunder: number;    // 0..1 rare cloud-exposure lightning swell
  warmth: number;     // 0..100 color temperature grading
  zen: number;        // 0..1 zen mode scrim relaxation
  energy: number;     // 0..1 subtle audio breathing modulation
  isPlaying: number;  // 0..1 smooth camera breathing activity
  px: number;         // -1..1 damped mouse parallax X
  py: number;         // -1..1 damped mouse parallax Y
}

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `
precision mediump float;

varying vec2 vUv;

uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform vec2 uResolution;
uniform float uAspectA;
uniform float uAspectB;
uniform float uMix;
uniform float uTime;
uniform float uRain;
uniform float uWind;
uniform float uFire;
uniform float uThunder;
uniform float uWarmth;
uniform float uZen;
uniform float uEnergy;
uniform float uPlaying;
uniform vec2 uParallax;

// Fast hash without trig precision artifacts
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Compute CSS object-fit: cover UV with gentle 1.038x optical overscan for parallax & breathing
vec2 coverUv(vec2 uv, float texAspect, float screenAspect, vec2 offset) {
  vec2 centered = uv - 0.5;
  // Flip Y for standard WebGL HTMLImageElement top-left origin
  centered.y = -centered.y;
  if (screenAspect > texAspect) {
    centered.y *= texAspect / screenAspect;
  } else {
    centered.x *= screenAspect / texAspect;
  }
  // Overscan 1.038x so parallax & rain refraction never clamp edges
  centered = centered / 1.038 + offset;
  return clamp(centered + 0.5, 0.002, 0.998);
}

// Physical sliding raindrop layer:
// Returns vec4(normalX, normalY, dropMask, clearedTrailMask)
vec4 slidingDropLayer(vec2 uv, float t, float scale, float density) {
  vec2 aspect = vec2(2.15, 1.0);
  vec2 st = uv * scale * aspect;

  // Vertical scrolling + subtle horizontal breeze slant
  st.y += t * 0.24;
  st.x -= uv.y * uWind * 0.35 * scale;

  vec2 id = floor(st);
  vec2 gv = fract(st) - 0.5;

  // Per-cell random seed & visibility threshold tied smoothly to rain intensity
  vec2 rnd = hash22(id);
  float present = smoothstep(1.0 - density, 1.0 - density + 0.22, rnd.x);
  if (present <= 0.001) return vec4(0.0);

  // Erratic surface-tension start-stop gravity surge (Martijn Steinrucken wave)
  float colTime = t * (0.42 + rnd.y * 0.35) + rnd.x * 6.28318;
  float ySurge = -sin(colTime + sin(colTime + sin(colTime) * 0.5)) * 0.41;

  // Gentle organic horizontal meander as drop slides down glass
  float w = uv.y * 9.5 + rnd.x * 6.28318;
  float xWobble = (sin(w) * 0.42 + sin(w * 2.13 + rnd.y * 4.0) * 0.22) * (0.42 - abs(gv.x)) * 0.42;
  float xCenter = (rnd.y - 0.5) * 0.44 + xWobble;

  vec2 dropPos = (gv - vec2(xCenter, ySurge)) / aspect;
  // Slightly teardrop/pear-shaped heavy bottom lobe pulled by gravity
  dropPos.y *= (dropPos.y > 0.0 ? 0.86 : 1.18);
  float dDrop = length(dropPos);
  float radius = (0.044 + rnd.x * 0.024) * (0.72 + 0.28 * density);
  float mainDrop = smoothstep(radius, radius * 0.32, dDrop) * present;

  // Residual spherical micro-beads left along the sliding wake above the main drop
  vec2 trailUv = (gv - vec2(xCenter, 0.0)) / aspect;
  float trailY = (fract(gv.y * 8.0) - 0.5) / 8.0;
  float trailMask = smoothstep(-0.02, 0.04, gv.y - ySurge);
  trailMask *= smoothstep(0.48, ySurge + 0.04, gv.y);
  float microDist = length(vec2(trailUv.x, trailY / aspect.y));
  float microBead = smoothstep(radius * 0.36, radius * 0.14, microDist) * trailMask * present * 0.72;

  // Cleared condensation track wiped clean behind the sliding drop
  float fogClear = smoothstep(radius * 1.15, radius * 0.45, abs(trailUv.x)) * trailMask * present;

  // Curved glass dome normal pointing from drop center outward
  vec2 nMain = (dropPos / max(radius, 0.001)) * mainDrop;
  vec2 nBead = (vec2(trailUv.x, trailY) / max(radius * 0.36, 0.001)) * microBead * 0.45;
  float mask = clamp(mainDrop + microBead, 0.0, 1.0);
  return vec4(nMain + nBead, mask, max(mainDrop, fogClear));
}

// Static micro-condensation beads clinging quietly across wet glass
vec3 staticCondensation(vec2 uv, float density) {
  vec2 st = uv * vec2(26.0, 16.0);
  vec2 id = floor(st);
  vec2 gv = fract(st) - 0.5;
  vec2 rnd = hash22(id + 17.3);
  float present = smoothstep(1.0 - density * 0.92, 1.0 - density * 0.92 + 0.25, rnd.x);
  vec2 off = (rnd - 0.5) * 0.50;
  vec2 delta = gv - off;
  float r = 0.09 + rnd.y * 0.12;
  float dist = length(delta);
  float mask = smoothstep(r, r * 0.28, dist) * present;
  vec2 n = (delta / max(r, 0.001)) * mask;
  return vec3(n, mask);
}

// Sample cross-dissolved darkroom photograph pair
vec3 sampleScene(vec2 uv, vec2 offset, float screenAspect) {
  vec2 uvB = coverUv(uv, uAspectB, screenAspect, offset);
  vec3 colB = texture2D(uTexB, uvB).rgb;
  if (uMix >= 0.998) return colB;
  vec2 uvA = coverUv(uv, uAspectA, screenAspect, offset);
  vec3 colA = texture2D(uTexA, uvA).rgb;
  return mix(colA, colB, uMix);
}

// Smooth aspect-corrected 13-tap 2-ring center-weighted Gaussian disc blur for damp window glass.
// Tight sub-2-texel spacing guarantees silky condensation bloom with zero separated dot ghosting.
vec3 sampleFoggedScene(vec2 uv, vec2 offset, float screenAspect, float blurAmount) {
  if (blurAmount <= 0.001) {
    return sampleScene(uv, offset, screenAspect);
  }
  float ry = 0.00155 * blurAmount;
  float rx = ry / max(screenAspect, 0.5);
  float rix = rx * 0.52;
  float riy = ry * 0.52;
  float rdx = rx * 0.7071;
  float rdy = ry * 0.7071;

  // Center core (weight 0.22)
  vec3 sum = sampleScene(uv, offset, screenAspect) * 0.22;

  // Inner cardinal ring at 0.52r (4 taps x 0.115 = 0.46)
  sum += sampleScene(uv + vec2( rix,  0.0), offset, screenAspect) * 0.115;
  sum += sampleScene(uv + vec2(-rix,  0.0), offset, screenAspect) * 0.115;
  sum += sampleScene(uv + vec2( 0.0,  riy), offset, screenAspect) * 0.115;
  sum += sampleScene(uv + vec2( 0.0, -riy), offset, screenAspect) * 0.115;

  // Outer octagon ring at 1.0r (8 taps x 0.04 = 0.32; total = 1.00)
  sum += sampleScene(uv + vec2( rx,   0.0), offset, screenAspect) * 0.04;
  sum += sampleScene(uv + vec2(-rx,   0.0), offset, screenAspect) * 0.04;
  sum += sampleScene(uv + vec2( 0.0,  ry),  offset, screenAspect) * 0.04;
  sum += sampleScene(uv + vec2( 0.0, -ry),  offset, screenAspect) * 0.04;
  sum += sampleScene(uv + vec2( rdx,  rdy), offset, screenAspect) * 0.04;
  sum += sampleScene(uv + vec2(-rdx,  rdy), offset, screenAspect) * 0.04;
  sum += sampleScene(uv + vec2( rdx, -rdy), offset, screenAspect) * 0.04;
  sum += sampleScene(uv + vec2(-rdx, -rdy), offset, screenAspect) * 0.04;

  return sum;
}

void main() {
  float screenAspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uv = vUv;

  // Damped mouse depth parallax (±1.15%) + whisper-slow breathing drift when playing
  vec2 breathe = vec2(
    sin(uTime * 0.09) * 0.0038,
    cos(uTime * 0.07) * 0.0028
  ) * (0.28 + 0.72 * uPlaying);
  vec2 camOffset = uParallax * 0.0115 + breathe;

  vec3 color;

  if (uRain > 0.01) {
    // Aspect-normalized glass coordinate space so raindrops are always circular, never stretched
    vec2 glassUv = vec2(uv.x * screenAspect / 1.6, uv.y);

    // 2 multi-scale sliding gravity drop layers + fine static condensation layer
    vec4 d1 = slidingDropLayer(glassUv, uTime * 0.72, 3.2, clamp(uRain * 0.95, 0.0, 1.0));
    vec4 d2 = slidingDropLayer(glassUv + vec2(1.37, 0.61), uTime * 0.54, 5.4, clamp(uRain * 0.85, 0.0, 1.0));
    vec3 dStatic = staticCondensation(glassUv, clamp(uRain * 0.9, 0.0, 1.0));

    // Combined optical surface normal N and droplet/cleared-fog masks
    vec2 normal2D = d1.xy * 1.15 + d2.xy * 0.8 + dStatic.xy * 0.42;
    float dropMask = clamp(d1.z + d2.z * 0.85 + dStatic.z * 0.55, 0.0, 1.0);
    float clearMask = clamp(max(max(d1.w, d2.w), dStatic.z), 0.0, 1.0);

    // Subtle damp mist softening on untouched glass; sliding drops & trails wipe crystal-clear
    float edgeCondensation = smoothstep(0.28, 0.92, length((uv - 0.5) * vec2(1.15, 1.0)));
    float fogAmount = clamp((uRain * 0.72 + edgeCondensation * uRain * 0.4) * (1.0 - clearMask), 0.0, 1.0);

    // Physical optical refraction: bend ray through curved water meniscus!
    // Inside each drop, sample the sharp unblurred background photograph refracted by -N
    vec2 refractedUv = uv - normal2D * (0.048 * (0.5 + 0.5 * uRain));
    vec3 sharpRefracted = sampleScene(refractedUv, camOffset, screenAspect);
    vec3 dampGlass = sampleFoggedScene(uv, camOffset, screenAspect, fogAmount);

    color = mix(dampGlass, sharpRefracted, clamp(dropMask * 1.25, 0.0, 1.0));

    // Delicate physical optical meniscus shading inside each water droplet:
    // subtle curved lower internal refraction catch-light + crisp upper-left specular pinpoint
    float lowerRefract = clamp(-normal2D.y, 0.0, 1.0) * dropMask;
    float upperMeniscus = clamp(normal2D.y, 0.0, 1.0) * dropMask;
    float spec = pow(clamp(dot(normalize(vec3(normal2D, 0.55)), normalize(vec3(-0.45, 0.62, 0.64))), 0.0, 1.0), 22.0) * dropMask;
    float rim = smoothstep(0.18, 0.82, length(normal2D)) * dropMask;

    // Subtle atmospheric glass tint on untouched misted edges
    color += vec3(0.022, 0.028, 0.036) * fogAmount * (0.45 + 0.55 * edgeCondensation);
    // Inverted internal light boost near lower droplet curve & subtle dark upper edge
    color += (color * 0.32 + vec3(0.055, 0.06, 0.068)) * lowerRefract * 0.65;
    color *= 1.0 - upperMeniscus * 0.16;
    color += vec3(0.72, 0.76, 0.82) * spec * 0.36;
    color += vec3(0.2, 0.22, 0.26) * rim * 0.16;
  } else {
    // ZERO raindrops when uRain <= 0.01: pure crystal-clear optical darkroom glass
    color = sampleScene(uv, camOffset, screenAspect);
  }

  // Warmth physical color-temperature grading (0 = warm Kodak tungsten, 100 = crisp moonlight)
  float warmShift = (50.0 - uWarmth) / 50.0; // +1 warm, -1 cool
  if (warmShift > 0.0) {
    vec3 warmTint = vec3(1.0 + warmShift * 0.12, 1.0 + warmShift * 0.03, 1.0 - warmShift * 0.13);
    color *= warmTint;
    color += vec3(0.032, 0.016, 0.004) * warmShift;
  } else {
    float coolAmt = -warmShift;
    vec3 coolTint = vec3(1.0 - coolAmt * 0.05, 1.0 + coolAmt * 0.01, 1.0 + coolAmt * 0.075);
    color *= coolTint;
  }

  // Subtle physical fireplace hearth warm shadow lift breathing softly in the lower frame
  if (uFire > 0.01) {
    float fireBreath = 0.86 + 0.08 * sin(uTime * 2.1) + 0.06 * sin(uTime * 4.7 + 1.3) + uEnergy * 0.18;
    float lowMask = smoothstep(0.68, 0.0, uv.y);
    float centerMask = exp(-pow((uv.x - 0.56) * 1.45, 2.0));
    float fWeight = uFire * lowMask * (0.55 + 0.45 * centerMask) * fireBreath;
    color += vec3(0.145, 0.064, 0.022) * fWeight;
  }

  // Rare restrained distant thunder cloud-exposure swell in upper sky
  if (uThunder > 0.005) {
    float skyMask = smoothstep(0.22, 0.96, uv.y);
    color += vec3(0.16, 0.18, 0.22) * uThunder * skyMask;
  }

  // Medium-format prime-lens optical vignette
  vec2 vigCoord = (uv - vec2(0.5, 0.48)) * vec2(1.18, 1.05);
  float vig = smoothstep(0.32, 0.96, length(vigCoord));
  color *= 1.0 - vig * 0.42;

  // Seamless darkroom legibility scrims at top header (~14%) & lower console (~36%, softens in Zen)
  float topScrim = smoothstep(0.84, 1.0, uv.y) * (0.42 * (1.0 - uZen * 0.52));
  float botHeight = mix(0.36, 0.18, uZen);
  float botScrim = smoothstep(botHeight, 0.0, uv.y) * (0.52 * (1.0 - uZen * 0.48));
  // Subtle left-side hero typography contrast lift in Window mode (relaxes cleanly in Zen)
  float heroScrim = smoothstep(0.62, 0.0, uv.x) * smoothstep(0.86, 0.22, uv.y) * (0.24 * (1.0 - uZen));

  color *= 1.0 - clamp(topScrim + botScrim + heroScrim, 0.0, 0.72);

  // Ultra-fine monochrome 35mm film grain (~0.018) to prevent 8-bit gradient banding
  float grain = (hash12(gl_FragCoord.xy + fract(uTime * 0.37) * 19.0) - 0.5) * 0.032;
  color = clamp(color + vec3(grain), 0.0, 1.0);

  gl_FragColor = vec4(color, 1.0);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createDarkFallbackTexture(gl: WebGLRenderingContext): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const pixel = new Uint8Array([11, 12, 15, 255]);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return tex;
}

export class WebGLWindowRenderer {
  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly quadBuffer: WebGLBuffer;
  private texA: WebGLTexture;
  private texB: WebGLTexture;
  private aspectA = 1.6;
  private aspectB = 1.6;
  private disposed = false;

  private readonly locTexA: WebGLUniformLocation | null;
  private readonly locTexB: WebGLUniformLocation | null;
  private readonly locResolution: WebGLUniformLocation | null;
  private readonly locAspectA: WebGLUniformLocation | null;
  private readonly locAspectB: WebGLUniformLocation | null;
  private readonly locMix: WebGLUniformLocation | null;
  private readonly locTime: WebGLUniformLocation | null;
  private readonly locRain: WebGLUniformLocation | null;
  private readonly locWind: WebGLUniformLocation | null;
  private readonly locFire: WebGLUniformLocation | null;
  private readonly locThunder: WebGLUniformLocation | null;
  private readonly locWarmth: WebGLUniformLocation | null;
  private readonly locZen: WebGLUniformLocation | null;
  private readonly locEnergy: WebGLUniformLocation | null;
  private readonly locPlaying: WebGLUniformLocation | null;
  private readonly locParallax: WebGLUniformLocation | null;

  public static create(canvas: HTMLCanvasElement): WebGLWindowRenderer | null {
    const attrs: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    };
    const gl =
      (canvas.getContext('webgl', attrs) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl', attrs) as WebGLRenderingContext | null);
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    const quadBuffer = gl.createBuffer();
    const texA = createDarkFallbackTexture(gl);
    const texB = createDarkFallbackTexture(gl);
    if (!quadBuffer || !texA || !texB) {
      if (quadBuffer) gl.deleteBuffer(quadBuffer);
      if (texA) gl.deleteTexture(texA);
      if (texB) gl.deleteTexture(texB);
      gl.deleteProgram(program);
      return null;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    return new WebGLWindowRenderer(gl, program, quadBuffer, texA, texB);
  }

  private constructor(
    gl: WebGLRenderingContext,
    program: WebGLProgram,
    quadBuffer: WebGLBuffer,
    texA: WebGLTexture,
    texB: WebGLTexture,
  ) {
    this.gl = gl;
    this.program = program;
    this.quadBuffer = quadBuffer;
    this.texA = texA;
    this.texB = texB;

    gl.useProgram(program);
    const posLoc = gl.getAttribLocation(program, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    this.locTexA = gl.getUniformLocation(program, 'uTexA');
    this.locTexB = gl.getUniformLocation(program, 'uTexB');
    this.locResolution = gl.getUniformLocation(program, 'uResolution');
    this.locAspectA = gl.getUniformLocation(program, 'uAspectA');
    this.locAspectB = gl.getUniformLocation(program, 'uAspectB');
    this.locMix = gl.getUniformLocation(program, 'uMix');
    this.locTime = gl.getUniformLocation(program, 'uTime');
    this.locRain = gl.getUniformLocation(program, 'uRain');
    this.locWind = gl.getUniformLocation(program, 'uWind');
    this.locFire = gl.getUniformLocation(program, 'uFire');
    this.locThunder = gl.getUniformLocation(program, 'uThunder');
    this.locWarmth = gl.getUniformLocation(program, 'uWarmth');
    this.locZen = gl.getUniformLocation(program, 'uZen');
    this.locEnergy = gl.getUniformLocation(program, 'uEnergy');
    this.locPlaying = gl.getUniformLocation(program, 'uPlaying');
    this.locParallax = gl.getUniformLocation(program, 'uParallax');

    gl.uniform1i(this.locTexA, 0);
    gl.uniform1i(this.locTexB, 1);
  }

  private uploadImage(tex: WebGLTexture, img: HTMLImageElement): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }

  /**
   * Swaps current B into A and uploads the new target photograph into B for smooth cross-dissolve.
   */
  public setNextPlate(img: HTMLImageElement, aspect: number, immediate: boolean): void {
    if (this.disposed || this.gl.isContextLost()) return;
    if (immediate) {
      this.uploadImage(this.texA, img);
      this.uploadImage(this.texB, img);
      this.aspectA = aspect;
      this.aspectB = aspect;
      return;
    }
    // Zero-copy swap: previous B becomes A, upload new plate into recycled A slot (now B)
    const recycled = this.texA;
    this.texA = this.texB;
    this.aspectA = this.aspectB;
    this.texB = recycled;
    this.aspectB = aspect;
    this.uploadImage(this.texB, img);
  }

  public render(u: WebGLFrameUniforms): void {
    if (this.disposed || this.gl.isContextLost()) return;
    const gl = this.gl;

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texA);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texB);

    gl.uniform2f(this.locResolution, u.width, u.height);
    gl.uniform1f(this.locAspectA, this.aspectA);
    gl.uniform1f(this.locAspectB, this.aspectB);
    gl.uniform1f(this.locMix, u.mix);
    gl.uniform1f(this.locTime, u.time);
    gl.uniform1f(this.locRain, u.rain);
    gl.uniform1f(this.locWind, u.wind);
    gl.uniform1f(this.locFire, u.fire);
    gl.uniform1f(this.locThunder, u.thunder);
    gl.uniform1f(this.locWarmth, u.warmth);
    gl.uniform1f(this.locZen, u.zen);
    gl.uniform1f(this.locEnergy, u.energy);
    gl.uniform1f(this.locPlaying, u.isPlaying);
    gl.uniform2f(this.locParallax, u.px, u.py);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    gl.deleteTexture(this.texA);
    gl.deleteTexture(this.texB);
    gl.deleteBuffer(this.quadBuffer);
    gl.deleteProgram(this.program);
  }
}
