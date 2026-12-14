"""Build the Japanese–Chinese dataset and attach readings from JMdict."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
import tarfile
import unicodedata


GLOSSES_SHA256 = "cad1facae6bdc311867bca627bc2f526785d37e7f49c82ce9496f726c339cb4a"
JMDICT_SHA256 = "e7c338cdec0beea69fc26d6274a41ad9db1a94719ad9b3285df9f2efd41419d0"
JMDICT_MEMBER = "jmdict-eng-3.6.2.json"
OUTPUT = Path(__file__).resolve().parents[1] / "data" / "japanese.json.gz"
POS = {
    "n": "名词", "n-pr": "专有名词", "pn": "代词", "adj-i": "い形容词", "adj-na": "な形容词",
    "adj-no": "名词修饰语", "adv": "副词", "adv-to": "副词", "conj": "连词", "prt": "助词",
    "int": "感叹词", "exp": "短语", "pref": "前缀", "suf": "后缀", "aux-v": "助动词",
}


def verify(path, expected):
    with path.open("rb") as file:
        actual = hashlib.file_digest(file, "sha256").hexdigest()
    if actual != expected:
        raise SystemExit(f"SHA-256 mismatch for {path}")


def normalize(text):
    return unicodedata.normalize("NFKC", text).strip()


def load_glosses(path):
    words = {}
    with path.open(encoding="utf-8") as source:
        for line in source:
            row = json.loads(line)
            if row.get("unsure"):
                continue
            word = normalize(row["word"])
            glosses = {value["s"].strip(): None for value in row["zh"] if value["s"].strip()}
            if word and glosses:
                words.setdefault(word, {}).update(glosses)
    return words


def applies(writing, forms):
    return "*" in forms or writing in forms


def parts_of_speech(senses, writing, readings, written_in_kanji):
    labels = {}
    for item in senses:
        if written_in_kanji and not applies(writing, item["appliesToKanji"]):
            continue
        if not any(applies(reading, item["appliesToKana"]) for reading in readings):
            continue
        for tag in item["partOfSpeech"]:
            label = "动词" if tag.startswith(("v1", "v2", "v4", "v5", "vs", "vk")) else POS.get(tag)
            if label:
                labels[label] = None
    return list(labels)[:3]


def load_readings(path, words):
    readings = {}
    with tarfile.open(path, "r:gz") as archive:
        with archive.extractfile(JMDICT_MEMBER) as source:
            entries = json.load(source)["words"]
    for entry in entries:
        for written_in_kanji, spellings in [(True, entry["kanji"]), (False, entry["kana"])]:
            for spelling in spellings:
                text = spelling["text"]
                word = normalize(text)
                if word not in words:
                    continue
                kana = [item for item in entry["kana"]
                        if applies(text, item["appliesToKanji"])] if written_in_kanji else [spelling]
                if not kana:
                    continue
                kana.sort(key=lambda item: not item["common"])
                concrete_readings = list(dict.fromkeys(item["text"] for item in kana))
                rank = (spelling["common"], any(item["common"] for item in kana))
                previous = readings.get(word)
                if previous is None or rank > previous[0]:
                    labels = parts_of_speech(entry["sense"], text, concrete_readings, written_in_kanji)
                    readings[word] = (rank, concrete_readings, labels)
    return readings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("glosses", type=Path)
    parser.add_argument("jmdict", type=Path)
    args = parser.parse_args()
    verify(args.glosses, GLOSSES_SHA256)
    verify(args.jmdict, JMDICT_SHA256)
    words = load_glosses(args.glosses)
    readings = load_readings(args.jmdict, words)
    rows = []
    for word, glosses in words.items():
        _, kana, pos = readings.get(word, (None, [], []))
        rows.append([word, kana, list(glosses), pos])
    OUTPUT.write_bytes(gzip.compress(json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0))
    print(f"Imported {len(rows):,} entries with {len(readings):,} JMdict reading matches.")


if __name__ == "__main__":
    main()
