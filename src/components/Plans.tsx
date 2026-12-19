import { useState } from 'react';
import { Pencil, Play, Plus, Trash2 } from 'lucide-react';
import type { Plan, ViewMode } from '../utils/workspace';
import type { TimerMode } from '../types/mixer';

const views: Record<ViewMode, string> = { main: '主窗口', zen: '纯享', mini: '悬浮窗', tray: '托盘' };

export function rhythm(p: Plan) {
  const t = p.timer;
  return t.mode === 'sleep' ? '助眠 ' + t.sleepPresetMinutes + ' 分钟'
    : '专注 ' + t.focusMinutes + ' 分 · 休息 ' + t.breakMinutes + ' 分';
}

interface Props {
  current: Plan;
  plans: Plan[];
  desktop: boolean;
  onSave: (plans: Plan[]) => boolean;
  onLaunch: (plan: Plan) => void;
}

export function Plans({ current, plans, desktop, onSave, onLaunch }: Props) {
  const [editing, setEditing] = useState<Plan | null>(null);
  const [remove, setRemove] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<TimerMode>(current.timer.mode);
  const [view, setView] = useState<ViewMode>('main');
  const [replace, setReplace] = useState(false);
  const edit = (p: Plan) => {
    setEditing(p);
    setMode(p.timer.mode);
    setView(p.view);
    setReplace(false);
    setRemove('');
    setError('');
  };
  const save = (next: Plan[]) => {
    if (!onSave(next)) return setError('无法写入本地存储，请检查剩余空间。');
    setEditing(null);
    setError('');
    setRemove('');
  };
  if (editing) {
    const source = replace ? current : editing;
    const t = editing.timer;
    const isFocus = mode === 'pomodoro';
    return <form className="workspace-stack" onSubmit={e => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const name = String(form.get('name')).trim();
      if (!name) return setError('请填写方案名称。');
      if (plans.some(p => p !== editing && p.name === name)) return setError('已有同名方案，请换个名称。');
      const plan: Plan = {
        ...source, name, view, task: isFocus ? String(form.get('task')).trim() || name : '',
        evolution: form.has('evolution'),
        timer: { ...t, mode, ...(isFocus ? {
          focusMinutes: Number(form.get('focus')), breakMinutes: Number(form.get('break')),
          chimeEnabled: form.has('chime'),
        } : { sleepPresetMinutes: Number(form.get('sleep')) }) },
      };
      save([plan, ...plans.filter(p => p !== editing)]);
    }}>
      <label><span className="field-label">方案名称</span>
        <input className="glass-input" name="name" required maxLength={24} defaultValue={editing.name}
          autoFocus placeholder="例如，上午编程" />
      </label>
      <div className="workspace-note">
        <strong>{source.scene}</strong>
        <p>{Object.values(source.mix.volumes).filter(Boolean).length} 条音轨 · {source.muted ? '已静音' : '音量 ' + source.mix.masterVolume} · 暖度 {source.mix.warmth}</p>
        {editing.name && <label><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} /> 换成当前混音</label>}
      </div>
      <div className="preset-chip-grid">
        {(['pomodoro', 'sleep'] as const).map(m => <button key={m} type="button" aria-pressed={mode === m}
          className={'chip-btn' + (mode === m ? ' is-active' : '')} onClick={() => setMode(m)}>
          {m === 'pomodoro' ? '专注番茄钟' : '助眠定时'}</button>)}
      </div>
      {isFocus ? <>
        <div className="duration-inputs-grid">
          <label><span className="field-label">专注（分钟）</span><input className="glass-input" type="number" name="focus" min="1" max="120" required defaultValue={t.focusMinutes} /></label>
          <label><span className="field-label">休息（分钟）</span><input className="glass-input" type="number" name="break" min="1" max="60" required defaultValue={t.breakMinutes} /></label>
        </div>
        <input className="glass-input" name="task" aria-label="统计任务名" maxLength={60} defaultValue={editing.task} placeholder="统计任务名，留空使用方案名称" />
      </> : <label><span className="field-label">助眠（分钟）</span>
        <input className="glass-input" type="number" name="sleep" min="1" max="240" required defaultValue={t.sleepPresetMinutes} /></label>}
      <div><span className="field-label">启动后显示</span>
        <div className="preset-chip-grid">
          {(Object.keys(views) as ViewMode[]).map(v => <button type="button" key={v} aria-pressed={view === v}
            className={'chip-btn' + (view === v ? ' is-active' : '')} onClick={() => setView(v)}
            disabled={!desktop && (v === 'mini' || v === 'tray')}>{views[v]}</button>)}
        </div>
      </div>
      <div className="workspace-row">
        <label><input type="checkbox" name="evolution" defaultChecked={editing.evolution} /> 声景演化</label>
        {isFocus && <label><input type="checkbox" name="chime" defaultChecked={t.chimeEnabled} /> 阶段提示音</label>}
      </div>
      {error && <div role="alert" className="feedback-msg error">{error}</div>}
      <div className="timer-controls-row">
        <button type="button" className="secondary-btn" onClick={() => { setEditing(null); setError(''); }}>取消</button>
        <button type="submit" className="primary-btn">保存方案</button>
      </div>
    </form>;
  }

  return <div className="workspace-stack">
    <p>保存当前混音和定时设置。最近保存的三个方案可在主界面直接启动。</p>
    <button className="secondary-btn new-plan" onClick={() => edit(current)}><Plus size={15}/><span>新建方案 · {current.scene}</span></button>
    {error && <div role="alert" className="feedback-msg error">{error}</div>}
    {plans.map(p => <div className="plan-row" key={p.name}>
      {remove === p.name ? <>
        <span>删除「{p.name}」？</span>
        <button onClick={() => setRemove('')}>取消</button>
        <button className="plan-delete" onClick={() => save(plans.filter(item => item !== p))}>删除</button>
      </> : <>
        <button className="plan-launch" aria-label={'启动方案 ' + p.name} onClick={() => onLaunch(p)}>
          <strong><Play size={12} fill="currentColor"/> {p.name}</strong>
          <span>{rhythm(p)} · {views[p.view]}</span>
          <span>{p.scene} · {p.muted ? '静音' : '音量 ' + p.mix.masterVolume}{p.evolution ? ' · 演化' : ''}</span>
        </button>
        <button aria-label={'编辑 ' + p.name} onClick={() => edit(p)}><Pencil size={14}/></button>
        <button aria-label={'删除 ' + p.name} onClick={() => setRemove(p.name)}><Trash2 size={14}/></button>
      </>}
    </div>)}
    {!desktop && <p>悬浮窗和托盘仅在桌面版可用，网页会在主窗口启动。</p>}
  </div>;
}
