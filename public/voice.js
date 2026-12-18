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

// A missing or blocked recording should never silently change the voice.
export function playClip(id, onError) {
  stopVoice();
  if (typeof Audio !== 'function') {
    onError('当前浏览器不支持定制音频播放。');
    return;
  }
  const player = new Audio('/assets/ja-voice/' + id + '.mp3');
  const session = { stop: () => player.pause() };
  current = session;
  player.onended = () => {
    if (current === session) current = undefined;
  };
  player.onerror = () => {
    if (current !== session) return;
    current = undefined;
    onError('定制发音暂时无法播放，请稍后重试。');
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
