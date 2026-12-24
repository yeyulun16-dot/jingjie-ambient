import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MixVolumes, ScenePreset, SoundMeta, ThemeMood } from '../types/mixer';

interface CustomPresetModalProps {
  backup: React.ReactNode;
  isOpen: boolean;
  sounds: SoundMeta[];
  volumes: MixVolumes;
  warmth: number;
  activeMood: ThemeMood;
  customPresets: ScenePreset[];
  onClose: () => void;
  onSavePreset: (name: string, description: string, mood: ThemeMood) => void;
  onApplyPreset: (preset: ScenePreset) => void;
  onDeletePreset: (id: string) => void;
  onExportJson: () => string;
  onImportJson: (raw: string) => { importedCount: number; error?: string };
}

const MOOD_SWATCHES: { id: ThemeMood; label: string; color: string }[] = [
  { id: 'rainy', label: '雨夜墨蓝', color: '#4B6278' },
  { id: 'fireside', label: '壁炉琥珀', color: '#B97848' },
  { id: 'ocean', label: '潮汐银灰', color: '#5E7A8A' },
  { id: 'cafe', label: '咖啡焦糖', color: '#9F734C' },
  { id: 'forest', label: '松林深苔', color: '#4C6B5E' },
  { id: 'summer', label: '夏夜墨绿', color: '#3F6258' },
  { id: 'cosmos', label: '星夜玄黑', color: '#5C5A70' },
];

const MOOD_COLOR_MAP: Record<ThemeMood, string> = {
  rainy: '#4B6278',
  fireside: '#B97848',
  ocean: '#5E7A8A',
  cafe: '#9F734C',
  forest: '#4C6B5E',
  summer: '#3F6258',
  cosmos: '#5C5A70',
  custom: '#8E8577',
};

