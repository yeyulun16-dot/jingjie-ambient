import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio';
import { isDesktopHost, subscribeDesktopMessages } from '../utils/desktopBridge';
import { SessionClock } from '../utils/sessionClock';
import { defaultTimer, loadValue, preferencesOf, TIMER_KEY, validTimer, type TimerPreferences } from '../utils/workspace';
import type { PomodoroPhase, TimerMode, TimerState } from '../types/mixer';

export interface UseTimerOptions {
  onFocusProgress?: (start: number, end: number, complete: boolean, final: boolean) => void;
  onSleepFade?: (multiplier: number) => void;
  onSleepComplete?: () => void;
  onPomodoroPhaseComplete?: (completedPhase: PomodoroPhase) => void;
}

export interface UseTimerReturn {
  smartPause: boolean;
  toggleSmartPause: () => void;
  launchTimer: (prefs: TimerPreferences) => void;
  timer: TimerState;
  setMode: (mode: TimerMode) => void;
  setSleepMinutes: (minutes: number) => void;
  setPomodoroDurations: (focusMinutes: number, breakMinutes: number) => void;
  toggleChime: () => void;
  startTimer: () => void;
  pauseTimer: () => void;
  resetTimer: () => void;
  skipPomodoroPhase: () => void;
}

const DEFAULT_FADE_OUT_SECONDS = 30;
const DEFAULT_FOCUS_MINUTES = 25;
const DEFAULT_BREAK_MINUTES = 5;
const TICK_INTERVAL_MS = 250;
const FADE_RESTORE_DELAY_MS = 480;

function computeFadeOutSeconds(totalSeconds: number): number {
  if (totalSeconds >= DEFAULT_FADE_OUT_SECONDS) {
    return DEFAULT_FADE_OUT_SECONDS;
  }
  return Math.max(1, Math.round(totalSeconds * 0.5));
}

function createInitialTimerState(prefs: TimerPreferences): TimerState {
  const totalSeconds = (prefs.mode === 'sleep' ? prefs.sleepPresetMinutes : prefs.focusMinutes) * 60;
  return {
    mode: prefs.mode,
    isRunning: false,
    remainingSeconds: totalSeconds,
    totalSeconds,
    sleepPresetMinutes: prefs.sleepPresetMinutes,
    fadeOutSeconds: computeFadeOutSeconds(totalSeconds),
    isFadingOut: false,
    pomodoroPhase: 'focus',
    focusMinutes: prefs.focusMinutes,
    breakMinutes: prefs.breakMinutes,
    completedSessions: 0,
    chimeEnabled: prefs.chimeEnabled,
  };
}

