import assert from 'node:assert/strict';
import test from 'node:test';
import { createMixVolumes } from '../src/data/sounds.ts';
import { MixHistory } from '../src/utils/mixHistory.ts';

const rain = {
  volumes: createMixVolumes({ rain: 68, thunder: 28, fireplace: 32 }),
  warmth: 65,
  activeMood: 'rainy',
  activePresetId: 'rain-scene',
  surpriseLabel: null,
};

function adjusted(volume) {
  return { ...rain, activePresetId: null, volumes: { ...rain.volumes, rain: volume } };
}

test('one long drag is one step, a second drag is independent', () => {
  const history = new MixHistory(rain);
  const drag = Symbol();
  history.edit(adjusted(50), drag, 0);
  history.edit(adjusted(22), drag, 3000);
  history.edit(adjusted(30), Symbol(), 3001);
  history.move('undo');
  assert.deepEqual(history.current, adjusted(22));
  history.move('undo');
  assert.deepEqual(history.current, rain);
  assert.equal(history.canUndo, false);
  history.move('redo');
  assert.deepEqual(history.current, adjusted(22));
});

test('returning to the original value restores the preset without an undo step', () => {
  const history = new MixHistory(rain);
  history.edit(adjusted(55), 'rain', 0);
  history.edit(adjusted(68), 'rain', 100);
  assert.deepEqual(history.current, rain);
  assert.equal(history.canUndo, false);
});

test('only nearby changes on the same control merge', () => {
  const history = new MixHistory(rain);
  history.edit(adjusted(65), 'rain', 0);
  history.edit(adjusted(62), 'rain', 200);
  history.edit(adjusted(59), 'rain', 900);
  history.edit({ ...adjusted(59), warmth: 42 }, 'warmth', 901);
  for (const expected of [adjusted(59), adjusted(62), rain]) {
    assert.ok(history.move('undo'));
    assert.deepEqual(history.current, expected);
  }
});

test('reset and random mixes restore the complete mix without regenerating it', () => {
  const history = new MixHistory(rain);
  const random = {
    volumes: createMixVolumes({ spaceDrone: 50, singingBowl: 30 }),
    warmth: 53,
    activeMood: 'cosmos',
    activePresetId: null,
    surpriseLabel: '颂钵深空冥想',
  };
  const reset = { ...random, volumes: createMixVolumes(), surpriseLabel: null };
  history.edit(random);
  history.edit(reset);
  history.move('undo');
  assert.deepEqual(history.current, random);
  history.move('undo');
  assert.deepEqual(history.current, rain);
  history.move('redo');
  assert.deepEqual(history.current, random);
  history.move('redo');
  assert.deepEqual(history.current, reset);
});

test('no-op edits preserve redo, new edits replace the old branch', () => {
  const history = new MixHistory(rain);
  history.edit(adjusted(10));
  history.move('undo');
  assert.equal(history.edit({ ...rain, volumes: { ...rain.volumes } }), false);
  assert.ok(history.canRedo);
  history.edit(adjusted(30));
  assert.equal(history.move('redo'), false);
  assert.deepEqual(history.current, adjusted(30));
});

test('deleted or replaced presets keep their sound but lose stale links', () => {
  const history = new MixHistory(rain);
  history.markSaved('custom-1', 'forest');
  assert.equal(history.canUndo, false);
  history.edit(adjusted(15));
  history.markSaved('custom-2', 'ocean');
  history.move('undo');
  history.detachPresets(new Set(['custom-1', 'custom-2']));
  assert.equal(history.current.activePresetId, null);
  assert.equal(history.current.activeMood, 'forest');
  history.move('redo');
  assert.equal(history.current.activePresetId, null);
  assert.equal(history.current.volumes.rain, 15);
});

test('history holds the latest 50 steps and stops at each end', () => {
  const history = new MixHistory(rain);
  for (let n = 1; n <= 60; n++) history.edit(adjusted(n));
  for (let n = 0; n < 50; n++) assert.ok(history.move('undo'));
  assert.equal(history.move('undo'), false);
  assert.deepEqual(history.current, adjusted(10));
  for (let n = 0; n < 50; n++) assert.ok(history.move('redo'));
  assert.equal(history.move('redo'), false);
  assert.deepEqual(history.current, adjusted(60));
});
