import React, { useEffect, useState } from 'react';
import {
  Bell,
  ChartNoAxesCombined,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import type { TimerMode, TimerState } from '../types/mixer';

interface TimerPanelProps {
  plans: React.ReactNode;
  desktop: boolean;
  smartPause: boolean;
  onToggleSmartPause: () => void;
  isOpen: boolean;
  timer: TimerState;
  task: string;
  onTask: (task: string) => void;
  onStats: () => void;
  onClose: () => void;
  onSetMode: (mode: TimerMode) => void;
  onSetSleepMinutes: (minutes: number) => void;
  onSetPomodoroDurations: (focusMinutes: number, breakMinutes: number) => void;
  onToggleChime: () => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onSkipPhase: () => void;
}

const SLEEP_PRESETS = [15, 30, 45, 60, 90];
const POMODORO_PRESETS = [
  { label: '25 / 5 经典', focus: 25, brk: 5 },
  { label: '50 / 10 深度', focus: 50, brk: 10 },
  { label: '45 / 15 舒缓', focus: 45, brk: 15 },
];

// Precomputed 60-tick Swiss chronograph watch bezel geometry (196x196 viewBox, center 98,98)
const BEZEL_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const angleRad = ((idx * 6 - 90) * Math.PI) / 180;
  const isCardinal = idx % 15 === 0;
  const isMajor = idx % 5 === 0;
  const outerR = 94;
  const innerR = isCardinal ? 85 : isMajor ? 88 : 90.5;
  return {
    idx,
    x1: 98 + Math.cos(angleRad) * innerR,
    y1: 98 + Math.sin(angleRad) * innerR,
    x2: 98 + Math.cos(angleRad) * outerR,
    y2: 98 + Math.sin(angleRad) * outerR,
    opacity: isCardinal ? 0.42 : isMajor ? 0.22 : 0.1,
    strokeWidth: isCardinal ? 1.2 : 0.9,
  };
});

