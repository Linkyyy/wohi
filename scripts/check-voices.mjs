// Run after building the models. Exercise the actual native engines, not mocks.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import english from '../api/voice/en.js';
import japanese from '../api/voice/ja.js';
import { speechKey } from '../public/speech-key.js';

for (const [handler, language, rate, texts] of [
  [japanese, 'ja', 24000, ['襴', '耒', 'ヶ', 'たべました', '猫が窓辺で寝ています。']],
  [english, 'en', 22050, ['apple', 'It was pure serendipity that we found the little bookshop.']]
]) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    for (const text of texts) {
      const url = `http://127.0.0.1:${server.address().port}/api/voice/${language}?id=${speechKey(text)}`;
      const response = await fetch(url);
      assert.equal(response.status, 200, text);
      const wav = Buffer.from(await response.arrayBuffer());
      assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
      assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
      assert.equal(wav.readUInt32LE(24), rate);
      assert.equal(wav.readUInt32LE(4) + 8, wav.length);
      assert.ok(new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2)
        .some(value => Math.abs(value) > 300), text);
      console.log(language, text, wav.length, 'bytes');
    }
  } finally {
    server.close();
  }
}