export function useTimer(options: UseTimerOptions = {}): UseTimerReturn {
  const [initial] = useState(() => loadValue(TIMER_KEY, validTimer, defaultTimer));
  const [timer, setTimer] = useState(() => createInitialTimerState(initial));
  const [smartPause, setSmartPause] = useState(initial.smartPause);
  const [session, setSession] = useState(0);
  const away = useRef(false);
  const onPresence = useRef<((absent: boolean, at: number) => void) | null>(null);
  useEffect(() => subscribeDesktopMessages(message => {
    if (message.type !== 'host:presence') return;
    away.current = message.away;
    onPresence.current?.(message.away, message.at);
  }), []);
  const preferences = JSON.stringify(preferencesOf(timer, smartPause));
  useEffect(() => {
    try { localStorage.setItem(TIMER_KEY, preferences); } catch { /* Keep in memory. */ }
  }, [preferences]);

  const timerRef = useRef<TimerState>(timer);
  timerRef.current = timer;

  const pausedMs = useRef<number | null>(null);
  const deadline = useRef(0);
  const onFocusProgress = useRef(options.onFocusProgress);
  onFocusProgress.current = options.onFocusProgress;
  const onSleepFadeRef = useRef(options.onSleepFade);
  const onSleepCompleteRef = useRef(options.onSleepComplete);
  const onPomodoroPhaseCompleteRef = useRef(options.onPomodoroPhaseComplete);

  onSleepFadeRef.current = options.onSleepFade;
  onSleepCompleteRef.current = options.onSleepComplete;
  onPomodoroPhaseCompleteRef.current = options.onPomodoroPhaseComplete;

  const restoreFadeTimeoutRef = useRef<number | null>(null);

  const cancelFadeRestore = useCallback(() => {
    if (restoreFadeTimeoutRef.current !== null) {
      window.clearTimeout(restoreFadeTimeoutRef.current);
      restoreFadeTimeoutRef.current = null;
    }
  }, []);

  const restoreFadeImmediately = useCallback(() => {
    cancelFadeRestore();
    onSleepFadeRef.current?.(1);
  }, [cancelFadeRestore]);

  // Clean up pending fade restore timer on unmount and leave fade gain neutral.
  useEffect(() => {
    return () => {
      cancelFadeRestore();
      onSleepFadeRef.current?.(1);
    };
  }, [cancelFadeRestore]);

  // Core drift-free countdown loop.
  useEffect(() => {
    if (!timer.isRunning) {
      return;
    }

    const startState = timerRef.current;
    const initialRemaining = startState.remainingSeconds > 0
      ? startState.remainingSeconds
      : startState.totalSeconds;
    const started = Date.now();
    const clock = new SessionClock(started, pausedMs.current ?? initialRemaining * 1000);
    pausedMs.current = null;
    deadline.current = clock.deadline;
    const automatic = startState.mode === 'pomodoro' && smartPause && isDesktopHost();
    const record = startState.mode === 'pomodoro' && startState.pomodoroPhase === 'focus'
      ? onFocusProgress.current : undefined;
    const checkpoint = (now: number, final: boolean) => {
      if (!record) return;
      if (final || now - clock.cursor >= 1000) {
        const slice = clock.advance(now);
        if (slice) record(slice.start, slice.end, slice.complete, final);
      }
    };
    const onLeave = () => checkpoint(Date.now(), true);
    if (record) window.addEventListener('pagehide', onLeave);

    let intervalId: number | null = null;
    let completed = false;

    let lastTick = started;
    let deferred = false;
    const tick = () => {
      if (completed || clock.away) return;

      const current = timerRef.current;
      const now = Date.now();
      const gap = now - lastTick;
      lastTick = now;
      // Let queued power messages arrive first when the renderer wakes from a long suspension.
      if (automatic && gap > 5000 && !deferred) {
        deferred = true;
        return;
      }
      deferred = false;
      const remainingMs = Math.max(0, clock.deadline - now);
      checkpoint(now, remainingMs === 0);
      if (remainingMs === 0) pausedMs.current = null;
      const remainingSecFloat = remainingMs / 1000;
      const displaySeconds = Math.min(current.totalSeconds, Math.ceil(remainingSecFloat));

      if (current.mode === 'sleep') {
        const fadeWindow = Math.min(current.fadeOutSeconds, current.totalSeconds);

        if (remainingMs <= 0) {
          completed = true;
          if (intervalId !== null) {
            window.clearInterval(intervalId);
            intervalId = null;
          }

          onSleepFadeRef.current?.(0);

          setTimer((prev) => ({
            ...prev,
            isRunning: false,
            isFadingOut: false,
            remainingSeconds: 0,
          }));

          onSleepCompleteRef.current?.();

          // Restore fade multiplier after master pause ramp finishes so next Play starts at full volume without a blip.
          cancelFadeRestore();
          restoreFadeTimeoutRef.current = window.setTimeout(() => {
            restoreFadeTimeoutRef.current = null;
            onSleepFadeRef.current?.(1);
          }, FADE_RESTORE_DELAY_MS);
          return;
        }

        const fading = fadeWindow > 0 && remainingSecFloat <= fadeWindow;
        if (fading) {
          const linear = Math.max(0, Math.min(1, remainingSecFloat / fadeWindow));
          const smoothMultiplier = Math.pow(linear, 1.4);
          onSleepFadeRef.current?.(smoothMultiplier);
        }

        if (displaySeconds !== current.remainingSeconds || fading !== current.isFadingOut) {
          setTimer((prev) => ({
            ...prev,
            remainingSeconds: displaySeconds,
            isFadingOut: fading,
          }));
        }
        return;
      }

      // Pomodoro mode
      if (remainingMs <= 0) {
        completed = true;
        if (intervalId !== null) {
          window.clearInterval(intervalId);
          intervalId = null;
        }

        const completedPhase: PomodoroPhase = current.pomodoroPhase;
        const nextPhase: PomodoroPhase = completedPhase === 'focus' ? 'break' : 'focus';
        const nextDurationSeconds =
          (nextPhase === 'focus' ? current.focusMinutes : current.breakMinutes) * 60;

        setTimer((prev) => ({
          ...prev,
          pomodoroPhase: nextPhase,
          totalSeconds: nextDurationSeconds,
          remainingSeconds: nextDurationSeconds,
          completedSessions:
            completedPhase === 'focus' ? prev.completedSessions + 1 : prev.completedSessions,
        }));

        if (current.chimeEnabled) {
          void audioEngine.playChime(completedPhase === 'focus' ? 'focusEnd' : 'breakEnd');
        }
        onPomodoroPhaseCompleteRef.current?.(completedPhase);
        return;
      }

      if (displaySeconds !== current.remainingSeconds) {
        setTimer((prev) => ({
          ...prev,
          remainingSeconds: displaySeconds,
        }));
      }
    };

    if (automatic) {
      onPresence.current = (absent, at) => {
        if (completed || absent === clock.away) return;
        const slice = clock.setAway(absent, Math.min(at, Date.now()));
        if (slice) record?.(slice.start, slice.end, slice.complete, true);
        deadline.current = clock.deadline;
        lastTick = Date.now();
        if (absent) {
          const remainingSeconds = Math.ceil((clock.deadline - clock.cursor) / 1000);
          setTimer(prev => ({ ...prev, remainingSeconds }));
        } else tick();
      };
      if (away.current) onPresence.current(true, started);
    }
    intervalId = window.setInterval(tick, TICK_INTERVAL_MS);
    tick();

    return () => {
      window.removeEventListener('pagehide', onLeave);
      onPresence.current = null;
      if (!completed) checkpoint(pausedMs.current === null ? Date.now() : clock.deadline - pausedMs.current, true);
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, [timer.isRunning, timer.mode, timer.pomodoroPhase, timer.totalSeconds, cancelFadeRestore, session, smartPause]);

  const launchTimer = (prefs: TimerPreferences) => {
    pausedMs.current = null;
    restoreFadeImmediately();
    setSession(n => n + 1);
    // A sleep plan shouldn't reset the user's usual work/break durations or chime.
    setTimer(prev => {
      const merged = preferencesOf(prev, smartPause);
      merged.mode = prefs.mode;
      if (prefs.mode === 'sleep') merged.sleepPresetMinutes = prefs.sleepPresetMinutes;
      else {
        merged.focusMinutes = prefs.focusMinutes;
        merged.breakMinutes = prefs.breakMinutes;
        merged.chimeEnabled = prefs.chimeEnabled;
      }
      return { ...createInitialTimerState(merged), isRunning: true };
    });
  };

  const setMode = useCallback(
    (mode: TimerMode) => {
      if (timerRef.current.mode === mode) return;
      pausedMs.current = null;
      restoreFadeImmediately();
      setTimer((prev) => {
        if (mode === 'sleep') {
          const totalSeconds = Math.max(5, Math.round(prev.sleepPresetMinutes * 60));
          return {
            ...prev,
            mode: 'sleep',
            isRunning: false,
            isFadingOut: false,
            totalSeconds,
            remainingSeconds: totalSeconds,
            fadeOutSeconds: computeFadeOutSeconds(totalSeconds),
          };
        }

        const totalSeconds = prev.focusMinutes * 60;
        return {
          ...prev,
          mode: 'pomodoro',
          isRunning: false,
          isFadingOut: false,
          pomodoroPhase: 'focus',
          totalSeconds,
          remainingSeconds: totalSeconds,
        };
      });
    },
    [restoreFadeImmediately],
  );

  const setSleepMinutes = useCallback(
    (minutes: number) => {
      if (!Number.isFinite(minutes)) return;
      const normalizedPreset = Math.round(Math.max(1, Math.min(240, minutes)));
      if (timerRef.current.sleepPresetMinutes === normalizedPreset) return;
      pausedMs.current = null;
      const totalSeconds = Math.max(5, Math.round(normalizedPreset * 60));
      const fadeOutSeconds = computeFadeOutSeconds(totalSeconds);

      restoreFadeImmediately();
      setTimer((prev) => {
        if (prev.mode !== 'sleep') {
          return {
            ...prev,
            sleepPresetMinutes: normalizedPreset,
            fadeOutSeconds,
          };
        }
        return {
          ...prev,
          isRunning: false,
          isFadingOut: false,
          sleepPresetMinutes: normalizedPreset,
          totalSeconds,
          remainingSeconds: totalSeconds,
          fadeOutSeconds,
        };
      });
    },
    [restoreFadeImmediately],
  );

  const setPomodoroDurations = useCallback((focusMinutes: number, breakMinutes: number) => {
    const safeFocus = Number.isFinite(focusMinutes)
      ? Math.max(1, Math.min(120, Math.round(focusMinutes)))
      : DEFAULT_FOCUS_MINUTES;
    const safeBreak = Number.isFinite(breakMinutes)
      ? Math.max(1, Math.min(60, Math.round(breakMinutes)))
      : DEFAULT_BREAK_MINUTES;

    if (timerRef.current.focusMinutes === safeFocus && timerRef.current.breakMinutes === safeBreak) return;
    pausedMs.current = null;
    setTimer((prev) => {
      if (prev.mode !== 'pomodoro') {
        return {
          ...prev,
          focusMinutes: safeFocus,
          breakMinutes: safeBreak,
        };
      }
      const nextDuration = (prev.pomodoroPhase === 'focus' ? safeFocus : safeBreak) * 60;
      return {
        ...prev,
        isRunning: false,
        focusMinutes: safeFocus,
        breakMinutes: safeBreak,
        totalSeconds: nextDuration,
        remainingSeconds: nextDuration,
      };
    });
  }, []);

  const toggleChime = useCallback(() => {
    setTimer((prev) => ({
      ...prev,
      chimeEnabled: !prev.chimeEnabled,
    }));
  }, []);

  const startTimer = useCallback(() => {
    cancelFadeRestore();
    const current = timerRef.current;
    const nextRemaining =
      current.remainingSeconds <= 0 ? current.totalSeconds : current.remainingSeconds;
    if (current.mode === 'sleep' && nextRemaining > current.fadeOutSeconds) {
      onSleepFadeRef.current?.(1);
    }
    setTimer((prev) => {
      const resolvedRemaining =
        prev.remainingSeconds <= 0 ? prev.totalSeconds : prev.remainingSeconds;
      return {
        ...prev,
        isRunning: true,
        isFadingOut: false,
        remainingSeconds: resolvedRemaining,
      };
    });
  }, [cancelFadeRestore]);

  const pauseTimer = useCallback(() => {
    if (!timerRef.current.isRunning) return;
    const remaining = Math.max(1, deadline.current - Date.now());
    pausedMs.current = remaining;
    restoreFadeImmediately();
    setTimer((prev) => ({
      ...prev,
      remainingSeconds: Math.ceil(remaining / 1000),
      isRunning: false,
      isFadingOut: false,
    }));
  }, [restoreFadeImmediately]);

  const resetTimer = useCallback(() => {
    pausedMs.current = null;
    restoreFadeImmediately();
    setTimer((prev) => {
      if (prev.mode === 'sleep') {
        const totalSeconds = Math.max(5, Math.round(prev.sleepPresetMinutes * 60));
        return {
          ...prev,
          isRunning: false,
          isFadingOut: false,
          totalSeconds,
          remainingSeconds: totalSeconds,
          fadeOutSeconds: computeFadeOutSeconds(totalSeconds),
        };
      }

      const phaseTotal = (prev.pomodoroPhase === 'focus' ? prev.focusMinutes : prev.breakMinutes) * 60;
      return {
        ...prev,
        isRunning: false,
        isFadingOut: false,
        totalSeconds: phaseTotal,
        remainingSeconds: phaseTotal,
      };
    });
  }, [restoreFadeImmediately]);

  const skipPomodoroPhase = useCallback(() => {
    pausedMs.current = null;
    setTimer((prev) => {
      const nextPhase: PomodoroPhase = prev.pomodoroPhase === 'focus' ? 'break' : 'focus';
      const nextDuration = (nextPhase === 'focus' ? prev.focusMinutes : prev.breakMinutes) * 60;
      return {
        ...prev,
        mode: 'pomodoro',
        pomodoroPhase: nextPhase,
        totalSeconds: nextDuration,
        remainingSeconds: nextDuration,
        isFadingOut: false,
      };
    });
  }, []);

  return {
    timer,
    launchTimer,
    smartPause,
    toggleSmartPause: () => { if (!timer.isRunning) setSmartPause(v => !v); },
    setMode,
    setSleepMinutes,
    setPomodoroDurations,
    toggleChime,
    startTimer,
    pauseTimer,
    resetTimer,
    skipPomodoroPhase,
  };
}
