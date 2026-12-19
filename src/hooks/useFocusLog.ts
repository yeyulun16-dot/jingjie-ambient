import { useCallback, useEffect, useRef, useState } from 'react';
import { addFocus, readFocusDays, type FocusDays } from '../utils/focusLog';

import { FOCUS_KEY as KEY } from '../utils/workspace';

function initialLog() {
  try {
    return { days: readFocusDays(localStorage.getItem(KEY)), writable: true };
  } catch {
    return { days: {} as FocusDays, writable: false };
  }
}

export function useFocusLog() {
  const [initial] = useState(initialLog);
  const [days, setDays] = useState(initial.days);
  const [task, setTask] = useState('');
  const [saved, setSaved] = useState(initial.writable);
  const pending = useRef<FocusDays | null>(null);
  const latest = useRef(days);

  const flush = useCallback(() => {
    if (!pending.current || !initial.writable) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(pending.current));
      pending.current = null;
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [initial]);

  const record = useCallback((start: number, end: number, complete: boolean, final: boolean) => {
    if (end > start) {
      latest.current = addFocus(latest.current, start, end, task, complete);
      pending.current = latest.current;
      setDays(latest.current);
    }
    if (final || Math.floor(end / 5000) !== Math.floor(start / 5000)) flush();
  }, [task, flush]);

  useEffect(() => {
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      flush();
    };
  }, [flush]);

  return { days, task, setTask, saved, record, flush, discardPending: () => { pending.current = null; } };
}
