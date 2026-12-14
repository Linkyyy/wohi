import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const key = 'woji.theme.v1';
const script = readFileSync(new URL('../public/theme.js', import.meta.url), 'utf8');

function startBrowser(storage) {
  const element = { dataset: {} };
  const meta = { content: '' };
  const listeners = new Map();
  const context = {
    localStorage: storage,
    Event,
    document: { documentElement: element, querySelector: () => meta, dispatchEvent() {} },
    window: { addEventListener: (name, listener) => listeners.set(name, listener) }
  };
  runInNewContext(script, context);
  return { element, meta, theme: context.wojiTheme, listeners };
}

test('woji uses black and white by default and restores a saved palette before the app loads', () => {
  const values = new Map([[key, 'unknown-palette']]);
  const storage = { getItem: name => values.get(name), setItem: (name, value) => values.set(name, value) };
  const first = startBrowser(storage);
  assert.equal(first.element.dataset.theme, 'mono');
  assert.equal(first.meta.content, '#f7f7f7');
  assert.equal(first.theme.choose('ocean'), true);

  const next = startBrowser(storage);
  assert.equal(next.element.dataset.theme, 'ocean');
  next.listeners.get('storage')({ key, newValue: 'night' });
  assert.equal(next.theme.current(), 'night');
  assert.equal(next.meta.content, '#181818');
});

test('woji still changes palette for the session when browser storage is unavailable', () => {
  const unavailable = () => { throw new Error('Storage unavailable'); };
  const page = startBrowser({ getItem: unavailable, setItem: unavailable });
  assert.equal(page.theme.current(), 'mono');
  assert.equal(page.theme.choose('forest'), false);
  assert.equal(page.theme.current(), 'forest');
});
