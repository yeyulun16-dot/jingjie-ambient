import React, { useEffect, useRef, useState } from 'react';
import {
  Minimize2,
  Minus,
  Pause,
  Play,
  Shuffle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MixVolumes, PerformanceMode, SoundMeta, TimerState } from '../types/mixer';
import type { DesktopBridgeApi } from '../hooks/useDesktopBridge';
import { audioEngine } from '../audio';

interface ZenOverlayProps {
  isOpen: boolean;
  sceneCode: string;
  sceneName: string;
  sounds: SoundMeta[];
  volumes: MixVolumes;
  isPlaying: boolean;
  masterVolume: number;
  isMuted: boolean;
  timer: TimerState;
  performanceMode: PerformanceMode;
  isBackgroundHidden: boolean;
  desktop: DesktopBridgeApi;
  onExit: () => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onMasterVolumeChange: (volume: number) => void;
  onSurpriseMix: () => void;
}

function formatClockTime(date: Date): { hm: string; dateLabel: string } {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const hour = date.getHours();
  const period =
    hour < 5
      ? '深夜'
      : hour < 9
        ? '清晨'
        : hour < 12
          ? '上午'
          : hour < 14
            ? '午间'
            : hour < 18
              ? '午后'
              : hour < 22
                ? '夜晚'
                : '深夜';
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const week = weekdays[date.getDay()];
  return {
    hm: `${h}:${m}`,
    dateLabel: `${period} · ${month}月${day}日 周${week}`,
  };
}

