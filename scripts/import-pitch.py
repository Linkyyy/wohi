"""Build reading-specific Tokyo pitch patterns. See data/SOURCES-Japanese.md."""
import argparse
import csv
import gzip
import hashlib
import json
import mmap
import re
import struct
import unicodedata
from functools import lru_cache
from collections import Counter
from pathlib import Path

import pyopenjtalk
import unidic_lite

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUTPUT = ROOT / "public/assets/japanese-pitch.json"


def verify(path, digest):
    with path.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != digest:
            raise ValueError(f'Unexpected dictionary version: {path}')


def readings():
    with gzip.open(DATA / "japanese.json.gz") as raw:
        words = {word: kana for word, kana, *_ in json.load(raw)}
    for word, kana in json.loads((DATA / "japanese-readings.json").read_text()).items():
        words[word] = [kana]
    for item in json.loads((DATA / "japanese-featured.json").read_text()):
        words[item['word']] = item['readings']
    for word, senses in json.loads((DATA / "japanese-senses.json").read_text()).items():
        words[word] = list(dict.fromkeys([s[0] for s in senses] + words[word]))
    return words


def kana(text):
    return ''.join(chr(ord(c) + 96) if 'ぁ' <= c <= 'ゖ' else c
                   for c in unicodedata.normalize('NFKC', text).replace('〜', 'ー'))


# Small kana that prolong a vowel are separate beats (e.g. ナァ).
def phonetic(text):
    text = text.translate(str.maketrans({'ヂ': 'ジ', 'ヅ': 'ズ', 'ヱ': 'エ', 'ヶ': 'ケ', '・': '', '’': ''}))
    text = re.sub('([バマナ])ァ|([ネゲセデ])ェ|([ジ])ィ', lambda m: m[0][0] + 'ー', text)
    return text.replace('ピォ', 'ピオ')


def mora_count(text):
    return len(re.sub(r'(?<=.)[ァィゥェォャュョヮ]', '', phonetic(text)))


def features(path):
    # MeCab v102 stores null-delimited feature records after the trie and tokens.
    # Reading the feature table retains alternate readings hidden by best-path parsing.
    with path.open('rb') as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as data:
        _, version, _, _, _, _, trie, tokens, size, _ = struct.unpack('<10I', data[:40])
        offset = 72 + trie + tokens
        if version != 102 or offset + size != len(data):
            raise ValueError('Unsupported MeCab dictionary')
        while offset < len(data):
            end = data.find(b'\0', offset)
            if end < 0:
                raise ValueError('Missing feature terminator')
            line = data[offset:end].decode()
            offset = end + 1
            yield next(csv.reader([line])) if '"' in line else line.split(',')


def lookup_table(kanjium, keys):
    verify(kanjium, '8bd0dd127dab32ceec94cb03ab1ba6b68858ea73421dfa1731af2f373deb4f20')
    uni = Path(unidic_lite.DICDIR) / 'sys.dic'
    jt = Path(pyopenjtalk.__file__).parent / 'dictionary/sys.dic'
    verify(uni, '122c4c91f026bf4b65bbe2dfd8b9f8eeb6ab56d8eb2a7287a68bca75708ba513')
    verify(jt, '672fb2ebf08f11aaa0644c792303260ccc29ca0acdea708c3f2fdb1580c8207d')
    index = {}

    def add(key, source, accent):
        if key in keys and key not in index:
            positions = list(dict.fromkeys(int(n) for n in re.findall(r'\d+', accent)
                                           if int(n) <= mora_count(key[1])))
            if positions:
                index[key] = [source, *positions]

    for line in kanjium.read_text().splitlines():
        word, reading, accent = line.split('\t')
        add((unicodedata.normalize('NFKC', word), kana(reading or word)), 'kanjium', accent)

    # Prefer base forms over homographic conjugations and person/place names.
    names = []
    for path, source in [(uni, 'unidic'), (jt, 'openjtalk')]:
        for row in features(path):
            if source == 'unidic':
                if len(row) != 26 or row[5] not in ('*', '終止形-一般'):
                    continue
                key, accent = (row[8], row[17]), row[23]
            else:
                if len(row) != 11 or row[5] not in ('*', '基本形'):
                    continue
                key, accent = (row[6], row[7]), row[9].split('/')[0]
            if key not in keys or row[0] in ('記号', '補助記号') or not re.fullmatch('[0-9,]+', accent):
                continue
            if row[1] == '固有名詞':
                names.append((key, source, accent))
            else:
                add(key, source, accent)
    for args in names:
        add(*args)
    return index


# Reading variants only used for estimates, never for dictionary matches.
VARIANTS = {'キウリ': 'キュウリ', 'ヴォケ': 'ボケ', 'スレイヴ': 'スレイブ', 'ジョウジャク': 'チョウジャク'}


@lru_cache(maxsize=16384)
def analyze(text):
    return pyopenjtalk.run_frontend(text, use_vanilla=True)


def predict(word, reading):
    # Don't use a headword's default analysis for a different pronunciation.
    target = phonetic(reading)
    target = VARIANTS.get(target, target)
    for text in dict.fromkeys([word, target]):
        nodes = analyze(text)
        if not any(phonetic(''.join(node[field] for node in nodes)) == target for field in ['read', 'pron']):
            continue
        groups = []
        for node in nodes:
            if groups and node['chain_flag'] == 1:
                groups[-1][0] += node['mora_size']
            else:
                groups.append([node['mora_size'], node['acc']])
        if (sum(size for size, _ in groups) == mora_count(reading)
                and all(size and 0 <= drop <= size for size, drop in groups)):
            return ['estimated', groups[0][1]] if len(groups) == 1 else ['estimated', *groups]
    raise ValueError((word, reading))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('accents', type=Path)
    args = parser.parse_args()
    words = readings()
    index = lookup_table(args.accents, {(w, kana(r)) for w, rs in words.items() for r in rs})
    result = {}
    counts = Counter()
    for word, options in words.items():
        if not options:
            raise ValueError(f'Missing reading: {word}')
        result[word] = {}
        for reading in options:
            key = word, kana(reading)
            record = index.get(key) or predict(*key)
            result[word][reading] = record
            counts[record[0]] += 1
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(len(result), 'headwords,', counts)


if __name__ == '__main__':
    main()