export const CustomPresetModal: React.FC<CustomPresetModalProps> = ({
  backup,
  isOpen,
  sounds,
  volumes,
  warmth,
  activeMood,
  customPresets,
  onClose,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
  onExportJson,
  onImportJson,
}) => {
  const [tab, setTab] = useState<'save' | 'manage' | 'backup'>('save');
  const [name, setName] = useState('');
  const [selectedMood, setSelectedMood] = useState<ThemeMood>(
    activeMood === 'custom' ? 'rainy' : activeMood
  );
  const [description, setDescription] = useState('');
  const [importText, setImportText] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset modal transient feedback ONLY when opening/closing the modal (never on parent re-renders)
  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    setCopied(false);
    setSelectedMood(activeMood === 'custom' ? 'rainy' : activeMood);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeSounds = sounds.filter((s) => (volumes[s.id] ?? 0) > 0);

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', text: '请先为这个氛围场景起一个名字。' });
      return;
    }
    if (activeSounds.length === 0) {
      setFeedback({ type: 'error', text: '当前没有开启任何音轨，请先调大至少一个声音再保存。' });
      return;
    }
    const desc =
      description.trim() ||
      activeSounds
        .map((s) => s.name)
        .slice(0, 3)
        .join(' · ');
    onSavePreset(trimmed, desc, selectedMood);
    setName('');
    setDescription('');
    setFeedback({ type: 'success', text: `已保存场景「${trimmed}」，现已加入顶部场景栏。` });
  };

  const handleDownloadBackup = () => {
    const json = onExportJson();
    if (window.JingjieHost) {
      window.JingjieHost.saveJson('静界-场景-' + new Date().toISOString().slice(0, 10) + '.json', json);
      return;
    }
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lumina-ambient-presets-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setFeedback({ type: 'success', text: `已导出 ${customPresets.length} 个自定义场景到 JSON 文件。` });
  };

  const handleCopyBackup = async () => {
    try {
      const json = onExportJson();
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setFeedback({ type: 'success', text: 'JSON 备份内容已复制到剪贴板。' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: '复制失败，请使用「下载 JSON 文件」导出。' });
    }
  };

  const handleImportSubmit = () => {
    if (!importText.trim()) {
      setFeedback({ type: 'error', text: '请先粘贴 JSON 备份内容，或选择本地备份文件。' });
      return;
    }
    const res = onImportJson(importText);
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    } else {
      setImportText('');
      setFeedback({ type: 'success', text: `导入成功，共载入 ${res.importedCount} 个自定义场景。` });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportJson(text);
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
      } else {
        setFeedback({ type: 'success', text: `已从文件成功导入 ${res.importedCount} 个自定义场景。` });
      }
    };
    reader.onerror = () => {
      setFeedback({ type: 'error', text: '读取备份文件失败，请确认文件格式有效。' });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="overlay-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-label="保存与管理自定义场景">
        <div className="panel-header">
          <h2 className="panel-title">场景预设与备份</h2>
          <button type="button" className="close-icon-btn" onClick={onClose} aria-label="关闭弹窗">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="panel-body">
          <div className="editorial-tabs workspace-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'save'}
              className={`editorial-tab-btn${tab === 'save' ? ' is-active' : ''}`}
              onClick={() => {
                setTab('save');
                setFeedback(null);
              }}
            >
              <span>保存当前混音</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'manage'}
              className={`editorial-tab-btn${tab === 'manage' ? ' is-active' : ''}`}
              onClick={() => {
                setTab('manage');
                setFeedback(null);
              }}
            >
              <span>场景管理 ({customPresets.length})</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'backup'} className="editorial-tab-btn"
              onClick={() => { setTab('backup'); setFeedback(null); }}>完整备份</button>
          </div>

          {feedback && (
            <div className={`feedback-msg ${feedback.type}`} role="status">
              {feedback.text}
            </div>
          )}

          {tab === 'backup' ? backup : tab === 'save' ? (
            <form onSubmit={handleSaveSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <div>
                <span className="field-label">当前声景配置（暖度 {Math.round(warmth)}）</span>
                <div className="active-mix-preview">
                  {activeSounds.length > 0 ? (
                    activeSounds.map((s) => (
                      <span key={s.id} className="mix-tag tabular-nums">
                        {s.name} {Math.round(volumes[s.id])}
                      </span>
                    ))
                  ) : (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      暂无活跃音轨，请先开启至少一个声音
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="preset-name-input" className="field-label">
                  场景名称 *
                </label>
                <input
                  id="preset-name-input"
                  type="text"
                  maxLength={24}
                  placeholder="例如：雨夜读诗、深夜赶稿"
                  className="glass-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>

              <div>
                <span className="field-label">画布氛围基调</span>
                <div className="mood-swatch-grid" role="radiogroup" aria-label="选择氛围基调">
                  {MOOD_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.id}
                      type="button"
                      className={`mood-swatch-btn${selectedMood === swatch.id ? ' is-selected' : ''}`}
                      onClick={() => setSelectedMood(swatch.id)}
                      aria-pressed={selectedMood === swatch.id}
                    >
                      <span className="mood-swatch-well" aria-hidden="true">
                        <span
                          className="mood-swatch-stone"
                          style={{ backgroundColor: swatch.color }}
                        />
                      </span>
                      <span>{swatch.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="preset-desc-input" className="field-label">
                  场景笺注（可选）
                </label>
                <input
                  id="preset-desc-input"
                  type="text"
                  maxLength={60}
                  placeholder="写下一句描绘此刻氛围的短句..."
                  className="glass-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="primary-btn"
                disabled={activeSounds.length === 0}
              >
                <span>保存至我的场景</span>
              </button>
            </form>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <span className="field-label">已收藏的自定义场景</span>
                {customPresets.length > 0 ? (
                  <div className="saved-preset-list">
                    {customPresets.map((preset) => (
                      <div key={preset.id} className="saved-preset-row">
                        <div className="saved-preset-info">
                          <span
                            className="saved-preset-stone"
                            style={{ backgroundColor: MOOD_COLOR_MAP[preset.mood] ?? '#8E8577' }}
                            aria-hidden="true"
                          />
                          <div className="saved-preset-meta">
                            <span className="saved-preset-name">{preset.name}</span>
                            <span className="saved-preset-desc">
                              {preset.description || '自定义氛围场景'}
                            </span>
                          </div>
                        </div>
                        <div className="saved-preset-actions">
                          <button
                            type="button"
                            className="mini-pill-btn"
                            onClick={() => {
                              onApplyPreset(preset);
                              onClose();
                            }}
                          >
                            载入
                          </button>
                          <button
                            type="button"
                            className="mini-pill-btn danger"
                            onClick={() => onDeletePreset(preset.id)}
                            aria-label={`删除 ${preset.name}`}
                          >
                            <Trash2 size={12} strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="info-banner">
                    <span>暂无自定义场景，可在「保存当前混音」中将偏爱的组合收藏起来。</span>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span className="field-label">导出与备份</span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ flex: 1 }}
                    onClick={handleDownloadBackup}
                    disabled={customPresets.length === 0}
                  >
                    <Download size={14} strokeWidth={1.5} />
                    <span>下载 JSON 文件</span>
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleCopyBackup}
                    disabled={customPresets.length === 0}
                  >
                    {copied ? <Check size={14} strokeWidth={1.5} /> : <Copy size={14} strokeWidth={1.5} />}
                    <span>{copied ? '已复制' : '复制 JSON'}</span>
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label htmlFor="import-json-textarea" className="field-label" style={{ marginBottom: 0 }}>
                    导入 JSON 备份
                  </label>
                  <button
                    type="button"
                    className="mini-pill-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={11} strokeWidth={1.5} style={{ marginRight: '4px', verticalAlign: '-1px' }} />
                    选择文件
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                </div>
                <textarea
                  id="import-json-textarea"
                  className="glass-textarea"
                  placeholder="在此粘贴导出的 JSON 备份内容..."
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                />
                <button type="button" className="secondary-btn" onClick={handleImportSubmit}>
                  <Upload size={14} strokeWidth={1.5} />
                  <span>导入粘贴的 JSON</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
