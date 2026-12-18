import { speechKey } from './speech-key.js';
import { clips } from './ja-voice.js';

export function spokenText(entry) {
  return entry.readings?.[0] || entry.reading?.split(' · ')[0] || entry.word;
}

export function clipFor(entry, reading = spokenText(entry), particle = false) {
  if (entry.language !== 'ja') return undefined;
  return clips[entry.word + '/' + reading + (particle ? '/が' : '')];
}

let current;

export function stopVoice() {
  const previous = current;
  current = undefined;
  previous?.stop();
}

export function playClip(id, onError, button) {
  playAudio('/assets/ja-voice/' + id + '.mp3', onError, button);
}

export function playSpeech(text, language, onError, button, outsideCatalog) {
  playAudio(`/api/voice/${language}?id=${speechKey(text)}`, onError, button, outsideCatalog);
}

function playAudio(url, onError, button, outsideCatalog) {
  stopVoice();
  if (typeof Audio !== 'function') {
    onError('当前浏览器不支持音频播放。');
    return;
  }
  const player = new Audio(url);
  const clear = () => {
    button?.removeAttribute('aria-busy');
    button?.removeAttribute('data-playing');
  };
  const session = { stop: () => {
    clear();
    player.pause();
    player.removeAttribute?.('src');
  } };
  current = session;
  button?.setAttribute('aria-busy', 'true');
  player.onplaying = () => {
    if (current !== session) return;
    button?.removeAttribute('aria-busy');
    button?.setAttribute('data-playing', 'true');
  };
  player.onended = () => {
    if (current !== session) return;
    clear();
    current = undefined;
  };
  let failed = false;
  player.onerror = async () => {
    if (failed || current !== session) return;
    failed = true;
    clear();
    // Imported and AI-only text may not be in the public catalog. Never
    // switch to the browser voice on a network or synthesis failure.
    if (outsideCatalog) {
      const response = await fetch(url + '&check=1', { method: 'HEAD' }).catch(() => null);
      if (current !== session) return;
      if (response?.status === 404) {
        current = undefined;
        outsideCatalog();
        return;
      }
    }
    current = undefined;
    onError('发音暂时无法播放，请稍后重试。');
  };
  player.play()?.catch(player.onerror);
}

export function playUtterance(utterance) {
  stopVoice();
  const session = { stop: () => speechSynthesis.cancel() };
  current = session;
  utterance.onend = () => {
    if (current === session) current = undefined;
  };
  speechSynthesis.speak(utterance);
}
