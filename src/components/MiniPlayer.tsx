import type { CSSProperties } from 'react';
import { Expand, GripVertical, Pause, Pin, Play, Timer, Volume2, VolumeX, X } from 'lucide-react';
import type { DesktopBridgeApi } from '../hooks/useDesktopBridge';
import type { PerformanceMode, TimerState } from '../types/mixer';
import { HorizonScope } from './MasterBar';
import { formatTimerClock } from './TimerPanel';

interface Props {
  desktop: DesktopBridgeApi;
  scene: string;
  playing: boolean;
  muted: boolean;
  volume: number;
  timer: TimerState;
  task: string;
  performanceMode: PerformanceMode;
  onPlay: () => void;
  onMute: () => void;
  onVolume: (value: number) => void;
  onTimer: () => void;
}

export function MiniPlayer({
  desktop,
  scene,
  playing,
  muted,
  volume,
  timer,
  task,
  performanceMode,
  onPlay,
  onMute,
  onVolume,
  onTimer,
}: Props) {
  const phase = timer.mode === 'sleep' ? '助眠' : timer.pomodoroPhase === 'focus' ? '专注' : '休息';
  const progress =
    timer.totalSeconds > 0
      ? Math.max(0, Math.min(1, 1 - timer.remainingSeconds / timer.totalSeconds))
      : 0;
  const effectiveVolume = muted ? 0 : Math.round(volume);

  return (
    <main className="mini-player" aria-label="静界迷你悬浮控制台">
      <div className="mini-head">
        <div
          className="mini-grip"
          onMouseDown={(e) => {
            if (e.button === 0) desktop.startDrag();
          }}
          title="拖动悬浮窗"
        >
          <GripVertical size={13} strokeWidth={1.5} className="mini-grip-icon" />
          <strong>{scene}</strong>
          <HorizonScope
            isPlaying={playing}
            isMuted={muted}
            width={56}
            height={18}
            compact
            performanceMode={performanceMode}
            isBackgroundHidden={desktop.isHidden}
          />
        </div>

        <div className="mini-head-actions">
          <button
            type="button"
            aria-label="窗口置顶"
            aria-pressed={desktop.pinned}
            title={desktop.pinned ? '取消置顶' : '窗口置顶'}
            onClick={() => desktop.setPinned(!desktop.pinned)}
          >
            <Pin size={12.5} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            aria-label="还原主窗口"
            title="还原主窗口 (Esc)"
            onClick={() => desktop.setMini(false)}
          >
            <Expand size={13} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            aria-label="隐藏到托盘"
            title="隐藏到托盘"
            onClick={desktop.closeToTray}
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <div className="mini-audio">
        <button
          type="button"
          className={`mini-transport${playing ? ' is-playing' : ''}`}
          onClick={onPlay}
          aria-label={playing ? '暂停播放' : '开始播放'}
        >
          {playing ? (
            <Pause size={13} fill="currentColor" strokeWidth={1.5} />
          ) : (
            <Play size={13} fill="currentColor" strokeWidth={1.5} style={{ marginLeft: '1.5px' }} />
          )}
        </button>

        <button
          type="button"
          className={`mini-mute-btn${muted ? ' is-muted' : ''}`}
          onClick={onMute}
          aria-label={muted ? '取消静音' : '静音'}
        >
          {muted || !volume ? (
            <VolumeX size={14} strokeWidth={1.5} />
          ) : (
            <Volume2 size={14} strokeWidth={1.5} />
          )}
        </button>

        <input
          type="range"
          min={0}
          max={100}
          value={effectiveVolume}
          aria-label="主音量"
          onChange={(e) => onVolume(Number(e.target.value))}
          className={`h-slider${effectiveVolume === 0 ? ' is-inactive' : ''}`}
          style={{ '--slider-pct': effectiveVolume + '%' } as CSSProperties}
        />
        <span className="mini-vol-val tabular-nums">{effectiveVolume}</span>
      </div>

      <button
        type="button"
        className={`mini-timer${timer.isRunning ? ' is-running' : ''}`}
        onClick={onTimer}
        title={timer.isRunning ? '暂停计时' : '开始计时'}
      >
        <span className="mini-timer-dot" aria-hidden="true" />
        <Timer size={12.5} strokeWidth={1.5} />
        <span className="mini-timer-task">
          {phase}
          {phase === '专注' && task.trim() ? ' · ' + task : ''}
        </span>
        <b className="tabular-nums">{formatTimerClock(timer.remainingSeconds)}</b>
        {timer.isRunning ? (
          <Pause size={11} strokeWidth={1.6} />
        ) : (
          <Play size={11} strokeWidth={1.6} />
        )}
      </button>

      <div className="mini-progress-track" aria-hidden="true">
        <div className="mini-progress" style={{ width: progress * 100 + '%' }} />
      </div>
    </main>
  );
}
