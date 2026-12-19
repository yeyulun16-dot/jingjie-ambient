import test from 'node:test';
import assert from 'node:assert/strict';
import { createMixVolumes } from '../src/data/sounds.ts';
import { parseHostMessage } from '../src/utils/desktopBridge.ts';
import { SessionClock } from '../src/utils/sessionClock.ts';
import { defaultTimer, defaultMini, validTimer, validPlans, preferencesOf, parseWorkspace,
  serializeWorkspace, restoreWorkspace, MINI_KEY, PLANS_KEY, TIMER_KEY, FOCUS_KEY } from '../src/utils/workspace.ts';

const mix = { volumes: createMixVolumes({ train: 61 }), warmth: 42, masterVolume: 11, muted: true,
  activePresetId: 'custom-1', activeMood: 'rainy', performanceMode: 'eco' };
const preset = { id: 'custom-1', name: '火车', mood: 'rainy', volumes: { train: 61 },
  warmth: 42, emoji: '·', description: '归途', isCustom: true, createdAt: 12 };
const timer = { ...defaultTimer, mode: 'pomodoro', focusMinutes: 50, breakMinutes: 10, chimeEnabled: false };
const plan = { name: '写代码', scene: '火车', mix, view: 'mini', timer, muted: true, evolution: true, task: '看书' };
const data = { mix, presets: [preset], plans: [plan], timer, evolution: true,
  mini: { ...defaultMini, pinned: false, position: { x: -280, y: 80 } },
  days: { '2026-04-04': [{ task: '看书', ms: 3060000, rounds: 1 }] } };

test('lock and overlapping suspend exclude away time and end once', () => {
  const c = new SessionClock(1000, 60000);
  assert.deepEqual(c.advance(2000), { start: 1000, end: 2000, complete: false });
  assert.deepEqual(c.setAway(true, 2500), { start: 2000, end: 2500, complete: false });
  assert.equal(c.setAway(true, 3000), undefined);
  assert.equal(c.advance(70000), undefined);
  c.setAway(false, 102500);
  c.setAway(false, 103500);
  assert.equal(c.deadline, 161000);
  assert.deepEqual(c.advance(162000), { start: 102500, end: 161000, complete: true });
  assert.equal(c.advance(170000), undefined);
});
test('queued lock timestamp and repeated pauses never double count', () => {
  const c = new SessionClock(500, 10000);
  c.advance(1700);
  c.setAway(true, 1600);
  c.setAway(false, 5000);
  c.setAway(true, 6100);
  c.setAway(false, 8100);
  assert.equal(c.deadline - 8100, 7700);
});
test('Windows bridge validates negative monitor positions and presence timestamps', () => {
  const event = { type: 'host:presence', at: 300, away: false };
  const move = { type: 'host:position', x: -200, y: 420 };
  for (const msg of [event, move]) assert.deepEqual(parseHostMessage(JSON.stringify(msg)), msg);
  assert.equal(parseHostMessage({ ...event, away: 'false' }), null);
  assert.equal(parseHostMessage({ ...event, at: Infinity }), null);
  assert.equal(parseHostMessage({ ...move, y: null }), null);
});
test('timer preferences persist without a running session or transient state', () => {
  const prefs = preferencesOf({ ...timer, remainingSeconds: 1, isRunning: true, completedSessions: 20 }, false);
  assert.deepEqual(prefs, { ...timer, smartPause: false });
  assert.ok(validTimer(prefs));
  assert.equal(validTimer({ ...prefs, breakMinutes: 0 }), false);
  assert.equal(validTimer({ ...prefs, sleepPresetMinutes: 241 }), false);
});
test('plans accept silent and sleep setups, reject duplicates and unknown views', () => {
  assert.ok(validPlans([plan, { ...plan, name: '助眠', view: 'tray', timer: defaultTimer }]));
  assert.ok(!validPlans([plan, plan]));
  assert.ok(!validPlans([{ ...plan, view: 'cmd' }]));
  assert.ok(!validPlans([{ ...plan, mix: { ...mix, masterVolume: 101 } }]));
});
test('full backup round trip preserves plans, custom presets, preferences and history', () => {
  const copy = parseWorkspace(serializeWorkspace(data)).data;
  assert.deepEqual(copy, data);
  const map = new Map([['unrelated', 'stay']]);
  restoreWorkspace({ getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }, copy);
  assert.equal(map.size, 8);
  assert.equal(map.get('unrelated'), 'stay');
  for (const [key, field] of [[TIMER_KEY, 'timer'], [MINI_KEY, 'mini'], [FOCUS_KEY, 'days'], [PLANS_KEY, 'plans']])
    assert.deepEqual(JSON.parse(map.get(key)), data[field]);
});
test('reject partial or incompatible backups before writing', () => {
  const wrong = [
    { days: { '2026-02-30': [] } }, { presets: [preset, preset] },
    { days: { '2026-01-01': [{ task: 'x', ms: -1, rounds: 0 }] } },
    { timer: null }, { mix: { ...mix, volumes: {} } }, { plans: [null] }, { mini: {} },
  ];
  for (const change of wrong) assert.throws(() => parseWorkspace(serializeWorkspace({ ...data, ...change })));
  assert.throws(() => parseWorkspace('{"presets":[]}'));
  assert.throws(() => parseWorkspace(serializeWorkspace(data).replace('"version":1', '"version":2')));
});
test('quota failure rolls back existing and missing keys', () => {
  const initial = new Map([[FOCUS_KEY, 'old'.repeat(100)], [MINI_KEY, 'old']]);
  const map = new Map(initial);
  let writes = 0;
  assert.throws(() => restoreWorkspace({
    getItem: k => map.get(k) ?? null, removeItem: k => map.delete(k),
    setItem: (k, v) => { if (++writes === 5) throw Error('full'); map.set(k, v); },
  }, data), /full/);
  assert.deepEqual(map, initial);
});
