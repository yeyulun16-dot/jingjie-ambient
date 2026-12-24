import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  Copy,
  Ellipsis,
  HelpCircle,
  Maximize2,
  Minus,
  PictureInPicture2,
  Shuffle,
  SlidersHorizontal,
  Square,
  Timer,
  X,
} from 'lucide-react';
import type { PerformanceMode, ScenePreset, TimerState, VisualStageMode } from '../types/mixer';
import type { DesktopBridgeApi } from '../hooks/useDesktopBridge';
import { SettingsPopover } from './SettingsPopover';
import { androidLayout } from './AndroidControls';

interface SceneBarProps {
  curatedPresets: ScenePreset[];
  customPresets: ScenePreset[];
  activePresetId: string | null;
  timer: TimerState;
  isTimerOpen: boolean;
  performanceMode: PerformanceMode;
  visualMode: VisualStageMode;
  customPhotoUrl: string | null;
  desktop: DesktopBridgeApi;
  onSelectPreset: (preset: ScenePreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  onSurpriseMix: () => void;
  onOpenPresetModal: () => void;
  onToggleTimerPanel: () => void;
  onEnterZen: () => void;
  onStats: () => void;
  onSetPerformanceMode: (mode: PerformanceMode) => void;
  onSetVisualMode: (mode: VisualStageMode) => void;
  onSetCustomPhoto: (dataUrl: string | null) => boolean;
}

const PERF_MODE_LABELS: Record<PerformanceMode, string> = {
  static: '极简静态',
  eco: '均衡省电',
  smooth: '极致流畅',
};

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isInteractiveHeaderTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    target.closest(
      'button, a, input, textarea, select, [role="button"], [role="dialog"], [role="radiogroup"], .scene-nav, .shortcuts-popover, .settings-popover, .visual-mode-rocker'
    ) !== null
  );
}

