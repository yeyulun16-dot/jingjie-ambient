import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Pause, Play } from 'lucide-react';
import { audioEngine } from '../audio';
import type { MixVolumes, PerformanceMode, SoundId, SoundMeta } from '../types/mixer';
import type { Plan } from '../utils/workspace';
import { HorizonScope } from './MasterBar';
import { androidLayout } from './AndroidControls';
import { rhythm } from './Plans';

interface HardwareDeckProps {
  sounds: SoundMeta[];
  volumes: MixVolumes;
  warmth: number;
  masterVolume: number;
  isPlaying: boolean;
  isMuted: boolean;
  activeSoundCount: number;
  heroCode: string;
  heroTitle: string;
  heroSubtitle: string;
  evolutionEnabled: boolean;
  evolutionStage: string;
  plans: Plan[];
  performanceMode: PerformanceMode;
  isBackgroundHidden: boolean;
  isConsoleCollapsed: boolean;
  onTogglePlay: () => void;
  onToggleEvolution: () => void;
  onFocusChannel: (id: SoundId) => void;
  onToggleChannel: (id: SoundId) => void;
  onLaunchPlan: (plan: Plan) => void;
}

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

// Authentic curved VU scale markings (-44 deg to +44 deg around pivot 130, 168)
const VU_CX = 130;
const VU_CY = 168;
const VU_R = 114;

interface VuMark {
  deg: number;
  label?: string;
  red?: boolean;
  major: boolean;
}

const VU_MARKS: VuMark[] = [
  { deg: -44, label: '-20', major: true },
  { deg: -34, major: false },
  { deg: -25, label: '-10', major: true },
  { deg: -18, major: false },
  { deg: -12, label: '-7', major: true },
  { deg: -6, major: false },
  { deg: -1, label: '-5', major: true },
  { deg: 5, major: false },
  { deg: 10, label: '-3', major: true },
  { deg: 16, major: false },
  { deg: 22, label: '0', major: true },
  { deg: 29, label: '+1', red: true, major: true },
  { deg: 36.5, label: '+2', red: true, major: true },
  { deg: 44, label: '+3', red: true, major: true },
];

// 24 precision perimeter knurl teeth for the Evolution Capstan Flywheel
const FLYWHEEL_TEETH = Array.from({ length: 24 }, (_, idx) => {
  const rad = (idx * 15 * Math.PI) / 180;
  return {
    idx,
    x1: 34 + Math.cos(rad) * 28.5,
    y1: 34 + Math.sin(rad) * 28.5,
    x2: 34 + Math.cos(rad) * 31.2,
    y2: 34 + Math.sin(rad) * 31.2,
  };
});

