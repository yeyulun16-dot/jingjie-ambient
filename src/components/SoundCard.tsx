import React, { useCallback, useEffect, useRef } from 'react';
import type { SoundId, SoundMeta } from '../types/mixer';
import { SoundIcon } from './IconMap';
import { androidLayout } from './AndroidControls';

interface SoundCardProps {
  sound: SoundMeta;
  channelIndex: number;
  volume: number;
  isPlaying: boolean;
  isHighlighted?: boolean;
  onToggle: (id: SoundId) => void;
  onVolumeChange: (id: SoundId, volume: number, gesture?: symbol) => void;
  onHoverChannel?: (info: { sound: SoundMeta; channelIndex: number } | null) => void;
}

// 9 calibrated bilateral Swiss scale positions (100% down to 0%)
const SCALE_TICKS: { pct: number; major: boolean }[] = [
  { pct: 100, major: true },
  { pct: 87.5, major: false },
  { pct: 75, major: true },
  { pct: 62.5, major: false },
  { pct: 50, major: true },
  { pct: 37.5, major: false },
  { pct: 25, major: true },
  { pct: 12.5, major: false },
  { pct: 0, major: true },
];

export const SoundCard = React.memo(function SoundCard({
  sound,
  channelIndex,
  volume,
  isPlaying,
  isHighlighted = false,
  onToggle,
  onVolumeChange,
  onHoverChannel,
}: SoundCardProps) {
  const faderRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const touchStart = useRef<{ x: number; y: number; pointer: number; value: number; vertical: boolean } | null>(null);
  const gestureRef = useRef<symbol>();
  const lastDownAtRef = useRef(-Infinity);
  const preClickVolRef = useRef<number>(Math.max(0, Math.min(100, Math.round(volume))));

  const clampedVol = Math.max(0, Math.min(100, Math.round(volume)));
  const volRef = useRef<number>(clampedVol);
  volRef.current = clampedVol;

  const isActive = clampedVol > 0;
  const isAudible = isActive && isPlaying;
  const indexCode = String(channelIndex).padStart(2, '0');

  useEffect(() => {
    const el = faderRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.shiftKey || !e.deltaY) return; // Allow Shift+Wheel to scroll the 24-channel deck horizontally
      e.preventDefault();
      const delta = e.deltaY < 0 ? 3 : -3;
      onVolumeChange(sound.id, Math.max(0, Math.min(100, volRef.current + delta)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onVolumeChange, sound.id]);

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const el = faderRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pad = 7;
      const trackTop = rect.top + pad;
      const trackHeight = Math.max(1, rect.height - pad * 2);
      const ratio = 1 - (clientY - trackTop) / trackHeight;
      const next = Math.max(0, Math.min(100, Math.round(ratio * 100)));
      onVolumeChange(sound.id, next, gestureRef.current);
    },
    [onVolumeChange, sound.id]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (androidLayout && e.pointerType === 'touch') {
      // A horizontal swipe may start on the thumb. Wait for the axis before editing.
      if (!e.isPrimary) return;
      touchStart.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId, value: volRef.current, vertical: false };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastDownAtRef.current > 450) {
      gestureRef.current = Symbol();
      preClickVolRef.current = volRef.current;
    }
    lastDownAtRef.current = now;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const touch = touchStart.current;
    if (touch && touch.pointer === e.pointerId) {
      const dx = Math.abs(e.clientX - touch.x);
      const dy = touch.y - e.clientY;
      if (!touch.vertical) {
        if (Math.max(dx, Math.abs(dy)) < 7) return;
        if (Math.abs(dy) <= dx * 1.2) {
          touchStart.current = null;
          return;
        }
        touch.vertical = true;
        gestureRef.current = Symbol();
      }
      const range = Math.max(1, e.currentTarget.clientHeight - 14);
      const value = touch.value + Math.round(dy * 100 / range);
      onVolumeChange(sound.id, Math.max(0, Math.min(100, value)), gestureRef.current);
      return;
    }
    if (!draggingRef.current) return;
    lastDownAtRef.current = -Infinity;
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (touchStart.current?.pointer === e.pointerId) touchStart.current = null;
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = Math.min(100, clampedVol + 2);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = Math.max(0, clampedVol - 2);
    else if (e.key === 'PageUp') next = Math.min(100, clampedVol + 10);
    else if (e.key === 'PageDown') next = Math.max(0, clampedVol - 10);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 100;

    if (next !== null) {
      e.preventDefault();
      onVolumeChange(sound.id, next);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const targetVol = preClickVolRef.current > 0 ? 0 : sound.defaultVolume;
    lastDownAtRef.current = -Infinity;
    onVolumeChange(sound.id, targetVol, gestureRef.current);
  };

  const fillOpacity = isActive ? 0.52 + (clampedVol / 100) * 0.48 : 0;

  return (
    <>
      {/* Desktop (>= 960px): CNC-Machined Knurled Precision Studio Channel Strip */}
      <div
        className={`channel-strip${isActive ? ' is-active' : ''}${isAudible ? ' is-audible' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
        data-sound-id={sound.id}
        title={`${sound.name} · ${sound.subtitle}`}
        onMouseEnter={() => onHoverChannel?.({ sound, channelIndex })}
        onMouseLeave={() => onHoverChannel?.(null)}
      >
        <div className="channel-top-meta">
          <div className="channel-index-row">
            <span className="channel-index-code tabular-nums">{indexCode}</span>
            <span className="pinhole-led-bezel" aria-hidden="true">
              <span className="pinhole-led-core" />
            </span>
          </div>
          <span className="channel-value-num tabular-nums">
            {isActive ? clampedVol : '—'}
          </span>
        </div>

        <div
          ref={faderRef}
          role="slider"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={`${sound.name}音量`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clampedVol}
          data-sound-slider={sound.id}
          className="v-fader"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={androidLayout ? undefined : handleDoubleClick}
          onKeyDown={handleKeyDown}
        >
          <div className="v-fader-ticks" aria-hidden="true">
            {SCALE_TICKS.map((tick) => {
              const lit = isActive && tick.pct <= clampedVol;
              return (
                <div
                  key={tick.pct}
                  className={`v-fader-tick-row${tick.major ? ' is-major' : ''}${lit ? ' is-lit' : ''}`}
                >
                  <span className="v-fader-tick" />
                  <span className="v-fader-tick" />
                </div>
              );
            })}
          </div>

          <div className="v-fader-groove" aria-hidden="true">
            <div
              className="v-fader-fill"
              style={{ height: `${clampedVol}%`, opacity: fillOpacity }}
            />
            <div className="v-fader-cap" style={{ bottom: `${clampedVol}%` }}>
              <span className="fader-knurl-ridge" />
              <span className="fader-center-groove" />
              <span className="fader-knurl-ridge" />
            </div>
          </div>
        </div>

        <button
          type="button"
          className="channel-toggle-btn"
          onClick={() => onToggle(sound.id)}
          aria-pressed={isActive}
          aria-label={`切换 ${sound.name}，当前${isActive ? `音量 ${clampedVol}%` : '已关闭'}`}
        >
          <SoundIcon name={sound.icon} size={14} strokeWidth={1.45} />
          <span className="channel-label">{sound.name}</span>
          <span className="channel-tech-tag">{sound.techTag}</span>
        </button>
      </div>

      {/* Tablet / Mobile (< 960px): CNC-Machined Horizontal Precision Strip */}
      <div
        className={`channel-h-row${isActive ? ' is-active' : ''}${isAudible ? ' is-audible' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
        data-sound-id-mobile={sound.id}
      >
        <span className="channel-h-index tabular-nums">{indexCode}</span>
        <span className="pinhole-led-bezel" aria-hidden="true">
          <span className="pinhole-led-core" />
        </span>

        <button
          type="button"
          className="channel-h-toggle"
          onClick={() => onToggle(sound.id)}
          aria-pressed={isActive}
          aria-label={`切换 ${sound.name}`}
        >
          <SoundIcon name={sound.icon} size={14} strokeWidth={1.45} />
          <span className="channel-h-name-col">
            <span className="channel-label" style={{ marginTop: 0 }}>{sound.name}</span>
            <span className="channel-h-tech">{sound.techTag}</span>
          </span>
        </button>

        <div className="channel-h-slider-wrap">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={clampedVol}
            onPointerDown={() => { gestureRef.current = Symbol(); }}
            onPointerUp={() => { gestureRef.current = undefined; }}
            onPointerCancel={() => { gestureRef.current = undefined; }}
            onBlur={() => { gestureRef.current = undefined; }}
            onChange={(e) => onVolumeChange(sound.id, Number(e.target.value), gestureRef.current)}
            aria-label={`${sound.name}音量`}
            className={`h-slider is-wide${isActive ? '' : ' is-inactive'}`}
            style={{ '--slider-pct': `${clampedVol}%` } as React.CSSProperties}
          />
        </div>

        <span className="channel-h-val tabular-nums">
          {isActive ? clampedVol : '—'}
        </span>
      </div>
    </>
  );
});
