import React, { useEffect, useRef } from 'react';
import type {
  MixVolumes,
  PerformanceMode,
  ThemeMood,
  VisualStageMode,
} from '../types/mixer';
import { audioEngine } from '../audio';
import {
  render2DFallbackPhoto,
  renderHardwareChassisBackdrop,
} from './visuals/hardwareBackdrop';
import {
  resolveScenePlateUrl,
  ScenePlateCache,
  type LoadedPlate,
} from './visuals/scenePlates';
import {
  WebGLWindowRenderer,
  type WebGLFrameUniforms,
} from './visuals/webglWindow';

export interface AmbientCanvasProps {
  mood: ThemeMood;
  activePresetId?: string | null;
  volumes: MixVolumes;
  warmth: number; // 0..100 (low = warmer/softer, high = crisper)
  isPlaying: boolean;
  isZen?: boolean;
  visualMode?: VisualStageMode; // 'window' (default) | 'hardware'
  customPhotoUrl?: string | null; // user-imported custom local photo URL/DataURL
  quality?: PerformanceMode; // 'static' | 'eco' | 'smooth', default 'eco'
  isBackgroundHidden?: boolean; // true when minimized to system tray or hidden
}

interface LivePropsState {
  mood: ThemeMood;
  activePresetId: string | null;
  volumes: MixVolumes;
  warmth: number;
  isPlaying: boolean;
  isZen: boolean;
  visualMode: VisualStageMode;
  customPhotoUrl: string | null;
  quality: PerformanceMode;
  isBackgroundHidden: boolean;
}

interface EngineController {
  handleModeQualityOrVisibilityChange: () => void;
  handleVisualStateChange: () => void;
}

const WRAPPER_STYLE: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 0,
  pointerEvents: 'none',
  overflow: 'hidden',
  backgroundColor: '#0A0B0E',
};

const CANVAS_FILL_STYLE: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  display: 'block',
};

const CROSSFADE_DURATION_SEC = 1.1;