function formatTimerShort(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const ZenOverlay: React.FC<ZenOverlayProps> = ({
  isOpen,
  sceneCode,
  sceneName,
  sounds,
  volumes,
  isPlaying,
  masterVolume,
  isMuted,
  timer,
  performanceMode,
  isBackgroundHidden,
  desktop,
  onExit,
  onTogglePlay,
  onToggleMute,
  onMasterVolumeChange,
  onSurpriseMix,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [isIdle, setIsIdle] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isPlayingRef = useRef(isPlaying);
  const isMutedRef = useRef(isMuted);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Clock tick — pauses cleanly when hidden in tray/background
  useEffect(() => {
    if (!isOpen || isBackgroundHidden) return;
    setNow(new Date());
    let id: number | null = window.setInterval(() => setNow(new Date()), 1000);

    const onVis = () => {
      if (document.hidden) {
        if (id !== null) {
          window.clearInterval(id);
          id = null;
        }
      } else {
        setNow(new Date());
        if (id === null) {
          id = window.setInterval(() => setNow(new Date()), 1000);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      if (id !== null) window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isOpen, isBackgroundHidden]);

  // Auto-dim controls gently after 4s of pointer/keyboard inactivity
  useEffect(() => {
    if (!isOpen) {
      setIsIdle(false);
      return;
    }

    let idleTimer = window.setTimeout(() => setIsIdle(true), 4000);
    const wake = () => {
      setIsIdle(false);
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => setIsIdle(true), 4000);
    };

    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('keydown', wake);

    return () => {
      window.clearTimeout(idleTimer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [isOpen]);

  // Celestial 60-tick horology dial + dual seamless harmonic breathing rings
  // Respects zero-GPU hidden pause, single-frame static mode, and eco/smooth frame caps
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 336;
    const dpr = Math.min(window.devicePixelRatio || 1, performanceMode === 'eco' ? 1.5 : 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const freqBuf = new Uint8Array(128);
    const points = 72;
    const rawPrimary = new Float32Array(points);
    const rawGhost = new Float32Array(points);
    let smoothedEnergy = 0;
    let animId = 0;
    let lastDrawMs = 0;

    const drawClosedSmoothRing = (
      radii: Float32Array,
      cx: number,
      cy: number,
      strokeStyle: string | CanvasGradient,
      lineWidth: number,
      alpha: number
    ) => {
      const pts: { x: number; y: number }[] = new Array(points);
      for (let i = 0; i < points; i++) {
        const prev = radii[(i - 1 + points) % points];
        const curr = radii[i];
        const next = radii[(i + 1) % points];
        const r = prev * 0.25 + curr * 0.5 + next * 0.25;
        const angle = (i / points) * Math.PI * 2;
        pts[i] = {
          x: cx + Math.cos(angle) * r,
          y: cy + Math.sin(angle) * r,
        };
      }

      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      const firstMidX = (pts[points - 1].x + pts[0].x) * 0.5;
      const firstMidY = (pts[points - 1].y + pts[0].y) * 0.5;
      ctx.moveTo(firstMidX, firstMidY);
      for (let i = 0; i < points; i++) {
        const p = pts[i];
        const nextP = pts[(i + 1) % points];
        const midX = (p.x + nextP.x) * 0.5;
        const midY = (p.y + nextP.y) * 0.5;
        ctx.quadraticCurveTo(p.x, p.y, midX, midY);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    const renderFrame = (time: number, staticStill: boolean) => {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;

      const active = isPlayingRef.current && !isMutedRef.current;
      const energy = active && !staticStill ? audioEngine.getEnergyLevel() : 0;
      smoothedEnergy += (energy - smoothedEnergy) * 0.06;
      const data = active && !staticStill ? audioEngine.getAnalyserData(freqBuf) : null;

      // 1. Whisper-thin 60-tick celestial dial ring
      const dialOuterR = 152;
      ctx.save();
      for (let i = 0; i < 60; i++) {
        const angle = ((i * 6 - 90) * Math.PI) / 180;
        const isCardinal = i % 15 === 0;
        const isFive = i % 5 === 0;
        const tickLen = isCardinal ? 8 : isFive ? 5 : 2.8;
        const r1 = dialOuterR - tickLen;
        ctx.strokeStyle = isCardinal
          ? 'rgba(223, 190, 143, 0.34)'
          : isFive
            ? 'rgba(242, 239, 233, 0.16)'
            : 'rgba(242, 239, 233, 0.09)';
        ctx.lineWidth = isCardinal ? 1.1 : 0.8;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
        ctx.lineTo(cx + Math.cos(angle) * dialOuterR, cy + Math.sin(angle) * dialOuterR);
        ctx.stroke();
      }
      ctx.restore();

      const baseR = staticStill
        ? 122
        : 122 + Math.sin(time * 0.00085) * 2.4 + smoothedEnergy * 8.5;
      ctx.strokeStyle = 'rgba(242, 239, 233, 0.07)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR - 14, 0, Math.PI * 2);
      ctx.stroke();

      // 2. Dual seamless symmetrically-folded harmonic breathing rings
      for (let i = 0; i < points; i++) {
        const t = i / points;
        const angle = t * Math.PI * 2;
        if (staticStill) {
          rawPrimary[i] = baseR + Math.sin(angle * 3) * 1.4;
          rawGhost[i] = baseR + 8.5 + Math.cos(angle * 2) * 1.6;
        } else {
          const folded = t <= 0.5 ? t * 2 : (1 - t) * 2;
          const binFloat = folded * 42 + 2;
          const binLow = Math.floor(binFloat);
          const binHigh = data ? Math.min(data.length - 1, binLow + 1) : binLow;
          const frac = binFloat - binLow;
          const sample =
            active && data
              ? (data[binLow] * (1 - frac) + data[binHigh] * frac) / 255
              : 0;

          const primaryWave =
            Math.sin(angle * 3 + time * 0.00105) * 2.2 +
            Math.cos(angle * 5 - time * 0.00075) * 1.4 +
            sample * 12;

          const ghostWave =
            Math.sin(angle * 2 - time * 0.0008 + 1.2) * 3.0 +
            Math.cos(angle * 4 + time * 0.0006) * 1.6 +
            sample * 8.5;

          rawPrimary[i] = baseR + primaryWave;
          rawGhost[i] = baseR + 9 + ghostWave;
        }
      }

      const ringGrad = ctx.createLinearGradient(cx - baseR, cy - baseR, cx + baseR, cy + baseR);
      ringGrad.addColorStop(0, 'rgba(223, 190, 143, 0.72)');
      ringGrad.addColorStop(0.5, 'rgba(245, 243, 238, 0.88)');
      ringGrad.addColorStop(1, 'rgba(223, 190, 143, 0.45)');

      drawClosedSmoothRing(
        rawGhost,
        cx,
        cy,
        'rgba(223, 190, 143, 0.6)',
        0.75,
        active ? 0.3 : 0.14
      );
      drawClosedSmoothRing(
        rawPrimary,
        cx,
        cy,
        ringGrad,
        1.15,
        active ? 0.84 : 0.34
      );
    };

    const stopLoop = () => {
      if (animId !== 0) {
        window.cancelAnimationFrame(animId);
        animId = 0;
      }
    };

    const isHiddenNow = () => document.hidden || isBackgroundHidden;

    if (performanceMode === 'static') {
      if (!isHiddenNow()) renderFrame(0, true);
      const onVis = () => {
        if (!isHiddenNow()) renderFrame(0, true);
      };
      document.addEventListener('visibilitychange', onVis);
      return () => {
        stopLoop();
        document.removeEventListener('visibilitychange', onVis);
      };
    }

    const tick = (time: number) => {
      if (isHiddenNow()) {
        animId = 0;
        return;
      }
      const active = isPlayingRef.current && !isMutedRef.current;
      const targetFps =
        performanceMode === 'eco'
          ? active
            ? 28
            : 12
          : active
            ? 60
            : 24;
      const minInterval = 1000 / targetFps;

      if (lastDrawMs === 0 || time - lastDrawMs >= minInterval) {
        lastDrawMs = time;
        renderFrame(time, false);
      }

      animId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (isHiddenNow() || animId !== 0) return;
      const now = performance.now();
      lastDrawMs = now;
      renderFrame(now, false);
      animId = window.requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      if (isHiddenNow()) stopLoop();
      else startLoop();
    };

    if (!isHiddenNow()) startLoop();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isOpen, performanceMode, isBackgroundHidden, isPlaying, isMuted]);

  if (!isOpen) return null;

  const { hm, dateLabel } = formatClockTime(now);
  const activeSounds = sounds.filter((s) => (volumes[s.id] ?? 0) > 0);
  const effectiveMaster = isMuted ? 0 : Math.round(masterVolume);

  const handleZenBarMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!desktop.isDesktop || e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest('button') !== null) return;
    desktop.startDrag();
  };

  const handleZenBarDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!desktop.isDesktop) return;
    if (e.target instanceof Element && e.target.closest('button') !== null) return;
    desktop.toggleMaximize();
  };

  return (
    <div className="zen-overlay" role="dialog" aria-modal="true" aria-label="纯享模式">
      <div
        className={`zen-top-bar${isIdle ? ' is-idle' : ''}`}
        onMouseDown={handleZenBarMouseDown}
        onDoubleClick={handleZenBarDoubleClick}
      >
        <div className="zen-scene-caption">
          <span className="zen-index-code">{sceneCode}</span>
          <span>{sceneName}</span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
          <button type="button" className="ghost-util-btn" onClick={onExit}>
            <Minimize2 size={14} strokeWidth={1.5} />
            <span>退出纯享</span>
          </button>

          {desktop.isDesktop && (
            <>
              <span className="win-controls-divider" aria-hidden="true" />
              <div className="win-controls" role="group" aria-label="窗口控制">
                <button
                  type="button"
                  className="win-ctrl-btn"
                  onClick={desktop.minimize}
                  aria-label="最小化"
                  title="最小化"
                >
                  <Minus size={13} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  className="win-ctrl-btn is-close"
                  onClick={desktop.closeToTray}
                  aria-label="最小化到系统托盘"
                  title="最小化到系统托盘（后台继续播放）"
                >
                  <X size={14} strokeWidth={1.5} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="zen-center">
        <div className="zen-visual-stage">
          <canvas ref={canvasRef} className="zen-wave-canvas" aria-hidden="true" />
          <div className="zen-clock tabular-nums">{hm}</div>
          <div className="zen-date">{dateLabel}</div>
        </div>

        {timer.isRunning && (
          <div className="zen-timer-caption tabular-nums">
            <span className="util-status-dot" aria-hidden="true" />
            <span>
              {timer.mode === 'sleep'
                ? timer.isFadingOut
                  ? `渐弱静音 · ${formatTimerShort(timer.remainingSeconds)}`
                  : `助眠定时 · ${formatTimerShort(timer.remainingSeconds)}`
                : `${timer.pomodoroPhase === 'focus' ? '专注倒计时' : '小憩倒计时'} · ${formatTimerShort(timer.remainingSeconds)}`}
            </span>
          </div>
        )}

        {activeSounds.length > 0 && (
          <div className="zen-active-line tabular-nums" aria-label="当前开启音轨">
            {activeSounds.map((s) => `${s.name} ${Math.round(volumes[s.id])}`).join('  ·  ')}
          </div>
        )}
      </div>

      <div className={`zen-bottom-dock${isIdle ? ' is-idle' : ''}`}>
        <div className="zen-micro-transport">
          <button
            type="button"
            className={`mini-play-btn${isPlaying ? ' is-playing' : ''}`}
            style={{ width: '34px', height: '34px' }}
            onClick={onTogglePlay}
            aria-label={isPlaying ? '暂停播放' : '开始播放'}
          >
            {isPlaying ? (
              <Pause size={14} fill="currentColor" strokeWidth={1.5} />
            ) : (
              <Play size={14} fill="currentColor" strokeWidth={1.5} style={{ marginLeft: '1px' }} />
            )}
          </button>

          <button
            type="button"
            className={`micro-icon-btn${isMuted ? ' is-muted' : ''}`}
            onClick={onToggleMute}
            aria-label={isMuted ? '取消静音' : '静音'}
          >
            {isMuted || masterVolume === 0 ? (
              <VolumeX size={15} strokeWidth={1.5} />
            ) : (
              <Volume2 size={15} strokeWidth={1.5} />
            )}
          </button>

          <div className="zen-slider-box">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={effectiveMaster}
              onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
              aria-label="纯享模式主音量"
              className={`h-slider is-wide${effectiveMaster === 0 ? ' is-inactive' : ''}`}
              style={{ '--slider-pct': `${effectiveMaster}%` } as React.CSSProperties}
            />
          </div>

          <button
            type="button"
            className="ghost-util-btn"
            onClick={onSurpriseMix}
            title="随机灵感 (R)"
          >
            <Shuffle size={13} strokeWidth={1.5} />
            <span>随机</span>
          </button>
        </div>

        <span className="zen-hint">ESC 退出纯享 · SPACE 播放/暂停 · R 随机灵感</span>
      </div>
    </div>
  );
};
