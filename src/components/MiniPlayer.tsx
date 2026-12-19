import type { CSSProperties } from 'react';
import { Expand, GripVertical, Pause, Pin, Play, Timer, Volume2, VolumeX, X } from 'lucide-react';
import type { DesktopBridgeApi } from '../hooks/useDesktopBridge';
import type { TimerState } from '../types/mixer';
import { formatTimerClock } from './TimerPanel';

interface Props {
  desktop: DesktopBridgeApi;
  scene: string;
  playing: boolean;
  muted: boolean;
  volume: number;
  timer: TimerState;
  task: string;
  onPlay: () => void;
  onMute: () => void;
  onVolume: (value: number) => void;
  onTimer: () => void;
}

export function MiniPlayer({ desktop, scene, playing, muted, volume, timer, task, onPlay, onMute, onVolume, onTimer }: Props) {
  const phase = timer.mode === 'sleep' ? '助眠' : timer.pomodoroPhase === 'focus' ? '专注' : '休息';
  const progress = 1 - timer.remainingSeconds / timer.totalSeconds;
  return (
    <main className="mini-player">
      <div className="mini-head">
        <div className="mini-grip" onMouseDown={e => { if (e.button === 0) desktop.startDrag(); }}
          title="拖动悬浮窗">
          <GripVertical size={15} />
          <strong>{scene}</strong>
        </div>
        <button aria-label="窗口置顶" aria-pressed={desktop.pinned} title={desktop.pinned ? '取消置顶' : '窗口置顶'}
          onClick={() => desktop.setPinned(!desktop.pinned)}><Pin size={14} /></button>
        <button aria-label="还原主窗口" title="还原主窗口 (Esc)" onClick={() => desktop.setMini(false)}><Expand size={15} /></button>
        <button aria-label="隐藏到托盘" title="隐藏到托盘" onClick={desktop.closeToTray}><X size={16} /></button>
      </div>
      <div className="mini-audio">
        <button className="mini-transport" onClick={onPlay} aria-label={playing ? '暂停播放' : '开始播放'}>
          {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
        </button>
        <button onClick={onMute} aria-label={muted ? '取消静音' : '静音'}>
          {muted || !volume ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <input type="range" min={0} max={100} value={muted ? 0 : volume} aria-label="主音量"
          onChange={e => onVolume(Number(e.target.value))} className="h-slider"
          style={{ '--slider-pct': (muted ? 0 : volume) + '%' } as CSSProperties}/>
        <span>{muted ? 0 : volume}</span>
      </div>
      <button className="mini-timer" onClick={onTimer} title={timer.isRunning ? '暂停计时' : '开始计时'}>
        <Timer size={14} />
        <span>{phase}{phase === '专注' && task.trim() ? ' · ' + task : ''}</span>
        <b>{formatTimerClock(timer.remainingSeconds)}</b>
        {timer.isRunning ? <Pause size={12} /> : <Play size={12} />}
      </button>
      <div className="mini-progress" style={{ width: progress * 100 + '%' }}/>
    </main>
  );
}
