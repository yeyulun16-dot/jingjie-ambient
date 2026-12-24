import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MixVolumes, SoundCategory, SoundId, SoundMeta } from '../types/mixer';
import { SoundCard } from './SoundCard';
import { androidLayout } from './AndroidControls';

interface SoundGridProps {
  sounds: SoundMeta[];
  volumes: MixVolumes;
  isPlaying: boolean;
  selectedCategory: SoundCategory | 'all';
  onlyActive: boolean;
  activeSoundCount: number;
  highlightedSoundId: SoundId | null;
  sceneSwitchSeq: number;
  onSelectCategory: (category: SoundCategory | 'all') => void;
  onToggleOnlyActive: () => void;
  onToggleSound: (id: SoundId) => void;
  onSetSoundVolume: (id: SoundId, volume: number, gesture?: symbol) => void;
  onLoadDefaultScene: () => void;
}

export const SoundGrid: React.FC<SoundGridProps> = ({
  sounds,
  volumes,
  isPlaying,
  selectedCategory,
  onlyActive,
  activeSoundCount,
  highlightedSoundId,
  sceneSwitchSeq,
  onSelectCategory,
  onToggleOnlyActive,
  onToggleSound,
  onSetSoundVolume,
  onLoadDefaultScene,
}) => {
  const deckRef = useRef<HTMLDivElement | null>(null);
  const [pageSize, setPageSize] = useState(0);
  const volumesRef = useRef<MixVolumes>(volumes);
  volumesRef.current = volumes;
  const [hoveredChannel, setHoveredChannel] = useState<{
    sound: SoundMeta;
    channelIndex: number;
  } | null>(null);
  const [scrollMeta, setScrollMeta] = useState({
    canLeft: false,
    canRight: false,
    thumbLeftPct: 0,
    thumbWidthPct: 42,
    startIdx: 1,
    endIdx: 10,
  });

  const indexedSounds = sounds.map((sound, idx) => ({
    sound,
    channelIndex: idx + 1,
  }));

  const filteredSounds = indexedSounds.filter(({ sound }) => {
    if (selectedCategory !== 'all' && sound.category !== selectedCategory) {
      return false;
    }
    if (onlyActive && (volumes[sound.id] ?? 0) <= 0) {
      return false;
    }
    return true;
  });

  const isScrollableDeck = filteredSounds.length > 8;
  const isSmallSubset = !isScrollableDeck && filteredSounds.length < 6;

  const updateDeckScroll = useCallback(() => {
    const el = deckRef.current;
    if (!el || !isScrollableDeck) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);
    const ratio = scrollWidth > 0 ? clientWidth / scrollWidth : 1;
    const thumbWidthPct = Math.max(16, Math.min(100, ratio * 100));
    const progress = maxScroll > 0 ? scrollLeft / maxScroll : 0;
    const thumbLeftPct = progress * (100 - thumbWidthPct);

    const cardWidth = (androidLayout && el.querySelector<HTMLElement>('.channel-strip')?.getBoundingClientRect().width) || 124;
    const perPage = Math.max(1, Math.round(clientWidth / cardWidth));
    setPageSize(androidLayout && maxScroll > 4 ? perPage : 0);
    const startIdx = Math.min(
      filteredSounds.length,
      Math.max(1, (androidLayout ? Math.round(scrollLeft / cardWidth) : Math.floor(scrollLeft / cardWidth)) + 1)
    );
    const endIdx = Math.min(filteredSounds.length, startIdx + perPage - 1);

    setScrollMeta({
      canLeft: scrollLeft > 4,
      canRight: maxScroll - scrollLeft > 4,
      thumbLeftPct,
      thumbWidthPct,
      startIdx,
      endIdx,
    });
  }, [isScrollableDeck, filteredSounds.length]);

  useEffect(() => {
    const el = deckRef.current;
    if (!el || !isScrollableDeck) return;
    updateDeckScroll();
    el.addEventListener('scroll', updateDeckScroll, { passive: true });
    const ro = new ResizeObserver(updateDeckScroll);
    ro.observe(el);

    // Allow horizontal wheel scrolling when cursor is not directly adjusting a vertical fader
    const onDeckWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const onVerticalFader = target?.closest('.v-fader') !== null;
      if (onVerticalFader && !e.shiftKey) return;
      if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onDeckWheel, { passive: false });

    return () => {
      el.removeEventListener('scroll', updateDeckScroll);
      el.removeEventListener('wheel', onDeckWheel);
      ro.disconnect();
    };
  }, [isScrollableDeck, updateDeckScroll]);

  // Smoothly scroll highlighted channel into view on the 24-channel deck
  useEffect(() => {
    if (!highlightedSoundId || !deckRef.current) return;
    const attr = window.matchMedia('(max-width: 899px)').matches ? 'data-sound-id-mobile' : 'data-sound-id';
    const target = deckRef.current.querySelector<HTMLElement>(
      `[${attr}="${highlightedSoundId}"]`
    );
    if (target && androidLayout && attr === 'data-sound-id' && pageSize) {
      const deck = deckRef.current;
      const index = Array.from(deck.querySelectorAll('[data-sound-id]')).indexOf(target);
      deck.scrollTo({ left: Math.floor(index / pageSize) * deck.clientWidth, behavior: 'smooth' });
    } else if (target) {
      target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [highlightedSoundId, pageSize]);

  // On scene/surprise switch while viewing "全部 24", auto-scroll deck if no active track is visible
  useEffect(() => {
    if (sceneSwitchSeq === 0 || selectedCategory !== 'all' || onlyActive || !isScrollableDeck) {
      return;
    }
    const el = deckRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;

    const currentVolumes = volumesRef.current;
    const activeIds = sounds
      .filter((s) => (currentVolumes[s.id] ?? 0) > 0)
      .map((s) => s.id);
    if (activeIds.length === 0) return;

    const deckRect = el.getBoundingClientRect();
    const viewLeft = el.scrollLeft;
    const viewRight = viewLeft + el.clientWidth;

    let firstEl: HTMLElement | null = null;
    let firstLeft = 0;
    let anyVisible = false;

    for (const id of activeIds) {
      const child = el.querySelector<HTMLElement>(`[data-sound-id="${id}"]`);
      if (!child) continue;
      const rect = child.getBoundingClientRect();
      const childLeft = rect.left - deckRect.left + viewLeft;
      const childRight = rect.right - deckRect.left + viewLeft;
      if (!firstEl) {
        firstEl = child;
        firstLeft = childLeft;
      }
      if (childLeft >= viewLeft - 4 && childRight <= viewRight + 4) {
        anyVisible = true;
        break;
      }
    }

    if (!anyVisible && firstEl) {
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const targetLeft = androidLayout
        ? Math.floor((firstLeft + 1) / el.clientWidth) * el.clientWidth
        : Math.max(0, Math.min(maxScroll, firstLeft - 48));
      el.scrollTo({ left: targetLeft, behavior: 'smooth' });
    }
  }, [sceneSwitchSeq, selectedCategory, onlyActive, isScrollableDeck, sounds]);

  const scrollDeckBy = (dir: -1 | 1) => {
    const el = deckRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 620, behavior: 'smooth' });
  };

  const handleRailClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = deckRef.current;
    if (!el) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    el.scrollTo({ left: clickRatio * maxScroll, behavior: 'smooth' });
  };

  if (filteredSounds.length === 0) {
    return (
      <div className="empty-rack-state">
        <p className="empty-rack-text">
          {activeSoundCount === 0
            ? '当前所有音轨处于静默状态，可切换回全部轨道自由调制，或直接开启深夜雨窗。'
            : '当前分类下暂无已启用的音轨。'}
        </p>
        <div className="empty-rack-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => {
              if (onlyActive) onToggleOnlyActive();
              if (selectedCategory !== 'all') onSelectCategory('all');
            }}
          >
            显示全部轨道
          </button>
          {activeSoundCount === 0 && (
            <button type="button" className="primary-btn" onClick={onLoadDefaultScene}>
              载入深夜雨窗
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fader-deck-container">
      <div className="fader-deck-viewport">
        {isScrollableDeck && scrollMeta.canLeft && (
          <>
            <div className="deck-edge-fade is-left" aria-hidden="true" />
            <button
              type="button"
              className="deck-paddle-btn is-left"
              onClick={() => scrollDeckBy(-1)}
              aria-label="向左滚动音轨"
              title="向左滚动音轨"
            >
              <ChevronLeft size={14} strokeWidth={1.6} />
            </button>
          </>
        )}

        <div
          ref={deckRef}
          className={`fader-rack${isScrollableDeck ? ' is-scrollable-deck' : ''}${isSmallSubset ? ' is-small-subset' : ''}`}
          role="region"
          aria-label="多轨推子调音台"
        >
          {filteredSounds.map(({ sound, channelIndex }) => (
            <SoundCard
              key={sound.id}
              sound={sound}
              channelIndex={channelIndex}
              volume={volumes[sound.id] ?? 0}
              isPlaying={isPlaying}
              isHighlighted={highlightedSoundId === sound.id}
              onToggle={onToggleSound}
              onVolumeChange={onSetSoundVolume}
              onHoverChannel={setHoveredChannel}
            />
          ))}
        </div>

        {isScrollableDeck && scrollMeta.canRight && (
          <>
            <div className="deck-edge-fade is-right" aria-hidden="true" />
            <button
              type="button"
              className="deck-paddle-btn is-right"
              onClick={() => scrollDeckBy(1)}
              aria-label="向右滚动音轨"
              title="向右滚动音轨"
            >
              <ChevronRight size={14} strokeWidth={1.6} />
            </button>
          </>
        )}
      </div>

      {/* Precision Telemetry & 24-Channel Bank Scrub Footer (Desktop) */}
      <div className="fader-deck-footer">
        <div className="deck-telemetry-text" aria-live="polite">
          {androidLayout ? (
            <span>{isScrollableDeck && pageSize ? '左右滑动切换音轨 · ' : ''}上下拖动调音量 · 轻触名称开关音轨</span>
          ) : hoveredChannel ? (
            <>
              <span className="deck-telemetry-code tabular-nums">
                CH {String(hoveredChannel.channelIndex).padStart(2, '0')}
              </span>
              <span className="deck-telemetry-title">{hoveredChannel.sound.name}</span>
              <span className="deck-telemetry-code">{hoveredChannel.sound.techTag}</span>
              <span className="deck-telemetry-sub">— {hoveredChannel.sound.subtitle}</span>
            </>
          ) : (
            <>
              <span className="deck-telemetry-code">24-CH SYNTH ENGINE</span>
              <span>悬停轨道查看声学参数 · 滚轮微调音量 · 双击推子归零或开启</span>
            </>
          )}
        </div>

        {androidLayout && isScrollableDeck && pageSize ? (
          <div className="tablet-banks" role="group" aria-label="音轨分组">
            {Array.from({ length: Math.ceil(filteredSounds.length / pageSize) }, (_, page) => {
              const first = page * pageSize;
              const last = Math.min(first + pageSize, filteredSounds.length) - 1;
              const start = String(filteredSounds[first].channelIndex).padStart(2, '0');
              const end = String(filteredSounds[last].channelIndex).padStart(2, '0');
              const selected = scrollMeta.canRight
                ? page === Math.round((scrollMeta.startIdx - 1) / pageSize)
                : last === filteredSounds.length - 1;
              return <button type="button" key={first} aria-pressed={selected}
                onClick={() => {
                  const deck = deckRef.current;
                  if (deck) deck.scrollTo({ left: page * deck.clientWidth, behavior: 'smooth' });
                }}>{start} – {end}</button>;
            })}
          </div>
        ) : isScrollableDeck && !androidLayout ? (
          <div className="deck-bank-nav">
            <span className="deck-range-label tabular-nums">
              {String(scrollMeta.startIdx).padStart(2, '0')}–
              {String(scrollMeta.endIdx).padStart(2, '0')} / {filteredSounds.length}
            </span>
            <div
              className="deck-scroll-rail"
              onClick={handleRailClick}
              role="presentation"
              title="点击快速跳转音轨区间"
            >
              <div
                className="deck-scroll-thumb"
                style={{
                  left: `${scrollMeta.thumbLeftPct}%`,
                  width: `${scrollMeta.thumbWidthPct}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <span className="deck-range-label tabular-nums">
            BANK · {String(filteredSounds.length).padStart(2, '0')} TRACKS
          </span>
        )}
      </div>
    </div>
  );
};
