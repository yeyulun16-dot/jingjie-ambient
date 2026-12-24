import { useEffect, useRef, useState } from 'react';
import { ChartNoAxesCombined, Timer, X } from 'lucide-react';
import { dayKey, duration, shiftDay, summarizeFocus, type FocusDays } from '../utils/focusLog';

interface Props {
  days: FocusDays;
  saved: boolean;
  running: boolean;
  onClose: () => void;
  onTimer: () => void;
}

function level(ms: number) {
  return ms >= 7200000 ? 4 : ms >= 3600000 ? 3 : ms >= 1500000 ? 2 : ms ? 1 : 0;
}

export function FocusCenter({ days, saved, running, onClose, onTimer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heat = useRef<HTMLDivElement>(null);
  const [period, setPeriod] = useState(7);
  const [selected, setSelected] = useState<string>();
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    if (heat.current) heat.current.scrollLeft = heat.current.scrollWidth;
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => {
      el.close();
      window.clearInterval(timer);
    };
  }, []);

  const today = dayKey(now);
  const picked = selected ?? today;
  const rows = days[picked] ?? [];
  const { totals, week, total, rounds, streak } = summarizeFocus(days, now);
  const trend = Array.from({ length: period }, (_, i) => dayKey(shiftDay(now, i + 1 - period)));
  const max = Math.max(60000, ...trend.map((d) => totals[d] ?? 0));
  const pickedDayTotal = Math.max(1, totals[picked] ?? 0);
  const first = shiftDay(now, -364);
  const leading = (first.getDay() + 6) % 7;
  const calendar = Array.from({ length: 365 }, (_, i) => dayKey(shiftDay(first, i)));
  const columns = Math.ceil((leading + calendar.length) / 7);

  const select = (key: string) => setSelected(key === today ? undefined : key);
  const title = (key: string) => key + ' · ' + duration(totals[key] ?? 0);

  return (
    <dialog
      className="focus-center"
      ref={dialog}
      aria-labelledby="focus-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="focus-content">
        <header className="focus-head">
          <div className="focus-title-group">
            <span className="focus-archive-code">ARCHIVE · FOCUS LOG</span>
            <div className="focus-title-row">
              <ChartNoAxesCombined size={18} strokeWidth={1.5} />
              <h2 className="panel-title" id="focus-title">
                专注数据中心
              </h2>
            </div>
          </div>

          <button type="button" className="focus-timer-link" onClick={onTimer}>
            <Timer size={13} strokeWidth={1.5} />
            <span>{running ? '专注进行中' : '打开番茄钟'}</span>
          </button>

          <button
            type="button"
            className="close-icon-btn"
            onClick={onClose}
            aria-label="关闭专注数据中心"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </header>

        {!saved && <p role="alert">无法写入本地存储，本次记录仅在窗口内保留。</p>}

        <div className="focus-metrics">
          {[
            ['今日专注', duration(totals[today] ?? 0)],
            ['本周专注', duration(week)],
            ['连续专注', streak + ' 天'],
            ['累计专注', duration(total)],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong className="tabular-nums">{value}</strong>
            </div>
          ))}
        </div>

        <section>
          <div className="focus-heading">
            <h3>每日趋势</h3>
            <span className="tabular-nums">累计完成 {rounds} 轮</span>
            {hoveredKey && (
              <span className="focus-hover-readout tabular-nums">
                {hoveredKey === today ? '今天' : hoveredKey.slice(5)} · {duration(totals[hoveredKey] ?? 0)}
              </span>
            )}
            <div className="focus-period">
              {[7, 30].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={period === n}
                  onClick={() => setPeriod(n)}
                >
                  近 {n} 天
                </button>
              ))}
            </div>
          </div>

          <div className={`focus-chart${period === 30 ? ' is-30d' : ''}`}>
            <div className="focus-chart-guides" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            {trend.map((key, i) => {
              const val = totals[key] ?? 0;
              const isSelectedBar = picked === key;
              const isHovered = hoveredKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  title={title(key)}
                  aria-label={title(key)}
                  aria-pressed={isSelectedBar}
                  onClick={() => select(key)}
                  onMouseEnter={() => setHoveredKey(key)}
                  onMouseLeave={() => setHoveredKey(null)}
                >
                  <span
                    className={`focus-bar${val === 0 ? ' is-zero' : ''}`}
                    style={{ height: Math.max(2, (val / max) * 82) + '%' }}
                  >
                    {val > 0 && (period === 7 || isHovered || isSelectedBar) && (
                      <span className="focus-bar-val tabular-nums">{duration(val)}</span>
                    )}
                  </span>
                  <small>
                    {key === today
                      ? '今天'
                      : period === 7 || (i % 7 === 0 && i < 27)
                        ? key.slice(5).replace('-', '/')
                        : ''}
                  </small>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <div className="focus-heading">
            <h3>年度热力图</h3>
            <span>近 365 天</span>
            <div className="focus-scale">
              少{[0, 1, 2, 3, 4].map((n) => <i key={n} data-level={n} />)}多
            </div>
          </div>
          <div className="heat-scroll" ref={heat}>
            <div
              className="heat-months"
              aria-hidden="true"
              style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
            >
              {calendar.map((key, index) => {
                const column = Math.floor((leading + index) / 7) + 1;
                if (!key.endsWith('-01') || column >= columns - 1) return null;
                return (
                  <small key={key} style={{ gridColumn: column }}>
                    {Number(key.slice(5, 7))}月
                  </small>
                );
              })}
            </div>
            <div className="heat-grid" role="group" aria-label="按日期查看任务">
              {Array.from({ length: leading }, (_, i) => (
                <i key={i} />
              ))}
              {calendar.map((key) => (
                <button
                  key={key}
                  type="button"
                  title={title(key)}
                  aria-label={title(key)}
                  data-level={level(totals[key])}
                  aria-pressed={picked === key}
                  tabIndex={picked === key || totals[key] ? 0 : -1}
                  onClick={() => select(key)}
                />
              ))}
            </div>
          </div>
        </section>

        <section>
          <div className="focus-heading">
            <h3>{picked === today ? '今天' : picked} · 任务记录</h3>
            <span className="tabular-nums">{duration(totals[picked] ?? 0)}</span>
            {picked !== today && (
              <button
                type="button"
                className="focus-timer-link"
                onClick={() => select(today)}
              >
                回到今天
              </button>
            )}
          </div>
          {!rows.length ? (
            <p>
              {picked === today
                ? '开始一次番茄钟专注，这里会自动记录任务和时长。'
                : '当天没有专注记录。'}
            </p>
          ) : (
            <div className="focus-records-list">
              {rows.map((row) => {
                const pct = Math.max(4, Math.min(100, (row.ms / pickedDayTotal) * 100));
                return (
                  <div className="focus-record" key={row.task}>
                    <div className="focus-record-main">
                      <strong>{row.task || '未命名专注'}</strong>
                      <span className="tabular-nums">完成 {row.rounds} 轮</span>
                      <b className="tabular-nums">{duration(row.ms)}</b>
                    </div>
                    <div className="focus-record-bar-track" aria-hidden="true">
                      <div className="focus-record-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <footer>只统计番茄钟的专注时间，暂停和休息不计入。本周从周一开始，记录保存在本机。</footer>
      </div>
    </dialog>
  );
}
