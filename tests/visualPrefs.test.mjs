import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConsoleLayout, saveConsoleLayout, loadVisualMode, saveVisualMode } from '../src/components/visualPrefs.ts';

function mockStorage(t) {
  const values = new Map();
  globalThis.window = {
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  };
  t.after(() => { delete globalThis.window; });
  return window.localStorage;
}

test('实景默认收起、器物默认展开，切换视觉模式不覆盖各自的选择', t => {
  mockStorage(t);
  assert.deepEqual(loadConsoleLayout(), { window: true, hardware: false });
  for (const window of [false, true]) {
    for (const hardware of [false, true]) {
      saveConsoleLayout({ window, hardware });
      for (const mode of ['hardware', 'window']) {
        saveVisualMode(mode);
        assert.equal(loadVisualMode(), mode);
        assert.deepEqual(loadConsoleLayout(), { window, hardware });
      }
    }
  }
});

test('损坏的单项偏好不影响另一个模式，存储不可用时仍能加载默认值', t => {
  const storage = mockStorage(t);
  storage.getItem = () => '{"hardware":true,"window":"false"}';
  assert.deepEqual(loadConsoleLayout(), { window: true, hardware: true });
  storage.getItem = () => '{';
  assert.deepEqual(loadConsoleLayout(), { window: true, hardware: false });
  storage.getItem = storage.setItem = () => { throw Error('Storage unavailable'); };
  assert.doesNotThrow(() => saveConsoleLayout({ window: false, hardware: true }));
  assert.deepEqual(loadConsoleLayout(), { window: true, hardware: false });
});
