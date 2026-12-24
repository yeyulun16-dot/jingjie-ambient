import React, { useRef, useState } from 'react';
import { ImagePlus, Power, RotateCcw } from 'lucide-react';
import type { PerformanceMode, VisualStageMode } from '../types/mixer';
import type { DesktopBridgeApi } from '../hooks/useDesktopBridge';
import { compressImageFileToDataUrl } from './visualPrefs';

interface SettingsPopoverProps {
  performanceMode: PerformanceMode;
  visualMode: VisualStageMode;
  customPhotoUrl: string | null;
  onSelectPerformanceMode: (mode: PerformanceMode) => void;
  onSetCustomPhoto: (dataUrl: string | null) => boolean;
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
  visualMode,
  customPhotoUrl,
  onSelectPerformanceMode,
  onSetCustomPhoto,
  desktop,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeOption =
    PERF_OPTIONS.find((item) => item.id === performanceMode) ?? PERF_OPTIONS[1];

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setPhotoMsg(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      const saved = onSetCustomPhoto(dataUrl);
      if (!saved) {
        setPhotoMsg({ type: 'err', text: '图片较大，超出本地存储空间限制，请换一张较小的照片。' });
      } else {
        setPhotoMsg({
          type: 'ok',
          text: visualMode === 'hardware' ? '已载入自定义底片（切至「实景」查看）' : '已切换为自定义实景底片',
        });
      }
    } catch (err) {
      setPhotoMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '导入照片失败，请重试。',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleResetPhoto = () => {
    onSetCustomPhoto(null);
    setPhotoMsg({ type: 'ok', text: '已恢复默认实景摄影底片' });
  };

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

      {/* Custom Window Backdrop Photo */}
      <div className="shortcuts-divider" />
      <div className="settings-section">
        <div className="settings-row">
          <div className="settings-row-text">
            <span className="settings-label" style={{ marginBottom: 0 }}>
              自定义实景底片
            </span>
            <span className="settings-sub">
              {customPhotoUrl ? '已启用本地照片 · 自动适配雨滴折射' : '可导入个人窗景摄影（JPG / PNG / WebP）'}
            </span>
          </div>
        </div>
        <div className="settings-photo-actions">
          <button
            type="button"
            className="settings-photo-btn"
            disabled={photoBusy}
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus size={12.5} strokeWidth={1.5} />
            <span>{photoBusy ? '处理中...' : customPhotoUrl ? '更换本地照片' : '导入本地照片'}</span>
          </button>
          {customPhotoUrl && (
            <button
              type="button"
              className="settings-photo-btn is-subtle"
              onClick={handleResetPhoto}
              title="清除自定义底片并恢复内置暗房摄影"
            >
              <RotateCcw size={12} strokeWidth={1.5} />
              <span>恢复默认摄影</span>
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            style={{ display: 'none' }}
            onChange={(e) => {
              void handlePhotoSelect(e);
            }}
          />
        </div>
        {photoMsg && (
          <p className={`settings-photo-feedback${photoMsg.type === 'err' ? ' is-error' : ''}`} role="status">
            {photoMsg.text}
          </p>
        )}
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

            {(['snap', 'fade'] as const).map((key) => {
              const enabled = desktop.miniOptions[key];
              const title = key === 'snap' ? '悬浮窗贴边' : '闲置自动透明';
              return (
                <div className="settings-row" key={key}>
                  <div className="settings-row-text">
                    <span className="settings-label">{title}</span>
                    <span className="settings-sub">
                      {key === 'snap' ? '拖近屏幕边缘后松手吸附' : '移开 3 秒后淡化，靠近恢复'}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label={title}
                    aria-checked={enabled}
                    className={`arch-toggle-btn${enabled ? ' is-on' : ''}`}
                    onClick={() => desktop.setMiniOption(key, !enabled)}
                  >
                    <span className="arch-check-dot" aria-hidden="true" />
                    <span>{enabled ? '已开启' : '已关闭'}</span>
                  </button>
                </div>
              );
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
