import React, { useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SOUND_CATEGORIES } from '../data/sounds';
import type { MixVolumes, PerformanceMode, SoundCategory, SoundMeta } from '../types/mixer';
import type { HistoryDirection } from '../utils/mixHistory';
import { audioEngine } from '../audio';

interface HorizonScopeProps {
  isPlaying: boolean;
  isMuted: boolean;
  width?: number;
  height?: number;
  compact?: boolean;
  performanceMode?: PerformanceMode;
  isBackgroundHidden?: boolean;
}

/**
 * Dual-layer silky acoustic oscilloscope / optical string with Hann window taper.
 * Respects zero-GPU background pause (document.hidden || isBackgroundHidden),
 * single-frame static mode, and eco 28fps / smooth 60fps throttling.
 */
export const HorizonScope: React.FC<HorizonScopeProps> = ({
  isPlaying,
  isMuted,
  width = 180,
  height = 32,
  compact = false,
  performanceMode = 'eco',
  isBackgroundHidden = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playingRef = useRef(isPlaying);
  const mutedRef = useRef(isMuted);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    mutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, performanceMode === 'eco' ? 1.5 : 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const buf = new Uint8Array(128);
    let smoothedAmp = 0;
    let animId = 0;
    let lastDrawMs = 0;

    const renderFrame = (now: number, staticStill: boolean) => {
      ctx.clearRect(0, 0, width, height);

      const active = playingRef.current && !mutedRef.current;
      const data = active && !staticStill ? audioEngine.getAnalyserData(buf) : null;
      const energy = active && !staticStill ? audioEngine.getEnergyLevel() : 0;
      smoothedAmp += (energy - smoothedAmp) * 0.085;

      const midY = height * 0.5;
      const maxAmp = height * 0.38;

      // Ultra-faint tapered optical reference baseline
      const baseGrad = ctx.createLinearGradient(0, 0, width, 0);
      baseGrad.addColorStop(0, 'rgba(242, 239, 233, 0)');
      baseGrad.addColorStop(0.2, 'rgba(242, 239, 233, 0.09)');
      baseGrad.addColorStop(0.8, 'rgba(242, 239, 233, 0.09)');
      baseGrad.addColorStop(1, 'rgba(242, 239, 233, 0)');
      ctx.strokeStyle = baseGrad;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      const segments = compact ? 36 : 64;

      const drawString = (
        lineWidth: number,
        phaseShift: number,
        speedMul: number,
        ampScale: number,
        gradStops: [number, string][]
      ) => {
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        for (const [stop, color] of gradStops) {
          grad.addColorStop(stop, color);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();

        for (let i = 0; i <= segments; i++) {
          const t = i / segments;
          const x = t * width;
          const hann = 0.5 * (1 - Math.cos(2 * Math.PI * t));
          let disp = 0;

          if (staticStill) {
            const calmAmp = active ? (compact ? 2.4 : 3.6) : compact ? 0.85 : 1.1;
            disp = Math.sin(t * Math.PI * 4 + phaseShift) * hann * calmAmp * ampScale;
          } else if (active && data && data.length > 0) {
            const binF = t * 34 + 2;
            const b0 = Math.min(data.length - 1, Math.floor(binF));
            const b1 = Math.min(data.length - 1, b0 + 1);
            const frac = binF - b0;
            const norm = (data[b0] * (1 - frac) + data[b1] * frac) / 255;

            const carrier =
              Math.sin(t * Math.PI * 5 + now * 0.0029 * speedMul + phaseShift) * 0.62 +
              Math.sin(t * Math.PI * 9 - now * 0.0019 * speedMul + phaseShift * 1.4) * 0.38;
            disp = carrier * hann * Math.min(maxAmp, (2.2 + smoothedAmp * 7.5 + norm * 7.5) * ampScale);
          } else {
            disp =
              Math.sin(t * Math.PI * 3 + now * 0.00075 * speedMul + phaseShift) *
              hann *
              (compact ? 1.0 : 1.45) *
              ampScale;
          }

          const y = midY + disp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.stroke();
      };

      // Ghost harmonic echo line
      drawString(0.75, 1.35, 0.78, 0.72, [
        [0, 'rgba(223, 190, 143, 0)'],
        [0.18, active ? 'rgba(223, 190, 143, 0.28)' : 'rgba(242, 239, 233, 0.12)'],
        [0.5, active ? 'rgba(242, 239, 233, 0.30)' : 'rgba(242, 239, 233, 0.14)'],
        [0.82, active ? 'rgba(223, 190, 143, 0.28)' : 'rgba(242, 239, 233, 0.12)'],
        [1, 'rgba(223, 190, 143, 0)'],
      ]);

      // Primary silky ivory-brass optical string
      drawString(compact ? 1.1 : 1.25, 0, 1.0, 1.0, [
        [0, 'rgba(223, 190, 143, 0)'],
        [0.16, active ? 'rgba(223, 190, 143, 0.80)' : 'rgba(242, 239, 233, 0.26)'],
        [0.5, active ? 'rgba(245, 243, 238, 0.95)' : 'rgba(242, 239, 233, 0.38)'],
        [0.84, active ? 'rgba(223, 190, 143, 0.80)' : 'rgba(242, 239, 233, 0.26)'],
        [1, 'rgba(223, 190, 143, 0)'],
      ]);
    };

    const stopLoop = () => {
      if (animId !== 0) {
        window.cancelAnimationFrame(animId);
        animId = 0;
      }
    };

    const isHiddenNow = () => document.hidden || isBackgroundHidden;

    // Static mode: single calm optical frame, ZERO continuous RAF
    if (performanceMode === 'static') {
      if (!isHiddenNow()) {
        renderFrame(0, true);
      }
      const onVis = () => {
        if (!isHiddenNow()) renderFrame(0, true);
      };
      document.addEventListener('visibilitychange', onVis);
      return () => {
        stopLoop();
        document.removeEventListener('visibilitychange', onVis);
      };
    }

    const tick = (now: number) => {
      if (isHiddenNow()) {
        animId = 0;
        return;
      }
      const active = playingRef.current && !mutedRef.current;
      const targetFps =
        performanceMode === 'eco'
          ? active
            ? 28
            : 12
          : active
            ? 60
            : 24;
      const minInterval = 1000 / targetFps;

      if (lastDrawMs === 0 || now - lastDrawMs >= minInterval) {
        lastDrawMs = now;
        renderFrame(now, false);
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

    if (!isHiddenNow()) {
      startLoop();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [width, height, compact, performanceMode, isBackgroundHidden, isPlaying, isMuted]);

  return (
    <div
      className="horizon-scope-wrap"
      style={{ width: `${width}px`, height: `${height}px` }}
      aria-hidden="true"
      title="实时声场波形"
    >
      <canvas ref={canvasRef} style={{ width: `${width}px`, height: `${height}px`, display: 'block' }} />
    </div>
  );
};

function getToneWord(warmth: number): string {
  if (warmth <= 32) return '醇厚';
  if (warmth <= 58) return '温润';
  if (warmth <= 78) return '均衡';
  return '通透';
}

interface MasterBarProps {
  sounds: SoundMeta[];
  volumes: MixVolumes;
  isPlaying: boolean;
  masterVolume: number;
  isMuted: boolean;
  warmth: number;
  activeSoundCount: number;
  sceneName: string;
  selectedCategory: SoundCategory | 'all';
  onlyActive: boolean;
  isCollapsed: boolean;
  performanceMode: PerformanceMode;
  isBackgroundHidden: boolean;
  onSelectCategory: (cat: SoundCategory | 'all') => void;
  onToggleOnlyActive: () => void;
  onTogglePlay: () => void;
  onMasterVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onWarmthChange: (warmth: number, gesture?: symbol) => void;
  canUndo: boolean;
  canRedo: boolean;
  onHistory: (direction: HistoryDirection) => void;
  onResetMix: () => void;
  onToggleCollapse: () => void;
}

export const MasterBar: React.FC<MasterBarProps> = ({
  sounds,
  volumes,
  isPlaying,
  masterVolume,
  isMuted,
  warmth,
  activeSoundCount,
  sceneName,
  selectedCategory,
  onlyActive,
  isCollapsed,
  performanceMode,
  isBackgroundHidden,
  onSelectCategory,
  onToggleOnlyActive,
  onTogglePlay,
  onMasterVolumeChange,
  onToggleMute,
  onWarmthChange,
  canUndo,
  canRedo,
  onHistory,
  onResetMix,
  onToggleCollapse,
}) => {
  const warmthGesture = useRef<symbol>();
  const effectiveMaster = isMuted ? 0 : Math.round(masterVolume);
  const roundedWarmth = Math.round(warmth);
  const toneWord = getToneWord(roundedWarmth);

  const getCategoryStats = (catId: SoundCategory | 'all') => {
    if (catId === 'all') {
      return { total: sounds.length, hasActive: activeSoundCount > 0 };
    }
    const list = sounds.filter((s) => s.category === catId);
    return {
      total: list.length,
      hasActive: list.some((s) => (volumes[s.id] ?? 0) > 0),
    };
  };

  return (
    <div className={`console-strip${isCollapsed ? '' : ' has-rack'}`} role="region" aria-label="主控条">
      <div className="console-strip-left">
        {isCollapsed ? (
          <div className="console-collapsed-summary">
            <button
              type="button"
              className={`mini-play-btn${isPlaying ? ' is-playing' : ''}`}
              onClick={onTogglePlay}
              aria-label={isPlaying ? '暂停播放' : '开始播放'}
            >
              {isPlaying ? (
                <Pause size={12} fill="currentColor" strokeWidth={1.6} />
              ) : (
                <Play size={12} fill="currentColor" strokeWidth={1.6} style={{ marginLeft: '1px' }} />
              )}
            </button>
            <span className="collapsed-title">{sceneName}</span>
            <HorizonScope
              isPlaying={isPlaying}
              isMuted={isMuted}
              width={72}
              height={22}
              compact
              performanceMode={performanceMode}
              isBackgroundHidden={isBackgroundHidden}
            />
            <span className="collapsed-meta tabular-nums">
              {activeSoundCount} CH · {isPlaying ? 'LIVE' : 'STANDBY'}
            </span>
          </div>
        ) : (
          <>
            <div className="console-cat-nav" role="tablist" aria-label="声音分类">
              {SOUND_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                const { total, hasActive } = getCategoryStats(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`console-cat-btn${isSelected ? ' is-active' : ''}`}
                    onClick={() => onSelectCategory(cat.id)}
                  >
                    <span>{cat.label}</span>
                    <span className="console-cat-count tabular-nums">{total}</span>
                    {hasActive && cat.id !== 'all' && (
                      <span className="console-cat-dot" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className={`console-active-filter${onlyActive ? ' is-active' : ''}`}
              aria-pressed={onlyActive}
              onClick={onToggleOnlyActive}
            >
              <span className="arch-check-dot" aria-hidden="true" />
              <span className="tabular-nums">仅已启用 ({activeSoundCount})</span>
            </button>
          </>
        )}
      </div>

      <div className="console-strip-right">
        {/* Precision Master Volume */}
        <div className="micro-fader-group">
          <button
            type="button"
            className={`micro-icon-btn${isMuted ? ' is-muted' : ''}`}
            onClick={onToggleMute}
            aria-label={isMuted ? '取消静音 (M)' : '静音 (M)'}
            title={isMuted ? '取消静音 (M)' : '静音 (M)'}
          >
            {isMuted || masterVolume === 0 ? (
              <VolumeX size={14} strokeWidth={1.5} />
            ) : (
              <Volume2 size={14} strokeWidth={1.5} />
            )}
          </button>
          <span className="micro-label">主音量</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={effectiveMaster}
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            aria-label="主音量"
            className={`h-slider${effectiveMaster === 0 ? ' is-inactive' : ''}`}
            style={{ '--slider-pct': `${effectiveMaster}%` } as React.CSSProperties}
          />
          <span className="micro-val tabular-nums">{isMuted ? '0' : effectiveMaster}</span>
        </div>

        {/* Precision Warmth Filter with Tonal Readout */}
        <div
          className="micro-fader-group"
          title={`音色暖度：${toneWord} (${roundedWarmth}) — 向左更醇厚护耳，向右更清澈通透`}
        >
          <span className="micro-label">暖度</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={roundedWarmth}
            onPointerDown={() => { warmthGesture.current = Symbol(); }}
            onPointerUp={() => { warmthGesture.current = undefined; }}
            onPointerCancel={() => { warmthGesture.current = undefined; }}
            onBlur={() => { warmthGesture.current = undefined; }}
            onChange={(e) => onWarmthChange(Number(e.target.value), warmthGesture.current)}
            aria-label="音色暖度"
            className="h-slider"
            style={{ '--slider-pct': `${roundedWarmth}%` } as React.CSSProperties}
          />
          <span className="micro-tone-readout tabular-nums">
            <span className="micro-tone-word">{toneWord}</span>
            <span className="micro-val" style={{ minWidth: '18px' }}>{roundedWarmth}</span>
          </span>
        </div>

        <div className="console-actions" role="group" aria-label="混音操作">
          <button
            type="button"
            className="console-action-btn history-btn"
            onClick={() => onHistory('undo')}
            disabled={!canUndo}
            aria-label="撤销混音"
            aria-keyshortcuts="Control+Z Meta+Z"
            title="撤销混音 (Ctrl+Z)"
          >
            <Undo2 size={15} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="console-action-btn history-btn"
            onClick={() => onHistory('redo')}
            disabled={!canRedo}
            aria-label="重做混音"
            aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z"
            title="重做混音 (Ctrl+Y / Ctrl+Shift+Z)"
          >
            <Redo2 size={15} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="console-action-btn"
            onClick={onResetMix}
            disabled={activeSoundCount === 0}
            title="将全部音轨音量归零"
          >
            <RotateCcw size={12} strokeWidth={1.5} />
            <span>归零</span>
          </button>

          <button
            type="button"
            className="console-action-btn is-collapse"
            onClick={onToggleCollapse}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? '展开多轨调音台' : '收起调音台以欣赏画布'}
          >
            {isCollapsed ? (
              <>
                <ChevronUp size={13} strokeWidth={1.5} />
                <span>调音台</span>
              </>
            ) : (
              <>
                <ChevronDown size={13} strokeWidth={1.5} />
                <span>收起</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
