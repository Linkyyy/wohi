import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import table from '../public/assets/japanese-pitch.json' with { type: 'json' };
import { clips } from '../public/ja-voice.js';
import { pitchFor } from '../public/pitch.js';
import { clipFor, playClip, stopVoice } from '../public/voice.js';
import { renderEntry, renderVerbDialog } from '../public/ui.js';
import { createApp } from '../server/index.mjs';

test('custom Japanese clips match dictionary readings and content hashes', () => {
  const dir = new URL('../public/assets/ja-voice/', import.meta.url);
  const words = new Set();
  for (const key of Object.keys(clips)) {
    const [word, reading, particle] = key.split('/');
    assert.ok(table[word]?.[reading], key);
    assert.notEqual(table[word][reading][0], 'estimated');
    if (particle) assert.equal(particle, 'が');
    words.add(word);
  }
  assert.equal(words.size, 691);
  const ids = new Set(Object.values(clips));
  assert.equal(readdirSync(dir).length, ids.size);
  for (const id of ids) {
    const file = readFileSync(new URL(id + '.mp3', dir));
    assert.equal(createHash('sha256').update(file).digest('hex').slice(0, 16), id);
    assert.ok(file.length > 2000 && file.includes('VOICEVOX Nemo'), id);
  }
});

function japanese(word, reading) {
  const entry = { word, reading, language: 'ja', readings: [reading], meanings: [], examples: [], related: [] };
  return { ...entry, pitchAccents: pitchFor(entry, table) };
}

test('playback distinguishes identical kana, selected senses and dictionary forms', () => {
  for (const [words, kana] of [['橋箸端', 'はし'], ['花鼻', 'はな'], ['雨飴', 'あめ']]) {
    const ids = new Set();
    for (const word of words) {
      const entry = japanese(word, kana);
      const single = clipFor(entry);
      const phrase = clipFor(entry, kana, true);
      const html = renderEntry(entry, 'local', false);
      assert.ok(single && phrase);
      assert.ok(html.includes(`data-clip="${single}"`));
      assert.ok(html.includes(`data-clip="${phrase}"`));
      ids.add(single);
      ids.add(phrase);
    }
    assert.equal(ids.size, words.length * 2);
  }
  const person = japanese('人', 'じん');
  assert.equal(clipFor(person), clips['人/じん']);
  assert.notEqual(clipFor(person), clipFor(person, 'ひと'));
  assert.equal(clipFor(person, 'じんじゃ'), undefined);
  assert.equal(clipFor({ ...person, language: 'en' }), undefined);
  const eat = { ...japanese('食べる', 'たべる'), pos: '一段动词' };
  const dialog = renderVerbDialog(eat);
  assert.ok(dialog.includes(`data-clip="${clipFor(eat)}"`));
  assert.doesNotMatch(dialog, /data-speech="たべました"[^>]*data-clip/);
});

test('recordings play without system speech, cancel on replay and report only current errors', async t => {
  const players = [];
  const errors = [];
  const prior = globalThis.Audio;
  globalThis.Audio = class {
    constructor(url) { this.url = url; players.push(this); }
    play() { return Promise.reject(new Error('media error')); }
    pause() { this.paused = true; }
  };
  t.after(() => {
    stopVoice();
    if (prior) globalThis.Audio = prior;
    else delete globalThis.Audio;
  });
  const report = error => errors.push(error);
  playClip(clips['橋/はし'], report);
  playClip(clips['箸/はし'], report);
  assert.equal(players[0].paused, true);
  assert.equal(players[1].url, '/assets/ja-voice/' + clips['箸/はし'] + '.mp3');
  await Promise.resolve();
  players[1].onerror();
  assert.equal(errors.length, 1);
  assert.match(errors[0], /定制发音/);
});

test('local audio delivery handles mobile byte-range probes and rejects unknown files', async t => {
  const server = createApp({ cachePath: ':memory:', generate: null });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const url = `${base}/assets/ja-voice/${clips['花/はな']}.mp3`;
  const full = await fetch(url);
  assert.equal(full.headers.get('content-type'), 'audio/mpeg');
  const bytes = await full.bytes();
  const part = await fetch(url, { headers: { Range: 'bytes=0-1' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 0-1/' + bytes.length);
  assert.deepEqual(await part.bytes(), bytes.slice(0, 2));
  assert.equal((await fetch(url, { headers: { Range: 'bytes=999999-' } })).status, 416);
  assert.equal((await fetch(base + '/assets/ja-voice/missing.mp3')).status, 404);
});
