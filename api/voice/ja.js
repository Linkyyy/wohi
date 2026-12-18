import { join } from 'node:path';
import { promisify } from 'node:util';
import { voiceHandler } from '../../server/speech.mjs';

// VOICEVOX Core 0.17.1 C API. Keep one CPU synthesizer per warm instance.
// The native library owns the output WAV until voicevox_wav_free is called.
async function initialize(directory) {
  const { default: koffi } = await import('koffi');
  const lib = koffi.load(join(directory, 'libvoicevox_core.so'));
  const runtimeOptions = koffi.struct({ filename: 'str' });
  const initOptions = koffi.struct({ acceleration_mode: 'int32_t', cpu_num_threads: 'uint16_t' });
  const modelOptions = koffi.struct({ on_existing: 'int32_t' });
  const ttsOptions = koffi.struct({ enable_interrogative_upspeak: 'bool' });
  const output = koffi.out(koffi.pointer('void *'));
  function check(code) {
    if (code) throw new Error('VOICEVOX error ' + code);
  }
  function open(name, types, ...args) {
    const result = [null];
    check(lib.func('voicevox_' + name, 'int', [...types, output])(...args, result));
    return result[0];
  }
  const ort = open('onnxruntime_load_once', [runtimeOptions], {
    filename: join(directory, 'lib/libvoicevox_onnxruntime.so.1.17.3')
  });
  const dictionary = open('open_jtalk_rc_new', ['str'], directory);
  const synth = open('synthesizer_new', ['void *', 'void *', initOptions],
    ort, dictionary, { acceleration_mode: 1, cpu_num_threads: 2 });
  lib.func('void voicevox_open_jtalk_rc_delete(void *dict)')(dictionary);
  const model = open('voice_model_file_open', ['str'], join(directory, 'n0.vvm'));
  const load = lib.func('voicevox_synthesizer_load_voice_model', 'int', ['void *', 'void *', modelOptions]);
  try {
    check(await promisify(load.async)(synth, model, { on_existing: 0 }));
  } finally {
    lib.func('void voicevox_voice_model_file_delete(void *model)')(model);
  }
  const tts = promisify(lib.func('voicevox_synthesizer_tts', 'int',
    ['void *', 'str', 'uint32_t', ttsOptions, koffi.out(koffi.pointer('size_t')), output]).async);
  const free = lib.func('void voicevox_wav_free(void *wav)');
  return async text => {
    const length = [0], wav = [null];
    check(await tts(synth, text, 10005, { enable_interrogative_upspeak: true }, length, wav));
    try {
      return Buffer.from(new Uint8Array(koffi.view(wav[0], length[0])));
    } finally {
      free(wav[0]);
    }
  };
}

export default voiceHandler(join(process.cwd(), '.voice-models/ja'), initialize);
