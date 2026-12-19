import test from 'node:test';
import assert from 'node:assert/strict';
import { addFocus, readFocusDays, summarizeFocus, duration } from '../src/utils/focusLog.ts';
import { chooseProfile, interpolate, nextCue } from '../src/audio/evolution.ts';
import { CURATED_PRESETS } from '../src/data/presets.ts';
import { parseHostMessage } from '../src/utils/desktopBridge.ts';
import { SOUND_IDS, createMixVolumes } from '../src/data/sounds.ts';

test('the ten built-in scenes select ten distinct scores', () => {
  const profiles = CURATED_PRESETS.map(p => chooseProfile(p.mood, createMixVolumes(p.volumes)));
  assert.equal(new Set(profiles).size, CURATED_PRESETS.length);
});

test('split elapsed time at local midnight and credit the round once', () => {
  const midnight = new Date(2026, 0, 1).getTime();
  const days = addFocus({}, midnight - 12000, midnight + 28000, '  阅读  ', true);
  assert.deepEqual(days['2025-12-31'], [{ task: '阅读', ms: 12000, rounds: 0 }]);
  assert.deepEqual(days['2026-01-01'], [{ task: '阅读', ms: 28000, rounds: 1 }]);
  assert.equal(summarizeFocus(days, new Date(midnight)).streak, 2);
  assert.deepEqual(readFocusDays(JSON.stringify(days)), days);
});

test('count partial focus intervals but exclude paused gaps and skipped rounds', () => {
  const date = new Date(2026, 1, 1, 10);
  const t = date.getTime();
  let days = addFocus({}, t, t + 3025, '阅读', false);
  days = addFocus(days, t + 9000, t + 65975, '阅读', true);
  days = addFocus(days, t + 100000, t + 103000, '笔记', false);
  const summary = summarizeFocus(days, date);
  assert.equal(summary.today, 63000);
  assert.equal(summary.rounds, 1);
  assert.equal(duration(days['2026-02-01'][1].ms), '1分');
});

test('week starts on Monday, streak includes yesterday until today ends', () => {
  const t = new Date(2026, 1, 1, 12).getTime();
  const days = addFocus({}, t, t + 1500000, '练习', true);
  const monday = summarizeFocus(days, new Date(2026, 1, 2));
  assert.equal(monday.week, 0);
  assert.equal(monday.total, 1500000);
  assert.equal(monday.streak, 1);
  assert.equal(summarizeFocus(days, new Date(2026, 1, 3)).streak, 0);
});

test('ignore malformed records and reject unreadable storage', () => {
  assert.deepEqual(readFocusDays(null), {});
  assert.throws(() => readFocusDays('{'));
  assert.deepEqual(readFocusDays('{"2026-02-01":[{"task":"a","ms":-100,"rounds":0}]}'), { '2026-02-01': [] });
});

test('evolution remains bounded at every stage and cannot activate muted tracks', () => {
  for (const mood of ['rainy','ocean','cafe','fireside','cosmos','forest','summer','custom','rail','cruise','flow']) {
    let cue = nextCue(mood, -1, () => .5);
    for (let i = 0; i < 6; i++) {
      const next = nextCue(mood, cue.index, () => .5);
      assert.notEqual(next.name, cue.name);
      const mix = interpolate(cue.levels, next.levels, .5);
      for (const id of SOUND_IDS) {
        assert.ok(mix[id] > 0 && mix[id] <= 1);
        assert.equal(mix[id] * 0, 0);
        assert.ok(Math.abs(mix[id] - (cue.levels[id] + next.levels[id]) / 2) < 1e-10);
      }
      cue = next;
    }
  }
});

test('rain and distant thunder evolve independently, and interpolation clamps time', () => {
  const light = nextCue('rainy', -1, () => 0);
  const heavy = nextCue('rainy', light.index, () => 0);
  assert.ok(light.levels.rain > light.levels.thunder);
  assert.ok(light.levels.rain < heavy.levels.rain);
  assert.ok(light.levels.fireplace > heavy.levels.fireplace);
  assert.deepEqual(interpolate(light.levels, heavy.levels, -1), light.levels);
  assert.equal(interpolate(light.levels, heavy.levels, 2).rain, heavy.levels.rain);
});

test('desktop mini bridge accepts typed confirmations and rejects partial state', () => {
  const msg = { type: 'host:mini', enabled: true, pinned: false };
  assert.deepEqual(parseHostMessage(JSON.stringify(msg)), msg);
  assert.equal(parseHostMessage({ type: 'host:mini', enabled: 'true' }), null);
});
