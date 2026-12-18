import { join } from 'node:path';
import { voiceHandler } from '../../server/speech.mjs';

function encodeWav({ samples, sampleRate }) {
  if (!samples.length) throw new Error('No speech samples');
  const length = samples.length * 2;
  const wav = Buffer.alloc(44 + length);
  wav.write('RIFF');
  wav.writeUInt32LE(36 + length, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(length, 40);
  for (let i = 0; i < samples.length; i++) {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 30000), 44 + i * 2);
  }
  return wav;
}

async function initialize(directory) {
  const { default: sherpa } = await import('sherpa-onnx-node');
  const synth = await sherpa.OfflineTts.createAsync({
    model: {
      vits: {
        model: join(directory, 'en_US-ljspeech-medium.onnx'),
        tokens: join(directory, 'tokens.txt'),
        dataDir: join(directory, 'espeak-ng-data')
      },
      numThreads: 1, provider: 'cpu'
    }
  });
  return async text => encodeWav(await synth.generateAsync({ text, sid: 0, speed: 0.9 }));
}

export default voiceHandler(join(process.cwd(), '.voice-models/en'), initialize);
