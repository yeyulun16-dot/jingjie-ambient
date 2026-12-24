import { useEffect, useLayoutEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, ChevronsDown, ChevronsUp, Pause, Play } from 'lucide-react';

declare global {
  interface Window {
    JingjieHost?: {
      update(playing: boolean, title: string): void;
      sheetFeedback?(): void;
      saveJson(filename: string, data: string): void;
    };
    jingjieBack?: () => boolean;
  }
}

export const androidLayout = document.documentElement.hasAttribute('data-android');

export function useAndroidPlayback(playing: boolean, title: string, toggle: () => void, back: () => boolean) {
  const latest = useRef({ playing, toggle, back });
  latest.current = { playing, toggle, back };
  useEffect(() => {
    if (!androidLayout) return;
    const handle = (event: Event) => {
      const desired = (event as CustomEvent<boolean>).detail;
      if (latest.current.playing !== desired) latest.current.toggle();
    };
    window.addEventListener('jingjie-play', handle);
    window.jingjieBack = () => {
      if (document.querySelector('.shortcuts-popover, .settings-popover')) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return true;
      }
      return latest.current.back();
    };
    return () => {
      delete window.jingjieBack;
      window.removeEventListener('jingjie-play', handle);
    };
  }, []);
  useEffect(() => {
    if (androidLayout) window.JingjieHost?.update(playing, title);
  }, [playing, title]);
}

type SheetStep = 0 | 1 | 2;
const portrait = '(max-width: 899px) and (orientation: portrait)';

export function MixerHandle({ collapsed, setCollapsed, full, setFull, playing, togglePlay, title }: {
  collapsed: boolean; setCollapsed: (collapsed: boolean) => void;
  full: boolean; setFull: (full: boolean) => void;
  playing: boolean; togglePlay: () => void; title: string;
}) {
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number; y: number; height: number; initial: SheetStep; moved: boolean;
  } | null>(null);
  const skipClick = useRef(false);
  const step: SheetStep = collapsed ? 0 : full ? 2 : 1;

  useEffect(() => {
    const media = window.matchMedia(portrait);
    const onResize = () => { if (!media.matches) setFull(false); };
    media.addEventListener('change', onResize);
    return () => media.removeEventListener('change', onResize);
  }, [setFull]);

  // The old handle position can land on a volume slider while the sheet opens.
  useLayoutEffect(() => {
    const sheet = handle.current?.parentElement;
    if (!sheet || !step || !window.matchMedia(portrait).matches) return;
    sheet.dataset.settling = 'true';
    const timer = window.setTimeout(() => delete sheet.dataset.settling, 350);
    return () => {
      window.clearTimeout(timer);
      delete sheet.dataset.settling;
    };
  }, [step]);

  function snap(next: SheetStep, previous = step) {
    setCollapsed(next === 0);
    setFull(next === 2);
    if (previous !== next) window.JingjieHost?.sheetFeedback?.();
  }

  function finish(e: React.PointerEvent<HTMLButtonElement>, cancel = false) {
    const start = drag.current;
    if (!start || e.pointerId !== start.id) return;
    drag.current = null;
    const sheet = handle.current?.parentElement;
    if (sheet) {
      delete sheet.dataset.dragging;
      sheet.style.removeProperty('--drag-height');
    }
    skipClick.current = start.moved || cancel;
    if (!start.moved) return;
    const distance = start.y - e.clientY;
    const limit = window.matchMedia(portrait).matches ? 2 : 1;
    const delta = cancel || Math.abs(distance) < 28 ? 0 : Math.sign(distance);
    const next = Math.min(limit, Math.max(0, start.initial + delta)) as SheetStep;
    snap(next, start.initial);
  }

  const Chevron = collapsed ? ChevronUp : ChevronDown;
  const ResizeIcon = full ? ChevronsDown : ChevronsUp;
  return <div className="mixer-handle" ref={handle}>
    <button className="handle-play" type="button" onClick={togglePlay} aria-label={playing ? '暂停' : '播放'}>
      {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
    </button>
    <button type="button" className="handle-drag" aria-expanded={!collapsed}
      onPointerDown={e => {
        const sheet = handle.current?.parentElement;
        if (!sheet || !e.isPrimary || e.button !== 0) return;
        drag.current = { id: e.pointerId, y: e.clientY, height: sheet.offsetHeight, initial: step, moved: false };
        skipClick.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const start = drag.current;
        const sheet = handle.current?.parentElement;
        if (!start || !sheet || e.pointerId !== start.id) return;
        const distance = start.y - e.clientY;
        if (!start.moved && Math.abs(distance) < 7) return;
        start.moved = true;
        if (!window.matchMedia(portrait).matches) return;
        if (start.initial === 0 && distance > 7 && collapsed) setCollapsed(false);
        sheet.dataset.dragging = 'true';
        sheet.style.setProperty('--drag-height', (start.height + distance) + 'px');
      }}
      onPointerCancel={e => finish(e, true)}
      onPointerUp={e => finish(e)}
      onClick={e => {
        if (!skipClick.current || !e.detail) snap(collapsed ? 1 : 0);
        skipClick.current = false;
      }}>
      <strong>{title}</strong>
      <span>{collapsed ? '调音台' : '收起'}</span><Chevron size={17} />
    </button>
    {!collapsed && <button type="button" className="handle-resize" aria-label={full ? '恢复半屏' : '展开至全屏'}
      onClick={() => snap(full ? 1 : 2)}><ResizeIcon size={19} /></button>}
  </div>;
}
