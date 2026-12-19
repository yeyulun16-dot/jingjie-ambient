import React from 'react';
import { Power } from 'lucide-react';
import type { PerformanceMode } from '../types/mixer';
import type { DesktopBridgeApi } from '../hooks/useDesktopBridge';

interface SettingsPopoverProps {
  performanceMode: PerformanceMode;
  onSelectPerformanceMode: (mode: PerformanceMode) => void;
  desktop: DesktopBridgeApi;
}

const PERF_OPTIONS: {
  id: PerformanceMode;
  label: string;
  desc: string;
}[] = [
  {
    id: 'static',
    label: '极简静态',
    desc: '0% 连续 GPU，仅切景刷新单帧艺术底图',
  },
  {
    id: 'eco',
    label: '均衡省电',
    desc: '默认 30fps · 精细省电采样，功耗降低 60%+',
  },
  {
    id: 'smooth',
    label: '极致流畅',
    desc: '60fps 全帧率光学动效，呈现最佳画质细节',
  },
];

export const SettingsPopover: React.FC<SettingsPopoverProps> = ({
  performanceMode,
  onSelectPerformanceMode,
  desktop,
}) => {
  const activeOption =
    PERF_OPTIONS.find((item) => item.id === performanceMode) ?? PERF_OPTIONS[1];

  return (
    <div className="settings-popover" role="dialog" aria-label="性能与桌面设置">
      <div className="shortcuts-head-bar">
        <p className="shortcuts-heading">PREFERENCES</p>
        <span className="shortcuts-subtag">性能与设置</span>
      </div>

      {/* Rendering Performance Selector */}
      <div className="settings-section">
        <span className="settings-label">画面渲染性能</span>
        <div className="perf-segmented" role="radiogroup" aria-label="画面渲染性能模式">
          {PERF_OPTIONS.map((opt) => {
            const isActive = performanceMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                className={`perf-seg-btn${isActive ? ' is-active' : ''}`}
                onClick={() => onSelectPerformanceMode(opt.id)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <p className="settings-desc">{activeOption.desc}</p>
        <p className="settings-note">
          最小化到托盘或切至后台时自动暂停画面渲染，零 GPU 占用。
        </p>
      </div>

      {/* Native Windows Desktop Host Controls */}
      {desktop.isDesktop && (
        <>
          <div className="shortcuts-divider" />
          <div className="settings-section">
            <div className="settings-row">
              <div className="settings-row-text">
                <span className="settings-label" style={{ marginBottom: 0 }}>
                  开机自动启动
                </span>
                <span className="settings-sub">登录 Windows 时静默驻留托盘</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={desktop.autoStart}
                className={`arch-toggle-btn${desktop.autoStart ? ' is-on' : ''}`}
                onClick={() => desktop.setAutoStart(!desktop.autoStart)}
                aria-label="切换开机自动启动"
              >
                <span className="arch-check-dot" aria-hidden="true" />
                <span>{desktop.autoStart ? '已开启' : '已关闭'}</span>
              </button>
            </div>

            {(['snap', 'fade'] as const).map(key => {
              const enabled = desktop.miniOptions[key];
              const title = key === 'snap' ? '悬浮窗贴边' : '闲置自动透明';
              return <div className="settings-row" key={key}>
                <div className="settings-row-text">
                  <span className="settings-label">{title}</span>
                  <span className="settings-sub">{key === 'snap' ? '拖近屏幕边缘后松手吸附' : '移开 3 秒后淡化，靠近恢复'}</span>
                </div>
                <button type="button" role="switch" aria-label={title} aria-checked={enabled}
                  className={'arch-toggle-btn' + (enabled ? ' is-on' : '')}
                  onClick={() => desktop.setMiniOption(key, !enabled)}>
                  <span className="arch-check-dot" />{enabled ? '已开启' : '已关闭'}
                </button>
              </div>;
            })}
            <div className="settings-hotkeys-block">
              <span className="settings-label">全局快捷键（后台随时生效）</span>
              <ul className="shortcuts-list">
                <li className="shortcuts-row">
                  <span>播放 / 暂停</span>
                  <kbd className="kbd-cap">{desktop.hotkey || 'Ctrl+Alt+Space'}</kbd>
                </li>
                <li className="shortcuts-row">
                  <span>全局静音</span>
                  <kbd className="kbd-cap">Ctrl+Alt+M</kbd>
                </li>
              </ul>
            </div>

            <button
              type="button"
              className="settings-quit-btn"
              onClick={desktop.quitApp}
            >
              <Power size={12} strokeWidth={1.6} />
              <span>彻底退出静界</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