function getDprCap(quality: PerformanceMode, visualMode: VisualStageMode): number {
  if (visualMode === 'hardware') return 1.5;
  if (quality === 'eco') return 1.25;
  if (quality === 'static') return 1.5;
  return 2.0;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

export const AmbientCanvas: React.FC<AmbientCanvasProps> = ({
  mood,
  activePresetId = null,
  volumes,
  warmth,
  isPlaying,
  isZen = false,
  visualMode = 'window',
  customPhotoUrl = null,
  quality = 'eco',
  isBackgroundHidden = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const surface2dCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<EngineController | null>(null);

  const liveRef = useRef<LivePropsState>({
    mood,
    activePresetId,
    volumes,
    warmth,
    isPlaying,
    isZen,
    visualMode,
    customPhotoUrl,
    quality,
    isBackgroundHidden,
  });

  liveRef.current.mood = mood;
  liveRef.current.activePresetId = activePresetId ?? null;
  liveRef.current.volumes = volumes;
  liveRef.current.warmth = warmth;
  liveRef.current.isPlaying = isPlaying;
  liveRef.current.isZen = isZen;
  liveRef.current.visualMode = visualMode;
  liveRef.current.customPhotoUrl = customPhotoUrl ?? null;
  liveRef.current.quality = quality;
  liveRef.current.isBackgroundHidden = isBackgroundHidden;

  useEffect(() => {
    const container = containerRef.current;
    const glCanvas = glCanvasRef.current;
    const surface2dCanvas = surface2dCanvasRef.current;
    if (!container || !glCanvas || !surface2dCanvas) return;

    const ctx2d = surface2dCanvas.getContext('2d', { alpha: false });
    let glRenderer = WebGLWindowRenderer.create(glCanvas);
    const plateCache = new ScenePlateCache();

    let width = Math.max(1, container.clientWidth || window.innerWidth);
    let height = Math.max(1, container.clientHeight || window.innerHeight);
    let appliedGlDpr = 0;
    let applied2dDpr = 0;

    let animId = 0;
    let singleFrameId = 0;
    let hasDrawnWindowOnce = false;
    let isUnmounted = false;

    // Plate cross-dissolve state
    let currentPlate: LoadedPlate | null = null;
    let prevPlate: LoadedPlate | null = null;
    let desiredUrl = '';
    let loadSerial = 0;
    let mixRaw = 1.0;

    // Smoothed physical optical parameters
    const initProps = liveRef.current;
    const calcTargetRain = (v: MixVolumes): number =>
      clamp01(Math.max(v.rain ?? 0, (v.rainRoof ?? 0) * 0.88) / 100);

    let smoothedRain = calcTargetRain(initProps.volumes);
    let smoothedWind = clamp01((initProps.volumes.wind ?? 0) / 100);
    let smoothedFire = clamp01((initProps.volumes.fireplace ?? 0) / 100);
    let smoothedWarmth = Number.isFinite(initProps.warmth) ? initProps.warmth : 60;
    let smoothedZen = initProps.isZen ? 1 : 0;
    let smoothedPlaying = initProps.isPlaying ? 1 : 0;
    let smoothedEnergy = 0;

    // Restrained distant thunder cloud-exposure swell state
    let thunderLevel = 0;
    let thunderCooldown = 5.5;
    let thunderSecondaryPending = false;
    let thunderSecondaryTimer = 0;

    // Damped mouse depth parallax (-1..1)
    let targetPx = 0;
    let targetPy = 0;
    let smoothedPx = 0;
    let smoothedPy = 0;

    let visualTime = 6.0;
    let lastDrawTimestamp = performance.now();

    const reducedMotionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    const isEffectivelyHidden = (): boolean =>
      Boolean(document.hidden || liveRef.current.isBackgroundHidden);

    const cancelLoop = () => {
      if (animId !== 0) {
        window.cancelAnimationFrame(animId);
        animId = 0;
      }
    };

    const cancelSingleFrame = () => {
      if (singleFrameId !== 0) {
        window.cancelAnimationFrame(singleFrameId);
        singleFrameId = 0;
      }
    };

    const syncCanvasVisibilityDom = () => {
      const useHardware = liveRef.current.visualMode === 'hardware';
      const useWebGL = !useHardware && glRenderer !== null;
      glCanvas.style.display = useWebGL ? 'block' : 'none';
      surface2dCanvas.style.display = useWebGL ? 'none' : 'block';
    };

    const resize = () => {
      const props = liveRef.current;
      const dprCap = getDprCap(props.quality, props.visualMode);
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      width = Math.max(1, container.clientWidth || window.innerWidth);
      height = Math.max(1, container.clientHeight || window.innerHeight);

      const pixelW = Math.max(1, Math.floor(width * dpr));
      const pixelH = Math.max(1, Math.floor(height * dpr));

      if (props.visualMode === 'hardware' || glRenderer === null) {
        if (
          surface2dCanvas.width !== pixelW ||
          surface2dCanvas.height !== pixelH ||
          applied2dDpr !== dpr
        ) {
          surface2dCanvas.width = pixelW;
          surface2dCanvas.height = pixelH;
          applied2dDpr = dpr;
          hasDrawnWindowOnce = false;
        }
        if (ctx2d) {
          ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }

      if (glRenderer !== null) {
        const glCap = getDprCap(props.quality, 'window');
        const glDpr = Math.min(window.devicePixelRatio || 1, glCap);
        const glW = Math.max(1, Math.floor(width * glDpr));
        const glH = Math.max(1, Math.floor(height * glDpr));
        if (glCanvas.width !== glW || glCanvas.height !== glH || appliedGlDpr !== glDpr) {
          glCanvas.width = glW;
          glCanvas.height = glH;
          appliedGlDpr = glDpr;
          hasDrawnWindowOnce = false;
        }
      }
    };

    // Reusable uniforms struct (zero per-frame allocations)
    const uniforms: WebGLFrameUniforms = {
      width,
      height,
      time: visualTime,
      mix: 1.0,
      rain: smoothedRain,
      wind: smoothedWind,
      fire: smoothedFire,
      thunder: 0,
      warmth: smoothedWarmth,
      zen: smoothedZen,
      energy: 0,
      isPlaying: smoothedPlaying,
      px: 0,
      py: 0,
    };

    const drawWindowFrame = () => {
      const easedMix = smoothstep01(mixRaw);
      if (glRenderer) {
        uniforms.width = width;
        uniforms.height = height;
        uniforms.time = visualTime;
        uniforms.mix = easedMix;
        uniforms.rain = smoothedRain;
        uniforms.wind = smoothedWind;
        uniforms.fire = smoothedFire;
        uniforms.thunder = thunderLevel;
        uniforms.warmth = smoothedWarmth;
        uniforms.zen = smoothedZen;
        uniforms.energy = smoothedEnergy;
        uniforms.isPlaying = smoothedPlaying;
        uniforms.px = smoothedPx;
        uniforms.py = smoothedPy;
        glRenderer.render(uniforms);
      } else if (ctx2d) {
        render2DFallbackPhoto(
          ctx2d,
          width,
          height,
          prevPlate ? prevPlate.image : null,
          currentPlate ? currentPlate.image : null,
          easedMix,
          smoothedWarmth,
          smoothedZen,
          smoothedPx,
          smoothedPy,
        );
      }
      hasDrawnWindowOnce = true;
    };

    const paintSingleFrame = () => {
      singleFrameId = 0;
      if (isEffectivelyHidden()) return;
      const props = liveRef.current;

      syncCanvasVisibilityDom();

      if (props.visualMode === 'hardware') {
        if (ctx2d) {
          renderHardwareChassisBackdrop(ctx2d, width, height, props.warmth);
        }
        return;
      }

      // Window mode static frame: snap cleanly to target photograph & optical parameters
      smoothedRain = calcTargetRain(props.volumes);
      smoothedWind = clamp01((props.volumes.wind ?? 0) / 100);
      smoothedFire = clamp01((props.volumes.fireplace ?? 0) / 100);
      smoothedWarmth = Number.isFinite(props.warmth)
        ? Math.max(0, Math.min(100, props.warmth))
        : 60;
      smoothedZen = props.isZen ? 1 : 0;
      smoothedPlaying = props.isPlaying ? 1 : 0;
      smoothedEnergy = props.isPlaying ? 0.14 : 0;
      thunderLevel = 0;
      smoothedPx = 0;
      smoothedPy = 0;
      targetPx = 0;
      targetPy = 0;
      mixRaw = 1.0;

      drawWindowFrame();
    };

    const requestSinglePaint = () => {
      if (isEffectivelyHidden() || singleFrameId !== 0) return;
      singleFrameId = window.requestAnimationFrame(paintSingleFrame);
    };

    const ensureDesiredPlateLoaded = () => {
      const props = liveRef.current;
      if (props.visualMode === 'hardware') return;

      const nextUrl = resolveScenePlateUrl(
        props.mood,
        props.activePresetId,
        props.volumes,
        props.customPhotoUrl,
      );
      if (nextUrl === desiredUrl && currentPlate !== null) return;
      desiredUrl = nextUrl;

      const applyPlate = (plate: LoadedPlate) => {
        if (isUnmounted) return;
        const isFirst = currentPlate === null;
        const isSame = currentPlate !== null && currentPlate.url === plate.url;
        if (isSame) return;

        const isStatic = liveRef.current.quality === 'static';
        prevPlate = isFirst ? plate : currentPlate;
        currentPlate = plate;

        if (glRenderer) {
          glRenderer.setNextPlate(plate.image, plate.aspect, isFirst || isStatic);
        }

        mixRaw = isFirst || isStatic ? 1.0 : 0.0;
        hasDrawnWindowOnce = false;

        if (!isEffectivelyHidden() && liveRef.current.visualMode === 'window') {
          if (isStatic) {
            requestSinglePaint();
          } else if (animId === 0) {
            lastDrawTimestamp = performance.now();
            animId = window.requestAnimationFrame(tick);
          }
        }
      };

      const cached = plateCache.getLoaded(nextUrl);
      if (cached) {
        applyPlate(cached);
        return;
      }

      const token = ++loadSerial;
      void plateCache.load(nextUrl).then((plate) => {
        if (isUnmounted || token !== loadSerial) return;
        if (plate) {
          applyPlate(plate);
          return;
        }
        // Safe fallback to built-in mood photograph if a custom photo URL fails
        if (props.customPhotoUrl) {
          const fallbackUrl = resolveScenePlateUrl(
            props.mood,
            props.activePresetId,
            props.volumes,
            null,
          );
          void plateCache.load(fallbackUrl).then((fb) => {
            if (!isUnmounted && token === loadSerial && fb) {
              applyPlate(fb);
            }
          });
        }
      });
    };

    const tick = (now: number) => {
      animId = 0;
      const props = liveRef.current;
      if (
        isEffectivelyHidden() ||
        props.visualMode === 'hardware' ||
        props.quality === 'static'
      ) {
        return;
      }

      const isDissolving = mixRaw < 0.999;
      const minIntervalMs =
        props.quality === 'eco'
          ? props.isPlaying || isDissolving
            ? 1000 / 30
            : 1000 / 12
          : props.isPlaying || isDissolving
            ? 1000 / 62
            : 1000 / 24;

      const elapsedMs = now - lastDrawTimestamp;
      if (hasDrawnWindowOnce && elapsedMs < minIntervalMs - 1.5) {
        animId = window.requestAnimationFrame(tick);
        return;
      }

      lastDrawTimestamp = now;
      const rawDt = elapsedMs * 0.001;
      const realDt = rawDt > 0 ? Math.min(rawDt, 0.12) : 0.016;

      const reduceMotion = reducedMotionQuery?.matches ?? false;
      const timeScale = reduceMotion ? 0.15 : props.isPlaying ? 1.0 : 0.32;
      const dt = realDt * timeScale;
      visualTime += dt;

      // Advance 1.1s cinema cross-dissolve smoothly
      if (mixRaw < 1.0) {
        mixRaw = Math.min(1.0, mixRaw + realDt / CROSSFADE_DURATION_SEC);
      }

      // Exponential smoothing for optical parameters
      const paramAlpha = 1 - Math.exp(-4.0 * realDt);
      const parallaxAlpha = 1 - Math.exp(-3.4 * realDt);
      const energyAlpha = 1 - Math.exp(-5.0 * realDt);

      const targetRain = calcTargetRain(props.volumes);
      const targetWind = clamp01((props.volumes.wind ?? 0) / 100);
      const targetFire = clamp01((props.volumes.fireplace ?? 0) / 100);
      const targetWarmth = Number.isFinite(props.warmth)
        ? Math.max(0, Math.min(100, props.warmth))
        : 60;
      const targetZen = props.isZen ? 1 : 0;
      const targetPlay = props.isPlaying ? 1 : 0;

      smoothedRain += (targetRain - smoothedRain) * paramAlpha;
      smoothedWind += (targetWind - smoothedWind) * paramAlpha;
      smoothedFire += (targetFire - smoothedFire) * paramAlpha;
      smoothedWarmth += (targetWarmth - smoothedWarmth) * paramAlpha;
      smoothedZen += (targetZen - smoothedZen) * paramAlpha;
      smoothedPlaying += (targetPlay - smoothedPlaying) * paramAlpha;

      const rawEnergy = props.isPlaying ? audioEngine.getEnergyLevel() : 0;
      smoothedEnergy += (rawEnergy - smoothedEnergy) * energyAlpha;

      const desiredPx = reduceMotion ? 0 : targetPx;
      const desiredPy = reduceMotion ? 0 : targetPy;
      smoothedPx += (desiredPx - smoothedPx) * parallaxAlpha;
      smoothedPy += (desiredPy - smoothedPy) * parallaxAlpha;

      // Rare restrained natural thunder cloud-exposure swell
      const thunderAmt = clamp01((props.volumes.thunder ?? 0) / 100);
      if (thunderAmt <= 0.02) {
        thunderLevel *= Math.exp(-realDt * 5.0);
        thunderSecondaryPending = false;
      } else {
        thunderLevel *= Math.exp(-realDt * 3.2);
        if (thunderSecondaryPending) {
          thunderSecondaryTimer -= realDt;
          if (thunderSecondaryTimer <= 0) {
            thunderSecondaryPending = false;
            thunderLevel = Math.max(thunderLevel, (0.32 + Math.random() * 0.28) * thunderAmt);
          }
        }
        thunderCooldown -= dt;
        if (thunderCooldown <= 0) {
          thunderCooldown = Math.max(6.0, (17.0 - thunderAmt * 7.5) * (0.65 + Math.random() * 0.7));
          thunderLevel = (0.4 + Math.random() * 0.35) * thunderAmt;
          if (Math.random() < 0.6) {
            thunderSecondaryPending = true;
            thunderSecondaryTimer = 0.16 + Math.random() * 0.2;
          }
        }
      }

      drawWindowFrame();

      animId = window.requestAnimationFrame(tick);
    };

    const syncLoopState = () => {
      syncCanvasVisibilityDom();

      if (isEffectivelyHidden()) {
        // Zero-GPU background / tray pause
        cancelLoop();
        cancelSingleFrame();
        targetPx = 0;
        targetPy = 0;
        return;
      }

      if (liveRef.current.visualMode === 'hardware') {
        cancelLoop();
        requestSinglePaint();
        return;
      }

      ensureDesiredPlateLoaded();

      if (liveRef.current.quality === 'static') {
        cancelLoop();
        requestSinglePaint();
        return;
      }

      cancelSingleFrame();
      if (animId === 0) {
        lastDrawTimestamp = performance.now();
        hasDrawnWindowOnce = false;
        animId = window.requestAnimationFrame(tick);
      }
    };

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      cancelLoop();
    };

    const handleContextRestored = () => {
      glRenderer = WebGLWindowRenderer.create(glCanvas);
      if (glRenderer && currentPlate) {
        glRenderer.setNextPlate(currentPlate.image, currentPlate.aspect, true);
      }
      resize();
      syncLoopState();
    };

    glCanvas.addEventListener('webglcontextlost', handleContextLost, false);
    glCanvas.addEventListener('webglcontextrestored', handleContextRestored, false);

    resize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        resize();
        if (
          !isEffectivelyHidden() &&
          (liveRef.current.visualMode === 'hardware' || liveRef.current.quality === 'static')
        ) {
          requestSinglePaint();
        }
      });
      resizeObserver.observe(container);
    }

    const handleWindowResize = () => {
      resize();
      if (
        !isEffectivelyHidden() &&
        (liveRef.current.visualMode === 'hardware' || liveRef.current.quality === 'static')
      ) {
        requestSinglePaint();
      }
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (
        ev.pointerType === 'touch' ||
        liveRef.current.visualMode === 'hardware' ||
        liveRef.current.quality === 'static' ||
        isEffectivelyHidden()
      ) {
        return;
      }
      const nx = (ev.clientX / Math.max(1, width)) * 2 - 1;
      const ny = (ev.clientY / Math.max(1, height)) * 2 - 1;
      targetPx = Math.max(-1, Math.min(1, -nx));
      targetPy = Math.max(-1, Math.min(1, -ny));
    };

    const handlePointerReset = () => {
      targetPx = 0;
      targetPy = 0;
    };

    const handleVisibilityChange = () => {
      syncLoopState();
    };

    window.addEventListener('resize', handleWindowResize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', handlePointerReset, { passive: true });
    window.addEventListener('blur', handlePointerReset, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    controllerRef.current = {
      handleModeQualityOrVisibilityChange: () => {
        resize();
        syncLoopState();
      },
      handleVisualStateChange: () => {
        if (isEffectivelyHidden()) return;
        if (liveRef.current.visualMode === 'hardware') {
          requestSinglePaint();
          return;
        }
        ensureDesiredPlateLoaded();
        if (liveRef.current.quality === 'static') {
          requestSinglePaint();
        }
      },
    };

    syncLoopState();

    return () => {
      isUnmounted = true;
      controllerRef.current = null;
      cancelLoop();
      cancelSingleFrame();
      glCanvas.removeEventListener('webglcontextlost', handleContextLost);
      glCanvas.removeEventListener('webglcontextrestored', handleContextRestored);
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerReset);
      window.removeEventListener('blur', handlePointerReset);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (glRenderer) {
        glRenderer.dispose();
        glRenderer = null;
      }
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.handleModeQualityOrVisibilityChange();
  }, [visualMode, quality, isBackgroundHidden]);

  useEffect(() => {
    controllerRef.current?.handleVisualStateChange();
  }, [mood, activePresetId, volumes, warmth, isZen, isPlaying, customPhotoUrl]);

  return (
    <div
      ref={containerRef}
      className="ambient-canvas-layer"
      style={WRAPPER_STYLE}
      aria-hidden="true"
    >
      <canvas ref={glCanvasRef} className="ambient-canvas-el" style={CANVAS_FILL_STYLE} />
      <canvas ref={surface2dCanvasRef} className="ambient-canvas-el" style={CANVAS_FILL_STYLE} />
    </div>
  );
};

export default AmbientCanvas;
