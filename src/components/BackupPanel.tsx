import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { parseWorkspace, serializeWorkspace, type Workspace } from '../utils/workspace';
import { duration, summarizeFocus } from '../utils/focusLog';

function Summary({ data }: { data: Workspace }) {
  const totals = summarizeFocus(data.days, new Date());
  return <div className="workspace-note">
    <strong>{Object.keys(data.days).length} 天记录 · 专注 {duration(totals.total)}</strong>
    <p>{data.presets.length} 个自定义场景 · {data.plans.length} 个方案 · {totals.rounds} 轮专注</p>
  </div>;
}

export function BackupPanel({ current, running, onRestore }: {
  current: Workspace;
  running: boolean;
  onRestore: (data: Workspace) => void;
}) {
  const [pending, setPending] = useState<ReturnType<typeof parseWorkspace> | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  function download() {
    try {
      const json = serializeWorkspace(current);
      parseWorkspace(json);
      if (window.JingjieHost) {
        window.JingjieHost.saveJson('静界-完整备份-' + new Date().toISOString().slice(0, 10) + '.json', json);
        setError('');
        return;
      }
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.download = '静界-完整备份-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      link.href = url;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      setError('');
    } catch {
      setError('当前数据无法通过校验，未导出。');
    }
  }
  return <div className="workspace-stack">
    <span className="field-label">本机数据</span>
    <Summary data={current} />
    <p>包含任务名称、专注记录、方案、自定义场景、当前混音、计时与显示偏好。请妥善保管 JSON 文件。开机启动和主窗口位置由本机管理。</p>
    <div className="timer-controls-row">
      <button className="primary-btn" onClick={download}><Download size={14} />导出完整备份</button>
      <button className="secondary-btn" disabled={reading} onClick={() => fileInput.current?.click()}>
        <Upload size={14}/>选择备份</button>
    </div>
    <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      setPending(null);
      setError('');
      setReading(true);
      try {
        if (file.size > 32 * 1024 * 1024) throw Error();
        setPending(parseWorkspace(await file.text()));
      } catch {
        setError('请选择有效的静界完整备份（不超过 32 MB）。仅含场景的文件请在「场景管理」中导入。');
      } finally { setReading(false); }
    }} />
    {pending && <>
      <span className="field-label">待恢复 · {new Date(pending.exportedAt).toLocaleString()}</span>
      <Summary data={pending.data} />
      <p className="restore-warning">恢复会覆盖本机记录和设置，并停止播放、重载应用。建议先导出本机备份。{running && '请先暂停计时。'}</p>
      <div className="timer-controls-row">
        <button className="secondary-btn" onClick={() => { setPending(null); setError(''); }}>取消</button>
        <button className="primary-btn" disabled={running} onClick={() => {
          try { onRestore(pending.data); } catch { setError('恢复失败，请检查本地可用空间。'); }
        }}>确认覆盖并恢复</button>
      </div>
    </>}
    {error && <div className="feedback-msg error" role="alert">{error}</div>}
  </div>;
}
