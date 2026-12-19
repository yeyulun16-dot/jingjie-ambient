import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio';
import type { PomodoroPhase, TimerMode, TimerState } from '../types/mixer';

export interface UseTimerOptions {
  onSleepFade?: (multiplier: number) => void;
  onSleepComplete?: () => void;
  onPomodoroPhaseComplete?: (completedPhase: PomodoroPhase) => void;
}

export interface UseTimerReturn {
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

const DEFAULT_SLEEP_MINUTES = 30;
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

function createInitialTimerState(): TimerState {
  const totalSeconds = DEFAULT_SLEEP_MINUTES * 60;
  return {
    mode: 'sleep',
    isRunning: false,
    remainingSeconds: totalSeconds,
    totalSeconds,
    sleepPresetMinutes: DEFAULT_SLEEP_MINUTES,
    fadeOutSeconds: computeFadeOutSeconds(totalSeconds),
    isFadingOut: false,
    pomodoroPhase: 'focus',
    focusMinutes: DEFAULT_FOCUS_MINUTES,
    breakMinutes: DEFAULT_BREAK_MINUTES,
    completedSessions: 0,
    chimeEnabled: true,
  };
}

export function useTimer(options: UseTimerOptions = {}): UseTimerReturn {
  const [timer, setTimer] = useState<TimerState>(createInitialTimerState);

  const timerRef = useRef<TimerState>(timer);
  timerRef.current = timer;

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
    const targetEndMs = Date.now() + initialRemaining * 1000;

    let intervalId: number | null = null;
    let completed = false;

    const tick = () => {
      if (completed) return;

      const current = timerRef.current;
      const remainingMs = Math.max(0, targetEndMs - Date.now());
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

    tick();
    intervalId = window.setInterval(tick, TICK_INTERVAL_MS);

    return () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, [timer.isRunning, timer.mode, timer.pomodoroPhase, timer.totalSeconds, cancelFadeRestore]);

  const setMode = useCallback(
    (mode: TimerMode) => {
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
      const clampedMinutes = Math.max(0.1, Math.min(480, minutes));
      const normalizedPreset =
        clampedMinutes < 1 ? Math.round(clampedMinutes * 100) / 100 : Math.round(clampedMinutes);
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
      ? Math.max(1, Math.min(180, Math.round(focusMinutes)))
      : DEFAULT_FOCUS_MINUTES;
    const safeBreak = Number.isFinite(breakMinutes)
      ? Math.max(1, Math.min(60, Math.round(breakMinutes)))
      : DEFAULT_BREAK_MINUTES;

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
    restoreFadeImmediately();
    setTimer((prev) => ({
      ...prev,
      isRunning: false,
      isFadingOut: false,
    }));
  }, [restoreFadeImmediately]);

  const resetTimer = useCallback(() => {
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
