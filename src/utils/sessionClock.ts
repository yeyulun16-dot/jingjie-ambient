// The desktop sends a single combined lock/suspend state, timestamped before WebView delivery.
export class SessionClock {
  deadline: number;
  cursor: number;
  away = false;

  constructor(start: number, duration: number) {
    this.cursor = start;
    this.deadline = start + duration;
  }

  advance(now: number) {
    if (this.away) return;
    const end = Math.max(this.cursor, Math.min(this.deadline, now));
    const start = this.cursor;
    this.cursor = end;
    if (end > start) return { start, end, complete: end === this.deadline };
  }

  setAway(away: boolean, time: number) {
    if (this.away === away) return;
    if (away) {
      const slice = this.advance(time);
      this.away = true;
      return slice;
    }
    const resume = Math.max(this.cursor, time);
    this.deadline += resume - this.cursor;
    this.cursor = resume;
    this.away = false;
  }
}
