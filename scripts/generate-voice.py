"""Render Wohi's Japanese vocabulary with VOICEVOX Nemo. See data/SOURCES-Japanese.md."""
import argparse
import hashlib
import io
import json
import re
import subprocess
import wave
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/assets/ja-voice'
STYLE = 10005  # VOICEVOX Nemo 女声1
EXTRA = """木漏れ日 ありがとう こんにちは 日本語 勉強 懐かしい 黒色 桜 日本 日本人 端 箸 神 髪 愛
可愛い 寿司 ラーメン 東京 大阪 先輩 ネコ おはよう さようなら 大変 見る 無い 有る 何時 分 事 時 時代 心
生 生きる 死 学ぶ 彼 彼女 僕 君 運転 美味しい 美しい 綺麗 頑張る 中国 中国語 外国語 新幹線 富士山
春夏秋冬 幸せ 笑う 笑顔 楽しみ 嬉しい 可愛らしい 悲しい 夢 未来 空気 十 円 日 月 火 金 土 ご飯
宜しく 初めまして お休み 旅 一番 鞄 雲 太陽 星 何処 何故 何か 友人 酒 桜花 昼食 朝食 夕食 本屋
本当 何人 林檎 林 花火""".split()
WITH_GA = {'花': 'はな', '鼻': 'はな', '橋': 'はし', '箸': 'はし', '端': 'はし', '雨': 'あめ', '飴': 'あめ'}


def vocabulary():
    js = """import {loadJapaneseDictionary} from './server/japanese-dictionary.mjs';
    const entries = loadJapaneseDictionary().exportEntries();
    console.log(JSON.stringify(entries.filter(e => e.levels.includes('N5')).map(e => e.word)));"""
    n5 = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=ROOT))
    table = json.loads((ROOT / 'public/assets/japanese-pitch.json').read_text())
    for word in sorted(set(n5 + EXTRA)):
        for reading, (source, drop, *_) in table[word].items():
            if source == 'estimated':
                continue
            yield word, reading, drop, False
            if WITH_GA.get(word) == reading:
                yield word, reading, drop, True


def init(ort, dictionary, model):
    global synth
    runtime = Onnxruntime.load_once(filename=str(ort))
    synth = Synthesizer(runtime, OpenJtalk(dictionary), acceleration_mode='CPU', cpu_num_threads=1)
    with VoiceModelFile.open(model) as voice:
        synth.load_voice_model(voice)


def phonetic(text):
    kana = ''.join(chr(ord(c) + 96) if 'ぁ' <= c <= 'ゖ' else c for c in text)
    kana = {'コンニチハ': 'コンニチワ', 'デハ': 'デワ', 'ソレデハ': 'ソレデワ',
            'イウ': 'ユー'}.get(kana, kana)
    # The kana parser takes an explicit vowel for a long-vowel mark.
    for vowel, group in zip('アイウエオ', [
        'アカガサザタダナハバパマヤャラワァ', 'イキギシジチヂニヒビピミリィ',
        'ウクグスズツヅヌフブプムユュルゥ', 'エケゲセゼテデネヘベペメレェ',
        'オコゴソゾトドノホボポモヨョロォ',
    ]):
        kana = re.sub(f'(?<=[{group}])ー', vowel, kana)
    kana = re.sub('([オコゴソゾトドノホボポモヨョロ])ウ', r'\1オ', kana)
    return re.sub('([エケゲセゼテデネヘベペメレ])イ', r'\1エ', kana)


def query(word, reading, drop, particle):
    # Keep the engine's vowel devoicing only for a matching reading.
    target = phonetic(reading)
    moras = re.findall('.[ャュョァィゥェォ]?', target)
    native = synth.create_audio_query(word, STYLE)
    predicted = [m for phrase in native.accent_phrases for m in phrase.moras]
    if [m.text for m in predicted] == moras:
        moras = [('_' if m.vowel in ('I', 'U') else '') + m.text for m in predicted]
    if particle:
        moras.append('ガ')
    # VOICEVOX kana requires a marker, even for unaccented phrases.
    moras[(drop or len(moras)) - 1] += "'"
    audio = synth.create_audio_query_from_kana(''.join(moras), STYLE)
    beats = audio.accent_phrases[0].moras
    assert len(beats) == len(moras), (word, reading)
    # Blend the native log-F0 with a pedagogical low/high contour. Leave
    # devoiced vowels and geminate stops unvoiced.
    voiced = [m.pitch for m in beats if m.pitch]
    center = sum(voiced) / len(voiced)
    for i, beat in enumerate(beats, start=1):
        if beat.pitch and len(beats) > 1:
            high = i == 1 if drop == 1 else 1 < i <= (drop or len(beats))
            level = 0.088 if high else -0.11
            if i == len(beats) and drop == i:
                level -= 0.045
            beat.pitch = 0.42 * beat.pitch + 0.58 * (center + level)
    audio.speed_scale = 0.84 if len(beats) < 4 else 0.90
    audio.pre_phoneme_length = 0.065
    audio.post_phoneme_length = 0.105
    return audio


def render(job):
    word, reading, drop, particle = job
    audio = query(*job)
    with wave.open(io.BytesIO(synth.synthesis(audio, STYLE))) as wav:
        pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype='<i2').astype(float)
        assert wav.getframerate() == 24000 and wav.getnchannels() == 1
    peak = np.abs(pcm).max()
    assert peak > 500, job
    pcm = (pcm * (25500 / peak)).astype('<i2')
    mp3 = subprocess.run([
        'ffmpeg', '-v', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', '-',
        '-metadata', 'artist=VOICEVOX Nemo', '-c:a', 'libmp3lame', '-b:a', '80k', '-f', 'mp3', '-'
    ], input=pcm.tobytes(), stdout=subprocess.PIPE, check=True).stdout
    name = hashlib.sha256(mp3).hexdigest()[:16]
    (DEST / (name + '.mp3')).write_bytes(mp3)
    key = f'{word}/{reading}' + ('/が' if particle else '')
    return key, name


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ort', type=Path)
    parser.add_argument('dictionary', type=Path)
    parser.add_argument('model', type=Path)
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    jobs = list(vocabulary())
    DEST.mkdir(exist_ok=True)
    print(len(jobs), 'clips for', len({j[0] for j in jobs}), 'words', flush=True)
    clips = {}
    with ProcessPoolExecutor(args.workers, initializer=init,
                             initargs=(args.ort, args.dictionary, args.model)) as pool:
        for key, name in pool.map(render, jobs):
            clips[key] = name
            if len(clips) % 50 == 0:
                print(len(clips), key, flush=True)
    data = json.dumps(clips, ensure_ascii=False, indent=2)
    (ROOT / 'public/ja-voice.js').write_text(
        '// Generated by scripts/generate-voice.py with VOICEVOX Nemo.\nexport const clips = ' + data + ';\n')


if __name__ == '__main__':
    main()