function polarPoint(cx: number, cy: number, r: number, degFromTop: number) {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + Math.cos(rad) * r,
    y: cy + Math.sin(rad) * r,
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const s = polarPoint(cx, cy, r, startDeg);
  const e = polarPoint(cx, cy, r, endDeg);
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 0 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

const SAFE_ARC_D = describeArc(VU_CX, VU_CY, VU_R, -44, 22);
const RED_ARC_D = describeArc(VU_CX, VU_CY, VU_R, 22, 44);

function getToneWord(warmth: number): string {
  if (warmth <= 32) return '醇厚';
  if (warmth <= 58) return '温润';
  if (warmth <= 78) return '均衡';
  return '通透';
}

function getFilamentStyle(warmth: number): { color: string; glow: string } {
  if (warmth <= 32) {
    return { color: '#E88E40', glow: 'rgba(232, 142, 64, 0.55)' };
  }
  if (warmth <= 58) {
    return { color: '#ECC17E', glow: 'rgba(236, 193, 126, 0.52)' };
  }
  if (warmth <= 78) {
    return { color: '#F3DFB8', glow: 'rgba(243, 223, 184, 0.45)' };
  }
  return { color: '#E2ECF6', glow: 'rgba(206, 226, 248, 0.48)' };
}

export const HardwareDeck: React.FC<HardwareDeckProps> = ({
  sounds,
  volumes,
  warmth,
  masterVolume,
  isPlaying,
  isMuted,
  activeSoundCount,
  heroCode,
  heroTitle,
  heroSubtitle,
  evolutionEnabled,
  evolutionStage,
  plans,
  performanceMode,
  isBackgroundHidden,
  isConsoleCollapsed,
  onTogglePlay,
  onToggleEvolution,
  onFocusChannel,
  onToggleChannel,
  onLaunchPlan,
}) => {
  const [mobilePanel, setMobilePanel] = useState<'vu' | 'matrix'>('vu');
  const needleLRef = useRef<SVGGElement | null>(null);
  const needleRRef = useRef<SVGGElement | null>(null);
  const peakLRef = useRef<HTMLSpanElement | null>(null);
  const peakRRef = useRef<HTMLSpanElement | null>(null);

  const isPlayingRef = useRef(isPlaying);
  const isMutedRef = useRef(isMuted);
  const masterRef = useRef(masterVolume);
  const activeCountRef = useRef(activeSoundCount);
  const physicsRef = useRef({
    angleL: -44,
    velL: 0,
    angleR: -44,
    velR: 0,
  });

  isPlayingRef.current = isPlaying;
  isMutedRef.current = isMuted;
  masterRef.current = masterVolume;
  activeCountRef.current = activeSoundCount;

  const applyNeedleAngles = (degL: number, degR: number) => {
    const clampedL = Math.max(-44.5, Math.min(44.5, degL));
    const clampedR = Math.max(-44.5, Math.min(44.5, degR));
    needleLRef.current?.setAttribute(
      'transform',
      `rotate(${clampedL.toFixed(2)} ${VU_CX} ${VU_CY})`
    );
    needleRRef.current?.setAttribute(
      'transform',
      `rotate(${clampedR.toFixed(2)} ${VU_CX} ${VU_CY})`
    );
    if (peakLRef.current) {
      peakLRef.current.dataset.peak = clampedL >= 21 ? 'true' : 'false';
    }
    if (peakRRef.current) {
      peakRRef.current.dataset.peak = clampedR >= 21 ? 'true' : 'false';
    }
  };

  // Static performance mode: steady nominal deflection with ZERO continuous RAF
  useEffect(() => {
    if (performanceMode !== 'static') return;
    const audible = isPlaying && !isMuted && activeSoundCount > 0;
    const steadyDeg = audible
      ? -44 + Math.min(0.74, (masterVolume / 100) * 0.68) * 88
      : -44;
    const rightDeg = audible ? steadyDeg - 2.2 : -44;
    physicsRef.current = { angleL: steadyDeg, velL: 0, angleR: rightDeg, velR: 0 };
    applyNeedleAngles(steadyDeg, rightDeg);
  }, [performanceMode, isPlaying, isMuted, activeSoundCount, masterVolume]);

  // Continuous Ballistic Spring-Damper VU Needle Physics Loop (eco / smooth)
  // Never torn down on masterVolume/isPlaying edits so needles glide with real inertia.
  useEffect(() => {
    if (performanceMode === 'static') return;

    const freqBuf = new Uint8Array(128);
    let animId = 0;
    let lastTickMs = 0;
    let lastDrawMs = 0;

    const stopLoop = () => {
      if (animId !== 0) {
        window.cancelAnimationFrame(animId);
        animId = 0;
      }
    };

    const isHiddenNow = () => document.hidden || isBackgroundHidden;

    const stiffness = 108;
    const damping = 14.2;

    const step = (now: number) => {
      if (isHiddenNow()) {
        animId = 0;
        return;
      }

      const phys = physicsRef.current;
      const active = isPlayingRef.current && !isMutedRef.current && activeCountRef.current > 0;
      const settled =
        !active &&
        Math.abs(phys.angleL + 44) < 0.08 &&
        Math.abs(phys.angleR + 44) < 0.08 &&
        Math.abs(phys.velL) < 0.05 &&
        Math.abs(phys.velR) < 0.05;

      const targetFps =
        performanceMode === 'eco'
          ? active
            ? 30
            : settled
              ? 4
              : 18
          : active
            ? 60
            : settled
              ? 8
              : 30;
      const minInterval = 1000 / targetFps;

      if (lastDrawMs === 0 || now - lastDrawMs >= minInterval) {
        const dt = lastTickMs === 0 ? 0.016 : Math.min(0.04, Math.max(0.004, (now - lastTickMs) / 1000));
        lastTickMs = now;
        lastDrawMs = now;

        let targetDegL = -44;
        let targetDegR = -44;

        if (active) {
          const data = audioEngine.getAnalyserData(freqBuf);
          let lowSum = 0;
          let highSum = 0;
          for (let i = 1; i <= 22 && i < data.length; i++) {
            lowSum += data[i];
          }
          for (let i = 10; i <= 48 && i < data.length; i++) {
            highSum += data[i];
          }
          const rawL = lowSum / (22 * 255);
          const rawR = highSum / (39 * 255);

          // Logarithmic VU scaling with subtle stereo breathing variance
          const gainScale = 0.35 + (masterRef.current / 100) * 0.65;
          const microL = Math.sin(now * 0.0023) * 0.024 + Math.cos(now * 0.0051) * 0.014;
          const microR = Math.cos(now * 0.0019 + 1.1) * 0.026 + Math.sin(now * 0.0047) * 0.014;

          const normL = Math.max(
            0,
            Math.min(1, (Math.log1p(rawL * 9.5) / Math.log1p(9.5)) * 0.92 * gainScale + 0.14 * gainScale + microL)
          );
          const normR = Math.max(
            0,
            Math.min(1, (Math.log1p(rawR * 10.5) / Math.log1p(10.5)) * 0.92 * gainScale + 0.12 * gainScale + microR)
          );

          targetDegL = -44 + normL * 86;
          targetDegR = -44 + normR * 86;
        }

        const accL = (targetDegL - phys.angleL) * stiffness - phys.velL * damping;
        phys.velL += accL * dt;
        phys.angleL += phys.velL * dt;

        const accR = (targetDegR - phys.angleR) * stiffness - phys.velR * damping;
        phys.velR += accR * dt;
        phys.angleR += phys.velR * dt;

        if (phys.angleL < -44.2) {
          phys.angleL = -44.2;
          if (phys.velL < 0) phys.velL *= -0.15;
        }
        if (phys.angleR < -44.2) {
          phys.angleR = -44.2;
          if (phys.velR < 0) phys.velR *= -0.15;
        }

        applyNeedleAngles(phys.angleL, phys.angleR);
      }

      animId = window.requestAnimationFrame(step);
    };

    const startLoop = () => {
      if (isHiddenNow() || animId !== 0) return;
      lastTickMs = 0;
      lastDrawMs = 0;
      animId = window.requestAnimationFrame(step);
    };

    const onVisibilityChange = () => {
      if (isHiddenNow()) stopLoop();
      else startLoop();
    };

    if (!isHiddenNow()) startLoop();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [performanceMode, isBackgroundHidden]);

  const filament = getFilamentStyle(warmth);
  const roundedWarmth = Math.round(warmth);
  const flywheelSpinning =
    evolutionEnabled &&
    isPlaying &&
    activeSoundCount > 0 &&
    performanceMode !== 'static' &&
    !isBackgroundHidden;

  const renderVuMeter = (
    channelLabel: string,
    needleRef: React.RefObject<SVGGElement>,
    peakRef: React.RefObject<HTMLSpanElement>
  ) => (
    <div className={`vu-housing${isPlaying && !isMuted && activeSoundCount > 0 ? ' is-lit' : ''}`}>
      <div className="vu-bezel-top">
        <span className="vu-ch-code">{channelLabel}</span>
        <span className="vu-peak-indicator">
          <span className="vu-peak-label">PEAK</span>
          <span ref={peakRef} className="vu-peak-led" data-peak="false" aria-hidden="true" />
        </span>
      </div>

      <div className="vu-glass-window">
        <svg className="vu-svg" viewBox="18 12 224 188" aria-hidden="true">
          {/* Main curved dB scale arcs */}
          <path d={SAFE_ARC_D} fill="none" stroke="rgba(226, 214, 194, 0.42)" strokeWidth="1.2" />
          <path d={RED_ARC_D} fill="none" stroke="#C95B4B" strokeWidth="1.8" />
          <path d={describeArc(VU_CX, VU_CY, VU_R - 8, -44, 44)}
            fill="none" stroke="#dfbe8f" opacity=".55" strokeDasharray="0.8 2.9" strokeWidth="2.5" />

          {/* Scale ticks and etched labels */}
          {VU_MARKS.map((m) => {
            const pOuter = polarPoint(VU_CX, VU_CY, VU_R + (m.major ? 6 : 3.5), m.deg);
            const pInner = polarPoint(VU_CX, VU_CY, VU_R - (m.major ? 2.5 : 1), m.deg);
            const pText = polarPoint(VU_CX, VU_CY, VU_R + 17, m.deg);
            return (
              <g key={m.deg}>
                <line
                  x1={pInner.x}
                  y1={pInner.y}
                  x2={pOuter.x}
                  y2={pOuter.y}
                  stroke={m.red ? '#D46655' : 'rgba(232, 222, 204, 0.7)'}
                  strokeWidth={m.major ? 1.15 : 0.7}
                />
                {m.label && (
                  <text
                    x={pText.x}
                    y={pText.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={m.red ? '#D96D5C' : 'rgba(232, 222, 204, 0.78)'}
                    fontSize="9.5"
                    fontFamily="var(--font-mono)"
                  >
                    {m.label}
                  </text>
                )}
              </g>
            );
          })}

          {/* Dial Face Legend */}
          <text
            x="130"
            y="95"
            textAnchor="middle"
            fill="rgba(242, 232, 214, 0.85)"
            fontSize="15"
            fontFamily="var(--font-serif)"
            letterSpacing="3"
          >
            VU
          </text>
          <text
            x="130"
            y="110"
            textAnchor="middle"
            fill="rgba(223, 190, 143, 0.7)"
            fontSize="7"
            fontFamily="var(--font-mono)"
            letterSpacing="1.8"
          >
            dB · BALLISTIC
          </text>

          {/* Spring-Damped Ballistic Physical Needle */}
          <g ref={needleRef} transform={`rotate(-44 ${VU_CX} ${VU_CY})`}>
            {/* Subtle cast shadow on dial */}
            <line
              x1={VU_CX + 2}
              y1={VU_CY}
              x2={VU_CX + 2}
              y2={VU_CY - VU_R - 7}
              stroke="rgba(0, 0, 0, 0.55)"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            {/* Brushed brass-tipped physical needle */}
            <line
              x1={VU_CX}
              y1={VU_CY}
              x2={VU_CX}
              y2={VU_CY - VU_R - 8}
              stroke="#E9CE9D"
              strokeWidth="1.45"
              strokeLinecap="round"
            />
          </g>

          {/* Machined Pivot Cap Cover */}
          <g transform={`translate(${VU_CX} ${VU_CY})`}>
            <circle cy="2" r="18" fill="#090909" />
            <circle r="17" fill="#171819" stroke="#635744" strokeWidth=".8" />
            <circle r="14" fill="#242326" stroke="#0d0e10" strokeWidth="2" />
            <circle r="12" fill="none" stroke="#b99b71" strokeDasharray=".6 2.54" opacity=".65" />
            <circle r="6" fill="#927752" stroke="#cfb189" strokeWidth=".8" />
            <path d="M -4 2 L 4 -2" stroke="#211c16" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        </svg>
      </div>
    </div>
  );

  return (
    <main className={`hardware-stage${isConsoleCollapsed ? ' is-expanded-view' : ''}`} aria-label="声学器物仪表台">
      <div className="hardware-deck-slab" data-panel={mobilePanel}>
        {androidLayout && (
          <div className="hw-panel-switch" role="group" aria-label="器物视图">
            <button type="button" aria-pressed={mobilePanel === 'vu'} onClick={() => setMobilePanel('vu')}>双表盘</button>
            <button type="button" aria-pressed={mobilePanel === 'matrix'} onClick={() => setMobilePanel('matrix')}>24 通道</button>
          </div>
        )}
        {/* LEFT BAY: Dual Ballistic Stereo Analog VU Meters */}
        <div className="hw-vu-bay" aria-label="双声道模拟 VU 电平表">
          {renderVuMeter('CH 1 · LEFT', needleLRef, peakLRef)}
          {renderVuMeter('CH 2 · RIGHT', needleRRef, peakRRef)}
        </div>

        {/* RIGHT BAY: Scene Nameplate, Watchmaker Transport, Evolution Flywheel & 24-LED Matrix */}
        <div className="hw-telemetry-bay">
          {/* Upper Module: Nameplate + Transport + Mechanical Flywheel */}
          <div className="hw-upper-row">
            <div className="hw-nameplate">
              <div className="hw-plaque-meta tabular-nums">
                <span className="hero-meta-vbar" aria-hidden="true" />
                <span>{heroCode}</span>
                <span className="hero-meta-rule" aria-hidden="true" />
                <span className={`hero-meta-state${isPlaying ? ' is-live' : ''}`}>
                  {isPlaying ? 'LIVE' : 'STANDBY'}
                </span>
                <span>· {activeSoundCount} CH</span>
              </div>

              <h2 className="hw-scene-title">{heroTitle}</h2>
              <p className="hw-scene-sub">{heroSubtitle}</p>

              <div className="hw-transport-inline">
                <div className={`watch-dial-wrap${isPlaying ? ' is-playing' : ''}`}>
                  <span className="watch-dial-aura" aria-hidden="true" />
                  <button
                    type="button"
                    className={`watch-dial-btn${isPlaying ? ' is-playing' : ''}`}
                    onClick={onTogglePlay}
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

                <HorizonScope
                  isPlaying={isPlaying}
                  isMuted={isMuted}
                  width={136}
                  height={28}
                  performanceMode={performanceMode}
                  isBackgroundHidden={isBackgroundHidden}
                />
              </div>
            </div>

            {/* Mechanical Evolution Capstan Flywheel */}
            <div className="hw-flywheel-module">
              <div className="hw-module-label">
                <span>EVOLUTION</span>
                <span className={`hw-stage-badge${evolutionEnabled && isPlaying ? ' is-live' : ''}`}>
                  {evolutionEnabled ? (isPlaying && activeSoundCount > 0 ? evolutionStage : '待播放') : '待命'}
                </span>
              </div>

              <div className="hw-flywheel-body">
                <div className={`hw-capstan-ring${flywheelSpinning ? ' is-spinning' : ''}`} aria-hidden="true">
                  <svg viewBox="0 0 68 68" className="hw-capstan-svg">
                    <defs>
                      <radialGradient id="capstanMetal" cx="42%" cy="32%" r="68%">
                        <stop offset="0%" stopColor="#3B3E47" />
                        <stop offset="55%" stopColor="#202229" />
                        <stop offset="100%" stopColor="#121419" />
                      </radialGradient>
                    </defs>
                    {/* Perimeter machined knurl teeth */}
                    {FLYWHEEL_TEETH.map((t) => (
                      <line
                        key={t.idx}
                        x1={t.x1}
                        y1={t.y1}
                        x2={t.x2}
                        y2={t.y2}
                        stroke={evolutionEnabled ? 'rgba(223, 190, 143, 0.45)' : 'rgba(255, 255, 255, 0.16)'}
                        strokeWidth="1"
                      />
                    ))}
                    <circle
                      cx="34"
                      cy="34"
                      r="27.5"
                      fill="url(#capstanMetal)"
                      stroke={evolutionEnabled ? 'rgba(223, 190, 143, 0.55)' : 'rgba(255, 255, 255, 0.14)'}
                      strokeWidth="0.9"
                    />
                    <circle
                      cx="34"
                      cy="34"
                      r="23"
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.08)"
                      strokeWidth="0.7"
                    />
                    {/* 3 Precision Machined Weight-Reduction Cutouts */}
                    {[0, 120, 240].map((deg) => {
                      const pos = polarPoint(34, 34, 14.5, deg);
                      return (
                        <circle
                          key={deg}
                          cx={pos.x}
                          cy={pos.y}
                          r="5.2"
                          fill="#0B0C0F"
                          stroke="rgba(255, 255, 255, 0.12)"
                          strokeWidth="0.7"
                        />
                      );
                    })}
                    {/* Center Brass Spindle Screw */}
                    <circle cx="34" cy="34" r="5.5" fill="#2A2D35" stroke="#DFBE8F" strokeOpacity="0.65" strokeWidth="0.85" />
                    <line x1="30.5" y1="34" x2="37.5" y2="34" stroke="#0B0C0F" strokeWidth="1.2" />
                  </svg>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={evolutionEnabled}
                  aria-label="动态声景演化"
                  className={`hw-lever-toggle${evolutionEnabled ? ' is-on' : ''}`}
                  onClick={onToggleEvolution}
                  title="开启后已启用音轨随时间自然起伏呼吸，推子保持原位"
                >
                  <span className="hw-lever-track" aria-hidden="true">
                    <span className="hw-lever-knob" />
                  </span>
                  <span className="hw-lever-label">
                    <AudioLines size={12} strokeWidth={1.5} />
                    <span>声景演化</span>
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Lower Module: 24-Channel Recessed Pin-Matrix LED Grid + Warmth Filament Aperture */}
          <div className="hw-lower-row">
            <div className="hw-matrix-module">
              <div className="hw-module-label">
                <span>24-CH MATRIX</span>
                <span className="hw-matrix-hint">{androidLayout ? '轻触编号定位音轨' : '点击定位 · 右键开关'}</span>
              </div>
              <div className="hw-led-matrix" role="group" aria-label="24 通道状态矩阵">
                {sounds.map((s, idx) => {
                  const vol = Math.round(volumes[s.id] ?? 0);
                  const active = vol > 0;
                  const audible = active && isPlaying && !isMuted;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`hw-matrix-cell${active ? ' is-active' : ''}${audible ? ' is-audible' : ''}`}
                      onClick={(e) => {
                        if (e.shiftKey) {
                          onToggleChannel(s.id);
                        } else {
                          onFocusChannel(s.id);
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onToggleChannel(s.id);
                      }}
                      title={`${String(idx + 1).padStart(2, '0')} ${s.name}${active ? ` (${vol}%)` : ' (关闭)'} · 左键定位 / 右键或 Shift+点击开关`}
                      aria-label={`${s.name}，${active ? `已开启 ${vol}%` : '已关闭'}`}
                    >
                      <span className="hw-cell-dot" aria-hidden="true" />
                      <span className="hw-cell-num tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tube Filament Warmth Aperture + Quick Etched Plans */}
            <div className="hw-bias-module">
              <div className="hw-module-label">
                <span>BIAS · WARMTH</span>
                <span className="tabular-nums" style={{ color: 'var(--brass)' }}>
                  {getToneWord(roundedWarmth)} {roundedWarmth}
                </span>
              </div>

              <div className="hw-tube-window" aria-hidden="true">
                <div
                  className="hw-tube-glow"
                  style={{
                    background: `radial-gradient(ellipse at 50% 50%, ${filament.glow} 0%, transparent 72%)`,
                    opacity: isPlaying ? 0.92 : 0.42,
                  }}
                />
                <div className="hw-tube-cathode-left" />
                <div
                  className="hw-tube-filament"
                  style={{
                    background: filament.color,
                    boxShadow: `0 0 10px ${filament.glow}`,
                    opacity: isPlaying ? 0.95 : 0.5,
                  }}
                />
                <div className="hw-tube-cathode-right" />
              </div>

              {plans.length > 0 && (
                <div className="hw-plans-strip" aria-label="快捷方案">
                  {plans.slice(0, 3).map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      className="hw-plan-plaque"
                      onClick={() => onLaunchPlan(p)}
                      title={`${p.name} · ${p.scene} · ${rhythm(p)}`}
                      aria-label={`启动方案 ${p.name}`}
                    >
                      <Play size={9} fill="currentColor" />
                      <span>{p.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
};
