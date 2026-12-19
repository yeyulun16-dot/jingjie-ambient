import React, { useEffect, useRef } from 'react';
import type { MixVolumes, PerformanceMode, ThemeMood } from '../types/mixer';
import { audioEngine } from '../audio';
import {
  AtmosphericRenderer,
  createInitialNormalizedVolumes,
  stepNormalizedVolumes,
  type FrameContext,
} from './visuals/layers';
import {
  cloneAtmosphere,
  getInitialAtmosphere,
  resolveTargetAtmosphere,
  stepAtmosphere,
} from './visuals/palettes';
import { createVisualTextures } from './visuals/textures';

export interface AmbientCanvasProps {
  mood: ThemeMood;
  volumes: MixVolumes;
  warmth: number; // 0..100 (low = warmer/softer, high = crisper)
  isPlaying: boolean;
  isZen?: boolean;
  quality?: PerformanceMode; // 'static' | 'eco' | 'smooth', default 'eco'
  isBackgroundHidden?: boolean; // true when minimized to system tray or hidden
}

interface LivePropsState {
  mood: ThemeMood;
  volumes: MixVolumes;
  warmth: number;
  isPlaying: boolean;
  isZen: boolean;
  quality: PerformanceMode;
  isBackgroundHidden: boolean;
}

interface EngineController {
  handleQualityOrVisibilityChange: () => void;
  onVisualPropsChanged: () => void;
}

const WRAPPER_STYLE: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 0,
  pointerEvents: 'none',
  overflow: 'hidden',
  backgroundColor: '#0A0B0E',
};

const CANVAS_STYLE: React.CSSProperties = {
  width: '100%',
  height: '100%',
  display: 'block',
};

function getDprCap(quality: PerformanceMode): number {
  if (quality === 'eco') return 1.25;
  if (quality === 'static') return 1.5;
  return 2;
}

