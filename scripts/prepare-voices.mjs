// Download only at build time. The two Vercel functions ship separate models.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import bzip from 'seek-bzip';
import { extract } from 'tar';

const ja = '.voice-models/ja';
const en = '.voice-models/en';
const core = 'voicevox_core-linux-x64-0.17.1';
const ort = 'voicevox_onnxruntime-linux-x64-1.17.3';
const dictionary = 'open_jtalk_dic_utf_8-1.11';
const piper = 'vits-piper-en_US-ljspeech-medium-int8';

async function download(url, hash) {
  console.log('Preparing', url.split('/').at(-1));
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== hash) throw new Error('Checksum mismatch: ' + url);
  return bytes;
}

async function untar(url, hash, cwd) {
  const archive = await download(url, hash);
  const bytes = url.endsWith('.bz2') ? bzip.decode(archive) : archive;
  const file = join(cwd, 'download.tar');
  await writeFile(file, bytes);
  await extract({ file, cwd, strip: 1, strict: true });
  await unlink(file);
}

async function prepare() {
  await mkdir(ja, { recursive: true });
  await mkdir(en, { recursive: true });
  const archive = await download(`https://github.com/VOICEVOX/voicevox_core/releases/download/0.17.1/${core}.zip`,
    '844b49ce48040ecd85c8b2baaf75f77855277a0f92f6e87ea7ec45c820943323');
  const files = unzipSync(archive);
  await writeFile(join(ja, 'libvoicevox_core.so'), files[core + '/lib/libvoicevox_core.so']);
  await writeFile(join(ja, 'LICENSE-core'), files[core + '/LICENSE']);
  await untar(`https://github.com/VOICEVOX/onnxruntime-builder/releases/download/voicevox_onnxruntime-1.17.3/${ort}.tgz`,
    '72b5287fdd48dc833a9929f6e9e3826e793b54ce1202181be93f63823a222f58', ja);
  await untar(`https://github.com/r9y9/open_jtalk/releases/download/v1.11.1/${dictionary}.tar.gz`,
    'fe6ba0e43542cef98339abdffd903e062008ea170b04e7e2a35da805902f382a', ja);
  await writeFile(join(ja, 'n0.vvm'), await download(
    'https://raw.githubusercontent.com/VOICEVOX/voicevox_vvm/2c47eb0db00acf5a6dbcc3a6e887d726f9b04d5d/vvms/n0.vvm',
    'f9793559a0ecad1622c15e68674860d7d00ce2736cf02b3f46b083e989c74ec7'));
  await untar(`https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${piper}.tar.bz2`,
    '24dc3bd77dd48c291e52c297878d3437c9492f245d823d7f6a06c4bbb67f4b6b', en);
  await writeFile('.voice-models/ready-v1', '');
}

const ready = existsSync('.voice-models/ready-v1');
if (!ready) await prepare();

const catalogs = ['en', 'ja'];
if (!ready || !process.argv.includes('--if-missing') ||
    catalogs.some(language => !existsSync(`.voice-models/${language}/catalog.json.gz`))) {
  const { buildCatalog } = await import('./speech-catalog.mjs');
  for (const language of catalogs) buildCatalog(language);
}
