export interface FocusRecord {
  task: string;
  ms: number;
  rounds: number;
}
export type FocusDays = Record<string, FocusRecord[]>;

export function dayKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-');
}

export function shiftDay(date: Date, offset: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

export function readFocusDays(raw: string | null): FocusDays {
  const result: FocusDays = {};
  if (!raw) return result;
  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid focus log');
  for (const [key, rows] of Object.entries(data)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(key) || !Array.isArray(rows)) continue;
    result[key] = rows.filter(row => row && typeof row.task === 'string' &&
      Number.isSafeInteger(row.ms) && row.ms >= 0 &&
      Number.isSafeInteger(row.rounds) && row.rounds >= 0);
  }
  return result;
}

// Use local calendar boundaries, even across daylight saving changes.
export function addFocus(days: FocusDays, start: number, end: number, task: string, complete: boolean) {
  const next = { ...days };
  const name = task.trim().slice(0, 60);
  while (start < end) {
    const date = new Date(start);
    const key = dayKey(date);
    const until = Math.min(end, shiftDay(date, 1).getTime());
    const rows = next[key] ?? [];
    const prev = rows.find(row => row.task === name);
    const ms = (prev?.ms ?? 0) + until - start;
    const rounds = (prev?.rounds ?? 0) + Number(complete && until === end);
    next[key] = [{ task: name, ms, rounds }, ...rows.filter(row => row !== prev)];
    start = until;
  }
  return next;
}

export function summarizeFocus(days: FocusDays, now: Date) {
  const totals: Record<string, number> = {};
  let total = 0;
  let rounds = 0;
  for (const [key, rows] of Object.entries(days)) {
    totals[key] = rows.reduce((sum, r) => sum + r.ms, 0);
    total += totals[key];
    rounds += rows.reduce((sum, r) => sum + r.rounds, 0);
  }
  const today = totals[dayKey(now)] ?? 0;
  let streak = 0;
  const offset = today ? 0 : -1;
  while (totals[dayKey(shiftDay(now, offset - streak))]) streak++;
  let week = 0;
  for (let i = 0; i <= (now.getDay() + 6) % 7; i++) {
    week += totals[dayKey(shiftDay(now, -i))] ?? 0;
  }
  return { totals, today, week, total, rounds, streak };
}

export function duration(ms: number) {
  if (ms > 0 && ms < 1000) return '<1秒';
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return seconds + '秒';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + '分' + (seconds % 60 ? seconds % 60 + '秒' : '');
  return Math.floor(minutes / 60) + '时' + (minutes % 60 ? minutes % 60 + '分' : '');
}