export const AmbientCanvas: React.FC<AmbientCanvasProps> = ({
  mood,
  volumes,
  warmth,
  isPlaying,
  isZen = false,
  quality = 'eco',
  isBackgroundHidden = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<EngineController | null>(null);

  const liveRef = useRef<LivePropsState>({
    mood,
    volumes,
    warmth,
    isPlaying,
    isZen,
    quality,
    isBackgroundHidden,
  });

  liveRef.current.mood = mood;
  liveRef.current.volumes = volumes;
  liveRef.current.warmth = warmth;
  liveRef.current.isPlaying = isPlaying;
  liveRef.current.isZen = isZen;
  liveRef.current.quality = quality;
  liveRef.current.isBackgroundHidden = isBackgroundHidden;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const textures = createVisualTextures(ctx);
    const renderer = new AtmosphericRenderer();

    const initialProps = liveRef.current;
    const currentAtmo = getInitialAtmosphere(initialProps.mood);
    const targetAtmo = cloneAtmosphere(currentAtmo);
    resolveTargetAtmosphere(initialProps.mood, initialProps.volumes, currentAtmo);
    resolveTargetAtmosphere(initialProps.mood, initialProps.volumes, targetAtmo);

    const currentVols = createInitialNormalizedVolumes(initialProps.volumes);

    let width = Math.max(1, container.clientWidth || window.innerWidth);
    let height = Math.max(1, container.clientHeight || window.innerHeight);
    let currentAppliedDpr = 0;

    let animId = 0;
    let staticFrameId = 0;
    let hasDrawnOnce = false;

    let targetPx = 0;
    let targetPy = 0;
    let smoothedPx = 0;
    let smoothedPy = 0;

    let smoothedEnergy = 0;
    let smoothedWarmth = Number.isFinite(initialProps.warmth) ? initialProps.warmth : 60;
    let smoothedZen = initialProps.isZen ? 1 : 0;
    let smoothedTimeScale = initialProps.isPlaying ? 1.0 : 0.36;

    // Seed visualTime slightly past 0 so static stills show organic balanced wave/firefly phases
    let visualTime = 4.2;
    let realTime = 4.2;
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

    const cancelStaticFrame = () => {
      if (staticFrameId !== 0) {
        window.cancelAnimationFrame(staticFrameId);
        staticFrameId = 0;
      }
    };

    // Reusable frame context object (zero per-frame heap allocations)
    const frame: FrameContext = {
      ctx,
      width,
      height,
      time: visualTime,
      realTime,
      dt: 0,
      realDt: 0,
      energy: 0,
      warmth: smoothedWarmth,
      zenFactor: smoothedZen,
      density: initialProps.quality === 'eco' ? 0.68 : 1.0,
      px: 0,
      py: 0,
      atmo: currentAtmo,
      vol: currentVols,
      textures,
    };

    const renderStaticStill = () => {
      staticFrameId = 0;
      if (isEffectivelyHidden()) return;
      const props = liveRef.current;

      // Snap cleanly to target mood/volumes/warmth/zen with zero stale transition lag
      resolveTargetAtmosphere(props.mood, props.volumes, currentAtmo);
      resolveTargetAtmosphere(props.mood, props.volumes, targetAtmo);
      stepNormalizedVolumes(currentVols, props.volumes, 1);

      const clampedWarmth = Number.isFinite(props.warmth)
        ? Math.max(0, Math.min(100, props.warmth))
        : 60;
      smoothedWarmth = clampedWarmth;
      smoothedZen = props.isZen ? 1 : 0;
      smoothedPx = 0;
      smoothedPy = 0;
      targetPx = 0;
      targetPy = 0;

      frame.width = width;
      frame.height = height;
      frame.time = visualTime;
      frame.realTime = realTime;
      frame.dt = 0;
      frame.realDt = 0;
      frame.energy = props.isPlaying ? 0.14 : 0.04;
      frame.warmth = smoothedWarmth;
      frame.zenFactor = smoothedZen;
      frame.density = 1.0; // Full detail on single-frame painting (0% ongoing GPU cost)
      frame.px = 0;
      frame.py = 0;

      renderer.render(frame);
      hasDrawnOnce = true;
    };

    const requestStaticPaint = () => {
      if (isEffectivelyHidden() || staticFrameId !== 0) return;
      staticFrameId = window.requestAnimationFrame(renderStaticStill);
    };

    const tick = (now: number) => {
      animId = 0;
      const props = liveRef.current;
      if (isEffectivelyHidden() || props.quality === 'static') {
        return;
      }

      // Enforce per-tier frame-rate cap cleanly (30/12fps in eco, 60/24fps in smooth)
      const minIntervalMs =
        props.quality === 'eco'
          ? props.isPlaying
            ? 1000 / 30
            : 1000 / 12
          : props.isPlaying
            ? 1000 / 62
            : 1000 / 24;

      const elapsedMs = now - lastDrawTimestamp;
      if (hasDrawnOnce && elapsedMs < minIntervalMs - 1.5) {
        animId = window.requestAnimationFrame(tick);
        return;
      }

      lastDrawTimestamp = now;
      hasDrawnOnce = true;

      // Clamp to 120ms so 12fps paused frames keep exact natural motion while tab restores never jump
      const rawDt = elapsedMs * 0.001;
      const realDt = rawDt > 0 ? Math.min(rawDt, 0.12) : 0.016;

      const reduceMotion = reducedMotionQuery?.matches ?? false;
      const targetScale = reduceMotion ? 0.14 : props.isPlaying ? 1.0 : 0.36;

      const scaleAlpha = 1 - Math.exp(-3.2 * realDt);
      const colorAlpha = 1 - Math.exp(-2.1 * realDt);
      const volAlpha = 1 - Math.exp(-4.2 * realDt);
      const energyAlpha = 1 - Math.exp(-5.0 * realDt);
      const parallaxAlpha = 1 - Math.exp(-3.4 * realDt);

      smoothedTimeScale += (targetScale - smoothedTimeScale) * scaleAlpha;
      const dt = realDt * smoothedTimeScale;
      visualTime += dt;
      realTime += realDt;

      const desiredPx = reduceMotion ? 0 : targetPx;
      const desiredPy = reduceMotion ? 0 : targetPy;
      smoothedPx += (desiredPx - smoothedPx) * parallaxAlpha;
      smoothedPy += (desiredPy - smoothedPy) * parallaxAlpha;

      const levels = audioEngine.getVisualLevels(props.volumes);
      resolveTargetAtmosphere(props.mood, levels, targetAtmo);
      stepAtmosphere(currentAtmo, targetAtmo, colorAlpha);
      stepNormalizedVolumes(currentVols, levels, volAlpha);

      const targetWarmth = Number.isFinite(props.warmth)
        ? Math.max(0, Math.min(100, props.warmth))
        : 60;
      smoothedWarmth += (targetWarmth - smoothedWarmth) * volAlpha;

      const targetZen = props.isZen ? 1 : 0;
      smoothedZen += (targetZen - smoothedZen) * scaleAlpha;

      const rawEnergy = props.isPlaying ? audioEngine.getEnergyLevel() : 0;
      smoothedEnergy += (rawEnergy - smoothedEnergy) * energyAlpha;

      frame.width = width;
      frame.height = height;
      frame.time = visualTime;
      frame.realTime = realTime;
      frame.dt = dt;
      frame.realDt = realDt;
      frame.energy = smoothedEnergy;
      frame.warmth = smoothedWarmth;
      frame.zenFactor = smoothedZen;
      frame.density = props.quality === 'eco' ? 0.68 : 1.0;
      frame.px = smoothedPx;
      frame.py = smoothedPy;

      renderer.render(frame);

      animId = window.requestAnimationFrame(tick);
    };

    const syncLoopState = () => {
      if (isEffectivelyHidden()) {
        // Zero-GPU background / tray pause: cancel all RAF work completely
        cancelLoop();
        cancelStaticFrame();
        targetPx = 0;
        targetPy = 0;
        return;
      }

      if (liveRef.current.quality === 'static') {
        cancelLoop();
        requestStaticPaint();
        return;
      }

      cancelStaticFrame();
      if (animId === 0) {
        lastDrawTimestamp = performance.now();
        // Force immediate first frame upon resume or mode switch
        hasDrawnOnce = false;
        animId = window.requestAnimationFrame(tick);
      }
    };

    const resize = () => {
      const dprCap = getDprCap(liveRef.current.quality);
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const nextW = Math.max(1, container.clientWidth || window.innerWidth);
      const nextH = Math.max(1, container.clientHeight || window.innerHeight);
      width = nextW;
      height = nextH;

      const pixelW = Math.max(1, Math.floor(width * dpr));
      const pixelH = Math.max(1, Math.floor(height * dpr));
      const resized =
        canvas.width !== pixelW || canvas.height !== pixelH || currentAppliedDpr !== dpr;

      if (resized) {
        canvas.width = pixelW;
        canvas.height = pixelH;
        currentAppliedDpr = dpr;
        hasDrawnOnce = false;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (resized && !isEffectivelyHidden() && liveRef.current.quality === 'static') {
        requestStaticPaint();
      }
    };

    resize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', resize, { passive: true });

    const handlePointerMove = (ev: PointerEvent) => {
      if (
        ev.pointerType === 'touch' ||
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

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', handlePointerReset, { passive: true });
    window.addEventListener('blur', handlePointerReset, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    controllerRef.current = {
      handleQualityOrVisibilityChange: () => {
        resize();
        syncLoopState();
      },
      onVisualPropsChanged: () => {
        if (!isEffectivelyHidden() && liveRef.current.quality === 'static') {
          requestStaticPaint();
        }
      },
    };

    syncLoopState();

    return () => {
      controllerRef.current = null;
      cancelLoop();
      cancelStaticFrame();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerReset);
      window.removeEventListener('blur', handlePointerReset);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, []);

  // React immediately when performance tier or background/tray visibility toggles
  useEffect(() => {
    controllerRef.current?.handleQualityOrVisibilityChange();
  }, [quality, isBackgroundHidden]);

  // Repaint a single crisp frame in 'static' mode whenever visual state changes
  useEffect(() => {
    controllerRef.current?.onVisualPropsChanged();
  }, [mood, volumes, warmth, isZen, isPlaying]);

  return (
    <div
      ref={containerRef}
      className="ambient-canvas-layer"
      style={WRAPPER_STYLE}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="ambient-canvas-el" style={CANVAS_STYLE} />
    </div>
  );
};

export default AmbientCanvas;
