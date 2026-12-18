import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import table from '../public/assets/japanese-pitch.json' with { type: 'json' };
import { clips } from '../public/ja-voice.js';
import { pitchFor } from '../public/pitch.js';
import { speechKey } from '../public/speech-key.js';
import { voiceHandler } from '../server/speech.mjs';
import { clipFor, playClip, playSpeech, stopVoice } from '../public/voice.js';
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
      assert.doesNotMatch(html, /定制发音/);
      assert.match(html, /class="icon-button"[^>]+data-action="speak"/);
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
  assert.match(errors[0], /发音暂时无法播放/);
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

test('examples and unrecorded headwords play by ID without exposing sentence text', t => {
  const players = [];
  const prior = globalThis.Audio;
  globalThis.Audio = class {
    constructor(url) { this.url = url; players.push(this); }
    play() { return Promise.resolve(); }
    pause() { this.paused = true; }
  };
  t.after(() => {
    stopVoice();
    if (prior) globalThis.Audio = prior;
    else delete globalThis.Audio;
  });
  for (const [language, word, example] of [
    ['ja', 'としょかん', '明日、図書館へ行きます。'],
    ['en', 'apple', 'She ate an apple.']
  ]) {
    const html = renderEntry({
      language, word, meanings: [], examples: [{ [language]: example, zh: '例句' }]
    }, 'local', false);
    assert.ok(html.includes(`data-speech="${example}"`));
    assert.doesNotMatch(html, /定制发音/);
    for (const text of [word, example]) {
      playSpeech(text, language, assert.fail);
      assert.equal(players.at(-1).url, `/api/voice/${language}?id=${speechKey(text)}`);
      assert.match(players.at(-1).url, /id=[a-f\d]{16}$/);
    }
  }
  assert.ok(players.slice(0, -1).every(player => player.paused));
});

test('on-demand audio only accepts catalog IDs and shares concurrent and cached synthesis', async t => {
  const text = 'A short sentence.';
  const id = speechKey(text);
  const calls = [];
  const wav = Buffer.alloc(4096);
  wav.write('RIFF');
  const handle = voiceHandler('', async () => async value => {
    calls.push(value);
    await new Promise(resolve => setTimeout(resolve, 40));
    return wav;
  }, new Map([[id, text]]));
  const server = createServer(handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/voice/en?id=`;
  assert.equal((await fetch(url + 'other')).status, 404);
  assert.equal((await fetch(url + id, { method: 'POST' })).status, 405);
  assert.equal((await fetch(url + id + '&check=1', { method: 'HEAD' })).status, 204);
  assert.equal(calls.length, 0);
  const responses = await Promise.all([fetch(url + id), fetch(url + id)]);
  for (const response of responses) {
    assert.equal(response.headers.get('content-type'), 'audio/wav');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), wav);
  }
  const part = await fetch(url + id, { headers: { Range: 'bytes=0-3' } });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), 'RIFF');
  assert.deepEqual(calls, [text]);
});

test('歩く, example sentences and pitch samples use speaker-only buttons with accessible names', () => {
  const walk = { ...japanese('歩く', 'あるく'), examples: [{ ja: '駅まで歩く。', zh: '步行到车站。' }] };
  const html = renderEntry(walk, 'local', false) + renderEntry(japanese('花', 'はな'), 'local', false);
  const buttons = [...html.matchAll(/<button ([^>]*data-action="speak"[^>]*)>(.*?)<\/button>/gs)];
  assert.equal(buttons.length, 4);
  for (const [, attrs, contents] of buttons) {
    assert.match(attrs, /aria-label="[^"]+"/);
    assert.match(contents, /^<svg .*<\/svg>$/s);
    assert.equal(contents.replace(/<[^>]*>/g, '').trim(), '');
  }
  assert.ok(html.includes(`data-clip="${clips['歩く/あるく']}"`));
  assert.doesNotMatch(html, /定制发音/);
});
