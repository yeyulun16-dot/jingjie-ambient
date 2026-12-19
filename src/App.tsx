import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { CURATED_PRESETS } from './data/presets';
import { SOUNDS } from './data/sounds';
import { useDesktopBridge } from './hooks/useDesktopBridge';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useMixerState } from './hooks/useMixerState';
import { useTimer } from './hooks/useTimer';
import type {
  PerformanceMode,
  PomodoroPhase,
  ScenePreset,
  SoundCategory,
  SoundId,
  ThemeMood,
} from './types/mixer';
import { AmbientCanvas } from './components/AmbientCanvas';
import { CustomPresetModal } from './components/CustomPresetModal';
import { HorizonScope, MasterBar } from './components/MasterBar';
import { SceneBar } from './components/SceneBar';
import { SoundGrid } from './components/SoundGrid';
import { TimerPanel } from './components/TimerPanel';
import { ZenOverlay } from './components/ZenOverlay';

interface ToastMessage {
  id: number;
  text: string;
}

const PERF_TOAST_TEXT: Record<PerformanceMode, string> = {
  static: '渲染性能 · 极简静态（零连续 GPU）',
  eco: '渲染性能 · 均衡省电（30fps 低占用）',
  smooth: '渲染性能 · 极致流畅（60fps 全动效）',
};

// 36-tick precision horology radial bezel for the 56px Play/Pause Transport Dial
const DIAL_TICKS = Array.from({ length: 36 }, (_, i) => {
  const angle = ((i * 10 - 90) * Math.PI) / 180;
  const isCardinal = i % 9 === 0;
  const outerR = 27;
  const innerR = isCardinal ? 23.2 : 24.6;
  return {
    i,
    x1: 28 + Math.cos(angle) * innerR,
    y1: 28 + Math.sin(angle) * innerR,
    x2: 28 + Math.cos(angle) * outerR,
    y2: 28 + Math.sin(angle) * outerR,
    isCardinal,
  };
});

