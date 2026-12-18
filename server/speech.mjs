import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { speechKey } from '../public/speech-key.js';
import { sendAudio } from './audio.mjs';
import { sendJson } from './http-json.mjs';

function loadCatalog(directory) {
  const items = JSON.parse(gunzipSync(readFileSync(join(directory, 'catalog.json.gz'))));
  const catalog = new Map();
  for (const item of items) {
    const [text, spoken] = Array.isArray(item) ? item : [item, item];
    catalog.set(speechKey(text), spoken);
  }
  return catalog;
}

export function voiceHandler(directory, initialize, catalog) {
  const cache = new Map();
  const pending = new Map();
  let engine;
  let bytes = 0;
  async function generate(id, text) {
    engine ??= initialize(directory).catch(error => { engine = null; throw error; });
    const audio = await (await engine)(text);
    if (audio.length < 1000 || audio.length > 4_000_000 || audio.toString('ascii', 0, 4) !== 'RIFF') {
      throw new Error('Invalid synthesized audio');
    }
    cache.set(id, audio);
    bytes += audio.length;
    while (bytes > 16 * 1024 * 1024) {
      const oldest = cache.keys().next().value;
      bytes -= cache.get(oldest).length;
      cache.delete(oldest);
    }
    return audio;
  }

  return async (request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.setHeader('Allow', 'GET, HEAD');
      return sendJson(response, 405, { code: 'method_not_allowed' });
    }
    const params = new URL(request.url, 'http://localhost').searchParams;
    const id = params.get('id');
    try {
      catalog ??= loadCatalog(directory);
      const text = catalog.get(id);
      if (!text) return sendJson(response, 404, { code: 'unknown_audio' });
      if (request.method === 'HEAD' && params.has('check')) return response.writeHead(204).end();
      if (!cache.has(id) && !pending.has(id)) {
        if (pending.size >= 3) return sendJson(response, 503, { code: 'voice_busy' });
        pending.set(id, generate(id, text).finally(() => pending.delete(id)));
      }
      const audio = cache.get(id) ?? await pending.get(id);
      sendAudio(request, response, audio, 'audio/wav');
    } catch (error) {
      console.error('Audio generation failed', error.message);
      sendJson(response, 503, { code: 'voice_unavailable' });
    }
  };
}