export function formatTimerClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const TimerPanel: React.FC<TimerPanelProps> = ({
  plans, desktop, smartPause, onToggleSmartPause,
  isOpen,
  timer,
  task,
  onTask,
  onStats,
  onClose,
  onSetMode,
  onSetSleepMinutes,
  onSetPomodoroDurations,
  onToggleChime,
  onStart,
  onPause,
  onReset,
  onSkipPhase,
}) => {
  const [showPlans, setShowPlans] = useState(false);
  useEffect(() => { if (!isOpen) setShowPlans(false); }, [isOpen]);
  const [customSleepInput, setCustomSleepInput] = useState(String(timer.sleepPresetMinutes));
  const [focusInput, setFocusInput] = useState(String(timer.focusMinutes));
  const [breakInput, setBreakInput] = useState(String(timer.breakMinutes));

  useEffect(() => {
    setCustomSleepInput(String(timer.sleepPresetMinutes));
  }, [timer.sleepPresetMinutes]);

  useEffect(() => {
    setFocusInput(String(timer.focusMinutes));
    setBreakInput(String(timer.breakMinutes));
  }, [timer.focusMinutes, timer.breakMinutes]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const progress =
    timer.totalSeconds > 0
      ? Math.max(0, Math.min(1, timer.remainingSeconds / timer.totalSeconds))
      : 0;
  const radius = 78;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  // Lead dot at exact arc tip (starting at 12 o'clock, progressing clockwise by progress * 360°)
  const tipAngle = (progress * 360 - 90) * (Math.PI / 180);
  const tipX = 98 + Math.cos(tipAngle) * radius;
  const tipY = 98 + Math.sin(tipAngle) * radius;

  const phaseText =
    timer.mode === 'sleep'
      ? timer.isFadingOut
        ? '渐弱淡出中'
        : timer.isRunning
          ? '助眠计时中'
          : '助眠就绪'
      : timer.pomodoroPhase === 'focus'
        ? timer.isRunning
          ? '深度专注中'
          : '专注就绪'
        : timer.isRunning
          ? '小憩休息中'
          : '休息就绪';

  const applyCustomSleep = () => {
    const val = Math.max(1, Math.min(240, Math.round(Number(customSleepInput) || 30)));
    setCustomSleepInput(String(val));
    onSetSleepMinutes(val);
  };

  const applyCustomPomodoro = (nextFocusStr: string, nextBreakStr: string) => {
    const f = Math.max(1, Math.min(120, Math.round(Number(nextFocusStr) || 25)));
    const b = Math.max(1, Math.min(60, Math.round(Number(nextBreakStr) || 5)));
    setFocusInput(String(f));
    setBreakInput(String(b));
    onSetPomodoroDurations(f, b);
  };

  return (
    <div
      className="overlay-backdrop drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="timer-drawer" role="dialog" aria-modal="true" aria-label="助眠定时与专注番茄钟">
        <div className="panel-header">
          <h2 className="panel-title">定时与节奏</h2>
          <button type="button" className="focus-timer-link" onClick={onStats}><ChartNoAxesCombined size={14}/>专注统计</button>
          <button type="button" className="close-icon-btn" onClick={onClose} aria-label="关闭定时面板">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="panel-body">
          {/* Hairline Editorial Mode Tabs */}
          <div className="editorial-tabs workspace-tabs" role="tablist" aria-label="定时模式">
            <button
              type="button"
              role="tab"
              aria-selected={!showPlans && timer.mode === 'sleep'}
              className="editorial-tab-btn"
              onClick={() => { setShowPlans(false); onSetMode('sleep'); }}
            >
              <span>助眠定时</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!showPlans && timer.mode === 'pomodoro'}
              className="editorial-tab-btn"
              onClick={() => { setShowPlans(false); onSetMode('pomodoro'); }}
            >
              <span>专注番茄钟</span>
            </button>
            <button role="tab" aria-selected={showPlans} className="editorial-tab-btn"
              onClick={() => setShowPlans(true)}>一键方案</button>
          </div>

          {showPlans ? plans : <>
          {timer.mode === 'pomodoro' && (
            <input className="glass-input focus-task" aria-label="专注任务" value={task} maxLength={60}
              placeholder="本次专注任务（选填）" onChange={e => onTask(e.target.value)}
              readOnly={timer.isRunning && timer.pomodoroPhase === 'focus'} />
          )}

          {/* Swiss 60-Tick Chronograph Bezel & Progress Ring */}
          <div className="timer-ring-section">
            <div className="timer-ring-box">
              <svg className="timer-ring-svg" viewBox="0 0 196 196">
                {/* 60 radial minute ticks */}
                <g aria-hidden="true">
                  {BEZEL_TICKS.map((t) => (
                    <line
                      key={t.idx}
                      x1={t.x1}
                      y1={t.y1}
                      x2={t.x2}
                      y2={t.y2}
                      stroke="#F2EFE9"
                      strokeOpacity={t.opacity}
                      strokeWidth={t.strokeWidth}
                    />
                  ))}
                </g>

                {/* Base track */}
                <circle
                  cx="98"
                  cy="98"
                  r={radius}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.08)"
                  strokeWidth="1.4"
                />

                {/* Warm champagne progress arc */}
                <circle
                  cx="98"
                  cy="98"
                  r={radius}
                  fill="none"
                  stroke="#DFBE8F"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 98 98)"
                  style={{ transition: 'stroke-dashoffset 0.5s linear' }}
                />

                {/* Subtle luminous lead dot at arc tip */}
                {progress > 0 && (
                  <g>
                    <circle
                      cx={tipX}
                      cy={tipY}
                      r="5"
                      fill="#DFBE8F"
                      fillOpacity="0.22"
                    />
                    <circle
                      cx={tipX}
                      cy={tipY}
                      r="2.4"
                      fill="#F5DFB8"
                    />
                  </g>
                )}
              </svg>

              <div className="timer-ring-center">
                <span className="timer-readout tabular-nums">
                  {formatTimerClock(timer.remainingSeconds)}
                </span>
                <span className={`timer-phase-label${timer.isFadingOut ? ' is-fading' : ''}`}>
                  {phaseText}
                </span>
              </div>
            </div>
          </div>

          {/* Primary Controls */}
          <div className="timer-controls-row">
            <button
              type="button"
              className="primary-btn"
              onClick={timer.isRunning ? onPause : onStart}
            >
              {timer.isRunning ? (
                <>
                  <Pause size={14} fill="currentColor" strokeWidth={1.6} />
                  <span>暂停计时</span>
                </>
              ) : (
                <>
                  <Play size={14} fill="currentColor" strokeWidth={1.6} />
                  <span>{timer.remainingSeconds > 0 && timer.remainingSeconds < timer.totalSeconds ? '继续计时' : timer.mode === 'sleep' ? '开始助眠定时' : timer.pomodoroPhase === 'focus' ? '开始专注计时' : '开始休息'}</span>
                </>
              )}
            </button>

            {timer.mode === 'pomodoro' && (
              <button
                type="button"
                className="secondary-btn"
                onClick={onSkipPhase}
                title="切换到下一阶段（专注 / 休息）"
                aria-label="跳过当前阶段"
              >
                <SkipForward size={14} strokeWidth={1.5} />
              </button>
            )}

            <button
              type="button"
              className="secondary-btn"
              onClick={onReset}
              title="重置计时器"
              aria-label="重置计时器"
            >
              <RotateCcw size={14} strokeWidth={1.5} />
            </button>
          </div>

          {/* Mode-Specific Options */}
          {timer.mode === 'sleep' ? (
            <>
              <div>
                <span className="field-label">快捷时长</span>
                <div className="preset-chip-grid">
                  {SLEEP_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      className={`chip-btn tabular-nums${timer.sleepPresetMinutes === mins ? ' is-active' : ''}`}
                      onClick={() => onSetSleepMinutes(mins)}
                    >
                      {mins} 分钟
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="custom-sleep-minutes" className="field-label">
                  自定义时长（1–240 分钟）
                </label>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    id="custom-sleep-minutes"
                    type="number"
                    min={1}
                    max={240}
                    className="glass-input tabular-nums"
                    style={{ flex: 1, minWidth: 0 }}
                    value={customSleepInput}
                    onChange={(e) => setCustomSleepInput(e.target.value)}
                    onBlur={applyCustomSleep}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyCustomSleep();
                    }}
                  />
                  <button type="button" className="secondary-btn" onClick={applyCustomSleep}>
                    应用
                  </button>
                </div>
              </div>

              <div className="info-banner">
                <span>
                  倒计时最后 {timer.fadeOutSeconds} 秒将自动柔和渐弱音量直至静默，避免声音骤停打断入眠。
                </span>
              </div>
            </>
          ) : (
            <>
              <div>
                <span className="field-label">专注节奏方案</span>
                <div className="preset-chip-grid">
                  {POMODORO_PRESETS.map((p) => {
                    const active = timer.focusMinutes === p.focus && timer.breakMinutes === p.brk;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        className={`chip-btn${active ? ' is-active' : ''}`}
                        onClick={() => onSetPomodoroDurations(p.focus, p.brk)}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="duration-inputs-grid">
                <div>
                  <label htmlFor="pomo-focus-min" className="field-label">
                    专注时长（分钟）
                  </label>
                  <input
                    id="pomo-focus-min"
                    type="number"
                    min={1}
                    max={120}
                    className="glass-input tabular-nums"
                    value={focusInput}
                    onChange={(e) => setFocusInput(e.target.value)}
                    onBlur={() => applyCustomPomodoro(focusInput, breakInput)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyCustomPomodoro(focusInput, breakInput);
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="pomo-break-min" className="field-label">
                    休息时长（分钟）
                  </label>
                  <input
                    id="pomo-break-min"
                    type="number"
                    min={1}
                    max={60}
                    className="glass-input tabular-nums"
                    value={breakInput}
                    onChange={(e) => setBreakInput(e.target.value)}
                    onBlur={() => applyCustomPomodoro(focusInput, breakInput)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyCustomPomodoro(focusInput, breakInput);
                    }}
                  />
                </div>
              </div>

              <div className="setting-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                  <Bell size={13} strokeWidth={1.5} style={{ color: 'var(--brass)' }} />
                  <span>阶段切换颂钵提示音</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={timer.chimeEnabled}
                  className={`arch-toggle-btn${timer.chimeEnabled ? ' is-on' : ''}`}
                  onClick={onToggleChime}
                  aria-label="切换颂钵提示音"
                >
                  <span className="arch-check-dot" aria-hidden="true" />
                  <span>{timer.chimeEnabled ? '已开启' : '已静音'}</span>
                </button>
              </div>

              {desktop && <div className="setting-row">
                <div className="settings-row-text">
                  <span className="settings-label">智能暂停</span>
                  <span className="settings-sub">{timer.isRunning ? '暂停计时后可更改' : '锁屏或休眠时暂停番茄钟，返回后继续'}</span>
                </div>
                <button type="button" aria-label="智能暂停" role="switch" disabled={timer.isRunning}
                  aria-checked={smartPause} className={'arch-toggle-btn' + (smartPause ? ' is-on' : '')}
                  onClick={onToggleSmartPause}><span className="arch-check-dot" />{smartPause ? '已开启' : '已关闭'}</button>
              </div>}
              <div className="setting-row">
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  本次已完成专注
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {timer.completedSessions > 0 && (
                    <span className="session-dots" aria-hidden="true">
                      {Array.from({ length: Math.min(timer.completedSessions, 6) }).map((_, i) => (
                        <span key={i} className="session-dot" />
                      ))}
                    </span>
                  )}
                  <span className="tabular-nums" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>
                    {timer.completedSessions} 次
                  </span>
                </div>
              </div>
            </>
          )}
          </>}
        </div>
      </aside>
    </div>
  );
};