export const App: React.FC = () => {
  const {
    volumes,
    isPlaying,
    masterVolume,
    isMuted,
    warmth,
    activePresetId,
    activeMood,
    customPresets,
    activeSoundCount,
    performanceMode,
    setPerformanceMode,
    togglePlay,
    setSoundVolume,
    toggleSound,
    setMasterVolume,
    toggleMute,
    setWarmth,
    applyPreset,
    applySurpriseMix,
    resetMix,
    saveCustomPreset,
    deleteCustomPreset,
    exportCustomPresets,
    importCustomPresets,
    setFadeMultiplier,
  } = useMixerState();

  const [selectedCategory, setSelectedCategory] = useState<SoundCategory | 'all'>('all');
  const [onlyActive, setOnlyActive] = useState(false);
  const [isConsoleCollapsed, setIsConsoleCollapsed] = useState(false);
  const [highlightedSoundId, setHighlightedSoundId] = useState<SoundId | null>(null);
  const [sceneSwitchSeq, setSceneSwitchSeq] = useState(0);
  const [isTimerOpen, setIsTimerOpen] = useState(false);
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
  const [isZen, setIsZen] = useState(false);
  const [surpriseLabel, setSurpriseLabel] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const consoleRef = useRef<HTMLElement | null>(null);
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const customPresetsRef = useRef<ScenePreset[]>(customPresets);
  customPresetsRef.current = customPresets;

  const showToast = useCallback((text: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.mood = activeMood;
  }, [activeMood]);

  useEffect(() => {
    if (!isZen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isZen]);

  const handleSelectPresetById = useCallback(
    (presetId: string) => {
      const target =
        CURATED_PRESETS.find((p) => p.id === presetId) ??
        customPresetsRef.current.find((p) => p.id === presetId);
      if (target) {
        setSurpriseLabel(null);
        applyPreset(target, true);
        setSceneSwitchSeq((n) => n + 1);
      }
    },
    [applyPreset]
  );

  const desktop = useDesktopBridge({
    onTogglePlay: togglePlay,
    onToggleMute: toggleMute,
    onSelectPreset: handleSelectPresetById,
  });

  const handleSleepComplete = useCallback(() => {
    if (isPlayingRef.current) {
      togglePlay();
    }
    showToast('助眠定时已结束 · 柔和静默，祝你好梦');
  }, [togglePlay, showToast]);

  const handlePomodoroPhaseComplete = useCallback(
    (completedPhase: PomodoroPhase) => {
      if (completedPhase === 'focus') {
        showToast('专注时段完成 · 稍作舒展小憩');
      } else {
        showToast('小憩结束 · 开启新一轮深度专注');
      }
    },
    [showToast]
  );

  const {
    timer,
    setMode,
    setSleepMinutes,
    setPomodoroDurations,
    toggleChime,
    startTimer,
    pauseTimer,
    resetTimer,
    skipPomodoroPhase,
  } = useTimer({
    onSleepFade: setFadeMultiplier,
    onSleepComplete: handleSleepComplete,
    onPomodoroPhaseComplete: handlePomodoroPhaseComplete,
  });

  const handleSurpriseMix = useCallback(() => {
    const result = applySurpriseMix();
    setSurpriseLabel(result.label);
    setSceneSwitchSeq((n) => n + 1);
    showToast(`随机灵感 · ${result.label}`);
  }, [applySurpriseMix, showToast]);

  const handleSelectPreset = useCallback(
    (preset: ScenePreset) => {
      setSurpriseLabel(null);
      applyPreset(preset, true);
      setSceneSwitchSeq((n) => n + 1);
    },
    [applyPreset]
  );

  const handleResetMix = useCallback(() => {
    setSurpriseLabel(null);
    resetMix();
    showToast('已归零全部音轨');
  }, [resetMix, showToast]);

  const handleSetPerformanceMode = useCallback(
    (mode: PerformanceMode) => {
      setPerformanceMode(mode);
      showToast(PERF_TOAST_TEXT[mode]);
    },
    [setPerformanceMode, showToast]
  );

  const handleToggleZen = useCallback(() => {
    setIsTimerOpen(false);
    setIsPresetModalOpen(false);
    setIsZen((prev) => !prev);
  }, []);

  const handleExitZen = useCallback(() => {
    setIsZen(false);
  }, []);

  const handleCloseTimer = useCallback(() => {
    setIsTimerOpen(false);
  }, []);

  const handleClosePresetModal = useCallback(() => {
    setIsPresetModalOpen(false);
  }, []);

  const handleFocusChannel = useCallback((id: SoundId) => {
    setIsConsoleCollapsed(false);
    setSelectedCategory('all');
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightedSoundId(null);
    window.requestAnimationFrame(() => {
      setHighlightedSoundId(id);
      consoleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedSoundId(null);
      highlightTimerRef.current = null;
    }, 1150);
  }, []);

  const handleQuickMuteChannel = useCallback(
    (id: SoundId, name: string) => {
      setSurpriseLabel(null);
      setSoundVolume(id, 0);
      showToast(`已静音 · ${name}`);
    },
    [setSoundVolume, showToast]
  );

  useKeyboardShortcuts({
    onTogglePlay: togglePlay,
    onToggleMute: toggleMute,
    onSurpriseMix: handleSurpriseMix,
    onToggleZen: handleToggleZen,
    onExitZen: handleExitZen,
    isZen,
  });

  const activePresetInfo = useMemo(() => {
    if (!activePresetId) return null;
    const curatedIdx = CURATED_PRESETS.findIndex((p) => p.id === activePresetId);
    if (curatedIdx >= 0) {
      return {
        preset: CURATED_PRESETS[curatedIdx],
        code: `SCENE ${String(curatedIdx + 1).padStart(2, '0')}`,
      };
    }
    const customIdx = customPresets.findIndex((p) => p.id === activePresetId);
    if (customIdx >= 0) {
      return {
        preset: customPresets[customIdx],
        code: `ARCHIVE ${String(customIdx + 1).padStart(2, '0')}`,
      };
    }
    return null;
  }, [activePresetId, customPresets]);

  const activeSoundsList = useMemo(
    () => SOUNDS.filter((s) => (volumes[s.id] ?? 0) > 0),
    [volumes]
  );

  const heroCode = activePresetInfo
    ? activePresetInfo.code
    : surpriseLabel
      ? 'IMPROVISED'
      : 'CUSTOM MIX';
  const heroTitle = activePresetInfo?.preset.name ?? surpriseLabel ?? '自由调制';
  const heroSubtitle =
    activePresetInfo?.preset.description ??
    (activeSoundsList.length > 0
      ? '由多轨声场实时合成，轻推下方推子以微调空间层次'
      : '点击播放键或选择上方场景，进入静谧声景');

  // Sync live playback & scene state back to Windows native tray menu
  const syncDesktopState = desktop.syncState;
  useEffect(() => {
    syncDesktopState({
      isPlaying,
      isMuted,
      sceneName: heroTitle,
      activePresetId,
    });
  }, [syncDesktopState, isPlaying, isMuted, heroTitle, activePresetId]);

  return (
    <div
      data-mood={activeMood}
      data-perf={performanceMode}
      data-hidden={desktop.isHidden ? 'true' : 'false'}
    >
      <AmbientCanvas
        mood={activeMood}
        volumes={volumes}
        warmth={warmth}
        isPlaying={isPlaying}
        isZen={isZen}
        quality={performanceMode}
        isBackgroundHidden={desktop.isHidden}
      />
      <div className={`stage-scrim-top${isZen ? ' is-zen-hidden' : ''}`} aria-hidden="true" />
      <div className={`stage-scrim-bottom${isZen ? ' is-zen-hidden' : ''}`} aria-hidden="true" />

      <div className={`stage-shell${isZen ? ' is-zen-hidden' : ''}`} aria-hidden={isZen}>
        {/* 1. Top Minimal Hairline Header / Frameless Desktop Titlebar */}
        <SceneBar
          curatedPresets={CURATED_PRESETS}
          customPresets={customPresets}
          activePresetId={activePresetId}
          timer={timer}
          isTimerOpen={isTimerOpen}
          performanceMode={performanceMode}
          desktop={desktop}
          onSelectPreset={handleSelectPreset}
          onDeleteCustomPreset={(id) => {
            deleteCustomPreset(id);
            showToast('已删除自定义场景');
          }}
          onSurpriseMix={handleSurpriseMix}
          onOpenPresetModal={() => {
            setIsTimerOpen(false);
            setIsPresetModalOpen(true);
          }}
          onToggleTimerPanel={() => {
            setIsPresetModalOpen(false);
            setIsTimerOpen((prev) => !prev);
          }}
          onEnterZen={() => {
            setIsTimerOpen(false);
            setIsPresetModalOpen(false);
            setIsZen(true);
          }}
          onSetPerformanceMode={handleSetPerformanceMode}
        />

        {/* 2. Open Breathing Atmospheric Hero Stage */}
        <main className={`hero-stage${isConsoleCollapsed ? ' is-expanded-view' : ''}`}>
          <div className="hero-editorial-block">
            <div className="hero-meta-line tabular-nums">
              <span className="hero-meta-vbar" aria-hidden="true" />
              <span>{heroCode}</span>
              <span className="hero-meta-rule" aria-hidden="true" />
              <span className={`hero-meta-state${isPlaying ? ' is-live' : ''}`}>
                {isPlaying ? 'PLAYING' : 'STANDBY'}
              </span>
              <span>· {activeSoundCount} CHANNELS</span>
            </div>

            <h2 className="hero-scene-title">{heroTitle}</h2>
            <p className="hero-scene-desc">{heroSubtitle}</p>

            <div className="hero-transport-row">
              {/* 56px Watchmaker 36-Tick Precision Transport Dial + Ambient Glow Pulse */}
              <div className={`watch-dial-wrap${isPlaying ? ' is-playing' : ''}`}>
                <span className="watch-dial-aura" aria-hidden="true" />
                <button
                  type="button"
                  className={`watch-dial-btn${isPlaying ? ' is-playing' : ''}`}
                  onClick={togglePlay}
                  aria-label={isPlaying ? '暂停播放 (Space)' : '开始播放 (Space)'}
                  title={isPlaying ? '暂停播放 (Space)' : '开始播放 (Space)'}
                >
                  <svg className="watch-dial-svg" viewBox="0 0 56 56" aria-hidden="true">
                    <g>
                      {DIAL_TICKS.map((t) => (
                        <line
                          key={t.i}
                          x1={t.x1}
                          y1={t.y1}
                          x2={t.x2}
                          y2={t.y2}
                          stroke={isPlaying ? '#DFBE8F' : '#F2EFE9'}
                          strokeOpacity={
                            isPlaying
                              ? t.isCardinal
                                ? 0.72
                                : 0.34
                              : t.isCardinal
                                ? 0.36
                                : 0.14
                          }
                          strokeWidth={t.isCardinal ? 1.05 : 0.75}
                        />
                      ))}
                    </g>

                    <circle
                      cx="28"
                      cy="28"
                      r="21.2"
                      fill="none"
                      stroke={isPlaying ? 'rgba(223, 190, 143, 0.55)' : 'rgba(242, 239, 233, 0.16)'}
                      strokeWidth="0.85"
                    />

                    <circle
                      className="watch-dial-sweep"
                      cx="28"
                      cy="28"
                      r="21.2"
                      fill="none"
                      stroke="#F4DCAC"
                      strokeWidth="1.25"
                      strokeLinecap="round"
                      strokeDasharray="24 110"
                    />
                  </svg>

                  <span className="watch-dial-glyph">
                    {isPlaying ? (
                      <Pause size={16} fill="currentColor" strokeWidth={1.5} />
                    ) : (
                      <Play size={16} fill="currentColor" strokeWidth={1.5} style={{ marginLeft: '2px' }} />
                    )}
                  </span>
                </button>
              </div>

              {/* Dual-layer silky 180px optical string oscilloscope */}
              <HorizonScope
                isPlaying={isPlaying}
                isMuted={isMuted}
                width={180}
                height={32}
                performanceMode={performanceMode}
                isBackgroundHidden={desktop.isHidden}
              />

              {/* Interactive Active Channel Pills (click to focus/scroll, hover × to mute) */}
              {activeSoundsList.length > 0 && (
                <div className="hero-active-readout" aria-label="活跃音轨一览">
                  {activeSoundsList.slice(0, 5).map((s) => (
                    <div key={s.id} className="hero-track-chip">
                      <button
                        type="button"
                        className="hero-track-focus"
                        onClick={() => handleFocusChannel(s.id)}
                        title={`定位并高亮 ${s.name} 推子通道`}
                      >
                        <span>{s.name}</span>
                        <span className="hero-track-num tabular-nums">
                          {Math.round(volumes[s.id])}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="hero-track-mute"
                        onClick={() => handleQuickMuteChannel(s.id, s.name)}
                        aria-label={`关闭 ${s.name}`}
                        title={`关闭 ${s.name}`}
                      >
                        <X size={10} strokeWidth={1.8} />
                      </button>
                    </div>
                  ))}
                  {activeSoundsList.length > 5 && (
                    <span className="hero-track-num tabular-nums">
                      +{activeSoundsList.length - 5}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </main>

        {/* 3. Bottom Jewel-Box 24-Channel Hi-Fi Studio Fader Console */}
        <section ref={consoleRef} className="hifi-console" aria-label="氛围调音控制台">
          <MasterBar
            sounds={SOUNDS}
            volumes={volumes}
            isPlaying={isPlaying}
            masterVolume={masterVolume}
            isMuted={isMuted}
            warmth={warmth}
            activeSoundCount={activeSoundCount}
            sceneName={heroTitle}
            selectedCategory={selectedCategory}
            onlyActive={onlyActive}
            isCollapsed={isConsoleCollapsed}
            performanceMode={performanceMode}
            isBackgroundHidden={desktop.isHidden}
            onSelectCategory={setSelectedCategory}
            onToggleOnlyActive={() => setOnlyActive((prev) => !prev)}
            onTogglePlay={togglePlay}
            onMasterVolumeChange={setMasterVolume}
            onToggleMute={toggleMute}
            onWarmthChange={setWarmth}
            onResetMix={handleResetMix}
            onToggleCollapse={() => setIsConsoleCollapsed((prev) => !prev)}
          />

          {!isConsoleCollapsed && (
            <SoundGrid
              sounds={SOUNDS}
              volumes={volumes}
              isPlaying={isPlaying}
              selectedCategory={selectedCategory}
              onlyActive={onlyActive}
              activeSoundCount={activeSoundCount}
              highlightedSoundId={highlightedSoundId}
              sceneSwitchSeq={sceneSwitchSeq}
              onSelectCategory={setSelectedCategory}
              onToggleOnlyActive={() => setOnlyActive((prev) => !prev)}
              onToggleSound={(id) => {
                setSurpriseLabel(null);
                toggleSound(id);
              }}
              onSetSoundVolume={(id, vol) => {
                setSurpriseLabel(null);
                setSoundVolume(id, vol);
              }}
              onLoadDefaultScene={() => {
                setOnlyActive(false);
                setSelectedCategory('all');
                setSurpriseLabel(null);
                applyPreset(CURATED_PRESETS[0], true);
                setSceneSwitchSeq((n) => n + 1);
              }}
            />
          )}
        </section>
      </div>

      <TimerPanel
        isOpen={isTimerOpen}
        timer={timer}
        onClose={handleCloseTimer}
        onSetMode={setMode}
        onSetSleepMinutes={setSleepMinutes}
        onSetPomodoroDurations={setPomodoroDurations}
        onToggleChime={toggleChime}
        onStart={startTimer}
        onPause={pauseTimer}
        onReset={resetTimer}
        onSkipPhase={skipPomodoroPhase}
      />

      <CustomPresetModal
        isOpen={isPresetModalOpen}
        sounds={SOUNDS}
        volumes={volumes}
        warmth={warmth}
        activeMood={activeMood}
        customPresets={customPresets}
        onClose={handleClosePresetModal}
        onSavePreset={(name: string, description: string, mood: ThemeMood) => {
          saveCustomPreset({ name, description, mood, emoji: '·' });
          showToast(`已保存场景「${name}」`);
        }}
        onApplyPreset={handleSelectPreset}
        onDeletePreset={(id) => {
          deleteCustomPreset(id);
          showToast('已删除自定义场景');
        }}
        onExportJson={exportCustomPresets}
        onImportJson={(raw) => {
          const res = importCustomPresets(raw);
          if (!res.error) {
            showToast(`成功导入 ${res.imported} 个自定义场景`);
          }
          return { importedCount: res.imported, error: res.error };
        }}
      />

      <ZenOverlay
        isOpen={isZen}
        sceneCode={heroCode}
        sceneName={heroTitle}
        sounds={SOUNDS}
        volumes={volumes}
        isPlaying={isPlaying}
        masterVolume={masterVolume}
        isMuted={isMuted}
        timer={timer}
        performanceMode={performanceMode}
        isBackgroundHidden={desktop.isHidden}
        desktop={desktop}
        onExit={handleExitZen}
        onTogglePlay={togglePlay}
        onToggleMute={toggleMute}
        onMasterVolumeChange={setMasterVolume}
        onSurpriseMix={handleSurpriseMix}
      />

      {toast && (
        <div className="toast-container" role="status" aria-live="polite">
          <div key={toast.id} className="toast-pill">
            <span className="toast-dot" aria-hidden="true" />
            <span>{toast.text}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