export const SceneBar: React.FC<SceneBarProps> = ({
  curatedPresets,
  customPresets,
  activePresetId,
  timer,
  isTimerOpen,
  performanceMode,
  visualMode,
  customPhotoUrl,
  desktop,
  onSelectPreset,
  onDeleteCustomPreset,
  onSurpriseMix,
  onOpenPresetModal,
  onToggleTimerPanel,
  onEnterZen,
  onStats,
  onSetPerformanceMode,
  onSetVisualMode,
  onSetCustomPhoto,
}) => {
  const [openPopover, setOpenPopover] = useState<'none' | 'settings' | 'more' | 'shortcuts'>('none');
  const moreOpen = openPopover === 'more' || openPopover === 'shortcuts';
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const [iconLoadFailed, setIconLoadFailed] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const shortcutsRef = useRef<HTMLDivElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  const updateScrollEdges = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    updateScrollEdges();
    el.addEventListener('scroll', updateScrollEdges, { passive: true });
    const ro = new ResizeObserver(updateScrollEdges);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', updateScrollEdges);
      ro.disconnect();
    };
  }, [updateScrollEdges, curatedPresets.length, customPresets.length]);

  // Scroll only the ribbon so undoing/switching doesn't pull a tall mobile viewport
  useEffect(() => {
    const nav = navRef.current;
    const activeEl = nav?.querySelector<HTMLElement>('.scene-link.is-active');
    if (!nav || !activeEl) return;
    const ribbon = nav.getBoundingClientRect();
    const item = activeEl.getBoundingClientRect();
    if (item.left < ribbon.left + 32 || item.right > ribbon.right - 32) {
      nav.scrollBy({
        left: item.left - ribbon.left - (ribbon.width - item.width) / 2,
        behavior: 'smooth',
      });
    }
  }, [activePresetId]);

  useEffect(() => {
    if (openPopover === 'none') return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inSettings = settingsRef.current?.contains(target) ?? false;
      const inShortcuts = shortcutsRef.current?.contains(target) ?? false;
      if (!inSettings && !inShortcuts) {
        setOpenPopover('none');
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (openPopover !== 'settings') moreButtonRef.current?.focus();
      setOpenPopover('none');
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [openPopover]);

  const runMoreAction = (action: () => void) => {
    setOpenPopover('none');
    moreButtonRef.current?.focus();
    action();
  };

  const scrollRibbon = (dir: -1 | 1) => {
    const el = navRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (!desktop.isDesktop || e.button !== 0) return;
    if (isInteractiveHeaderTarget(e.target)) return;
    desktop.startDrag();
  };

  const handleHeaderDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!desktop.isDesktop) return;
    if (isInteractiveHeaderTarget(e.target)) return;
    desktop.toggleMaximize();
  };

  const fadeClass =
    canScrollLeft && canScrollRight
      ? ' fade-both'
      : canScrollLeft
        ? ' fade-left'
        : canScrollRight
          ? ' fade-right'
          : '';

  const timerActive = timer.isRunning;

  return (
    <header
      className={`editorial-header${desktop.isDesktop ? ' is-desktop-titlebar' : ''}`}
      onMouseDown={handleHeaderMouseDown}
      onDoubleClick={handleHeaderDoubleClick}
    >
      <div className="brand-lockup">
        {!iconLoadFailed ? (
          <img
            src="/app-icon.png"
            alt="静界"
            className="brand-app-icon"
            draggable={false}
            onError={() => setIconLoadFailed(true)}
          />
        ) : (
          <svg className="brand-emblem-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="10" cy="10" r="8.4" stroke="#DFBE8F" strokeOpacity="0.28" strokeWidth="0.85" />
            <path
              d="M4.6 7.4A6.2 6.2 0 0 1 15.4 7.4"
              stroke="#DFBE8F"
              strokeOpacity="0.68"
              strokeWidth="0.95"
              strokeLinecap="round"
            />
            <path
              d="M15.4 12.6A6.2 6.2 0 0 1 4.6 12.6"
              stroke="#F2EFE9"
              strokeOpacity="0.48"
              strokeWidth="0.85"
              strokeLinecap="round"
            />
            <circle cx="10" cy="10" r="3.4" stroke="#F2EFE9" strokeOpacity="0.72" strokeWidth="0.85" />
            <circle cx="10" cy="10" r="1.25" fill="#DFBE8F" />
          </svg>
        )}

        <div className="brand-wordmark-group">
          <h1 className="brand-mark-title">静界</h1>
          <span className="brand-mark-sub">NOCTURNE</span>
        </div>
      </div>

      {/* Airy Scrollable 10-Scene Editorial Ribbon */}
      <div className="scene-ribbon-viewport">
        {canScrollLeft && (
          <button
            type="button"
            className="ribbon-arrow-btn"
            onClick={() => scrollRibbon(-1)}
            aria-label="向左浏览更多场景"
            title="向左浏览场景"
          >
            <ChevronLeft size={13} strokeWidth={1.6} />
          </button>
        )}

        <nav ref={navRef} className={`scene-nav${fadeClass}`} aria-label="精选氛围场景">
          {curatedPresets.map((preset, idx) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-scene-id={preset.id}
                className={`scene-link${isActive ? ' is-active' : ''}`}
                onClick={() => onSelectPreset(preset)}
                title={preset.description}
                aria-pressed={isActive}
              >
                <span className="scene-link-num tabular-nums" aria-hidden="true">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span>{preset.name}</span>
              </button>
            );
          })}

          {customPresets.length > 0 && (
            <>
              <span className="scene-nav-divider" aria-hidden="true" />
              {customPresets.map((preset) => {
                const isActive = activePresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    data-scene-id={preset.id}
                    className={`scene-link${isActive ? ' is-active' : ''}`}
                    title={preset.description || '自定义氛围场景'}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectPreset(preset)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectPreset(preset);
                      }
                    }}
                  >
                    <span className="scene-link-diamond" aria-hidden="true">
                      ◇
                    </span>
                    <span>{preset.name}</span>
                    <button
                      type="button"
                      className="scene-link-delete"
                      aria-label={`删除场景 ${preset.name}`}
                      title="删除此自定义场景"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomPreset(preset.id);
                      }}
                    >
                      <X size={11} strokeWidth={1.6} />
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </nav>

        {canScrollRight && (
          <button
            type="button"
            className="ribbon-arrow-btn"
            onClick={() => scrollRibbon(1)}
            aria-label="向右浏览更多场景"
            title="向右浏览场景"
          >
            <ChevronRight size={13} strokeWidth={1.6} />
          </button>
        )}
      </div>

      {/* Decluttered Architectural Utilities: Dual Rocker -> Core Tools -> System Controls */}
      <div className={`header-utilities${timerActive ? ' has-timer' : ''}`}>
        {/* Signature 2-Way Hardware Rocker: 实景 | 器物 */}
        <div
          className="visual-mode-rocker"
          role="radiogroup"
          aria-label="视觉模式切换"
          title="切换实景视窗与声学器物模式 (快捷键 V)"
        >
          <button
            type="button"
            role="radio"
            aria-checked={visualMode === 'window'}
            className={`rocker-option${visualMode === 'window' ? ' is-active' : ''}`}
            onClick={() => onSetVisualMode('window')}
          >
            实景
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={visualMode === 'hardware'}
            className={`rocker-option${visualMode === 'hardware' ? ' is-active' : ''}`}
            onClick={() => onSetVisualMode('hardware')}
          >
            器物
          </button>
        </div>

        <button
          type="button"
          className={`ghost-util-btn${isTimerOpen || timerActive ? ' is-active' : ''}`}
          onClick={onToggleTimerPanel}
          aria-label={timerActive ? undefined : '定时'}
          title="助眠渐弱定时、专注番茄钟与一键方案"
        >
          {timerActive ? (
            <>
              <span className="util-status-dot" aria-hidden="true" />
              <span className="util-timer-readout tabular-nums">
                {timer.isFadingOut
                  ? `渐弱 ${formatClock(timer.remainingSeconds)}`
                  : formatClock(timer.remainingSeconds)}
              </span>
            </>
          ) : (
            <>
              <Timer size={13} strokeWidth={1.5} />
              <span className="util-label-hide-xs">定时</span>
            </>
          )}
        </button>

        <button
          type="button"
          className="ghost-util-btn"
          onClick={onStats}
          aria-label="专注数据中心"
          title="专注数据中心"
        >
          <ChartNoAxesCombined size={14} strokeWidth={1.5} />
          <span className="util-label-hide-md">统计</span>
        </button>

        <button
          type="button"
          className="ghost-util-btn zen-entry"
          onClick={onEnterZen}
          aria-label="进入纯享模式"
          title="进入纯享无干扰模式 (快捷键 F)"
        >
          <Maximize2 size={13} strokeWidth={1.5} />
          <span className="util-label-hide-md">纯享</span>
        </button>

        {/* Performance, Custom Backdrop & Desktop Settings Popover */}
        <div className="shortcuts-anchor" ref={settingsRef}>
          <button
            type="button"
            className={`ghost-util-btn icon-util-btn${openPopover === 'settings' ? ' is-active' : ''}`}
            onClick={() =>
              setOpenPopover((prev) => (prev === 'settings' ? 'none' : 'settings'))
            }
            aria-label="性能与设置"
            aria-expanded={openPopover === 'settings'}
            title={`性能与设置 · ${PERF_MODE_LABELS[performanceMode]}`}
          >
            <SlidersHorizontal size={13.5} strokeWidth={1.5} />
          </button>

          {openPopover === 'settings' && (
            <SettingsPopover
              performanceMode={performanceMode}
              visualMode={visualMode}
              customPhotoUrl={customPhotoUrl}
              onSelectPerformanceMode={onSetPerformanceMode}
              onSetCustomPhoto={onSetCustomPhoto}
              desktop={desktop}
            />
          )}
        </div>

        {/* Secondary actions and shortcut reference */}
        <div className="shortcuts-anchor" ref={shortcutsRef}>
          <button
            ref={moreButtonRef}
            type="button"
            className={`ghost-util-btn icon-util-btn${moreOpen ? ' is-active' : ''}`}
            onClick={() => setOpenPopover(moreOpen ? 'none' : 'more')}
            aria-label="更多操作"
            aria-expanded={moreOpen}
            title="更多操作"
          >
            <Ellipsis size={18} />
          </button>

          {openPopover === 'more' && (
            <div className="shortcuts-popover more-actions" role="dialog" aria-label="更多操作">
              {androidLayout && <button type="button" className="zen-secondary" onClick={() => runMoreAction(onEnterZen)}>
                <Maximize2 size={15} />进入纯享模式
              </button>}
              <button type="button" onClick={() => runMoreAction(onSurpriseMix)}>
                <Shuffle size={15} />随机灵感混音{!androidLayout && <kbd aria-hidden="true">R</kbd>}
              </button>
              <button type="button" onClick={() => runMoreAction(onOpenPresetModal)}>
                <Bookmark size={15} />预设与工作区备份
              </button>
              <button type="button" onClick={() => setOpenPopover('shortcuts')}>
                <HelpCircle size={15} />{androidLayout ? '触控操作指南' : '快捷键与推子操作指南'}<ChevronRight size={13} />
              </button>
            </div>
          )}

          {openPopover === 'shortcuts' && (
            <div className="shortcuts-popover" role="dialog" aria-label="操控指南">
              <div className="shortcuts-head-bar">
                <button type="button" autoFocus aria-label="返回更多操作" className="shortcuts-heading"
                  onClick={() => { setOpenPopover('more'); moreButtonRef.current?.focus(); }}>
                  <ChevronLeft size={13} />更多操作
                </button>
                <span className="shortcuts-subtag">操控指南</span>
              </div>
              {androidLayout ? (
                <ul className="shortcuts-list">
                  <li className="shortcuts-row">在顶部左右滑动，选择场景。</li>
                  <li className="shortcuts-row">轻触调音台展开或收起。竖屏时再上滑一次可查看更多音轨，下滑返回。</li>
                  <li className="shortcuts-row">点音轨名称可开关，拖动推子调节音量。</li>
                  <li className="shortcuts-row">在器物模式轻触通道编号，定位对应音轨。</li>
                  <li className="shortcuts-row">用系统返回手势退出纯享模式。</li>
                </ul>
              ) : <>
              <ul className="shortcuts-list">
                <li className="shortcuts-row">
                  <span>播放 / 暂停</span>
                  <kbd className="kbd-cap">SPACE</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>全局静音</span>
                  <kbd className="kbd-cap">M</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>切换实景 / 器物</span>
                  <kbd className="kbd-cap">V</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>撤销混音</span>
                  <kbd className="kbd-cap">Ctrl + Z</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>重做混音</span>
                  <kbd className="kbd-cap">Ctrl + Y</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>随机灵感混音</span>
                  <kbd className="kbd-cap">R</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>切换纯享模式</span>
                  <kbd className="kbd-cap">F</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>退出纯享模式</span>
                  <kbd className="kbd-cap">ESC</kbd>
                </li>
              </ul>
              <div className="shortcuts-divider" />
              <ul className="shortcuts-list">
                <li className="shortcuts-row">
                  <span>微调单轨音量</span>
                  <kbd className="kbd-cap">推子滚轮</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>归零 / 恢复默认</span>
                  <kbd className="kbd-cap">双击推子</kbd>
                </li>
              </ul>
              </>}
              {desktop.isDesktop && (
                <>
                  <div className="shortcuts-divider" />
                  <ul className="shortcuts-list">
                    <li className="shortcuts-row">
                      <span>后台播放 / 暂停</span>
                      <kbd className="kbd-cap">{desktop.hotkey || 'Ctrl+Alt+Space'}</kbd>
                    </li>
                    <li className="shortcuts-row">
                      <span>后台静音切换</span>
                      <kbd className="kbd-cap">Ctrl+Alt+M</kbd>
                    </li>
                  </ul>
                </>
              )}
            </div>
          )}
        </div>

        {/* Native Frameless Windows 11 Controls (Desktop Host Only) */}
        {desktop.isDesktop && (
          <>
            <span className="win-controls-divider" aria-hidden="true" />
            <div className="win-controls" role="group" aria-label="窗口控制">
              <button
                type="button"
                className="win-ctrl-btn"
                onClick={() => desktop.setMini(true)}
                aria-label="迷你悬浮窗"
                title="迷你悬浮窗"
              >
                <PictureInPicture2 size={14} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className="win-ctrl-btn"
                onClick={desktop.minimize}
                aria-label="最小化"
                title="最小化"
              >
                <Minus size={13} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className="win-ctrl-btn"
                onClick={desktop.toggleMaximize}
                aria-label={desktop.isMaximized ? '还原窗口' : '最大化'}
                title={desktop.isMaximized ? '还原窗口' : '最大化'}
              >
                {desktop.isMaximized ? (
                  <Copy size={11.5} strokeWidth={1.5} />
                ) : (
                  <Square size={11} strokeWidth={1.5} />
                )}
              </button>
              <button
                type="button"
                className="win-ctrl-btn is-close"
                onClick={desktop.closeToTray}
                aria-label="最小化到系统托盘"
                title="最小化到系统托盘（后台继续播放）"
              >
                <X size={14} strokeWidth={1.5} />
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
};
