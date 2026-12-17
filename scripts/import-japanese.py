"""Build the Japanese–Chinese dataset and attach readings from JMdict."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
import tarfile
import unicodedata


GLOSSES_SHA256 = "cad1facae6bdc311867bca627bc2f526785d37e7f49c82ce9496f726c339cb4a"
JMDICT_SHA256 = "7c4b429dbfda6f48c7761657eed3bf98bb699c03372c9a6aa853cff72ce32823"
JLPT_SHA256 = "7cccbbc9559d056526f122dff17c24dc80cfc4c607bdd1b26db0dc5238baabca"
JMDICT_MEMBER = "jmdict-examples-eng-3.6.2.json"
OUTPUT = Path(__file__).resolve().parents[1] / "data" / "japanese.json.gz"
POS = {
    "n": "名词", "n-pr": "专有名词", "pn": "代词", "adj-i": "い形容词", "adj-na": "な形容词",
    "adj-no": "名词修饰语", "adv": "副词", "adv-to": "副词", "conj": "连词", "prt": "助词",
    "aux-adj": "助动形容词", "ctr": "量词", "cop": "判断词", "adj-pn": "连体词",
    "num": "数词", "n-adv": "副词性名词", "n-t": "时间名词",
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


def kana_key(text):
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in normalize(text))


def verb_label(tag):
    if tag in ("v1", "v1-s"):
        return "一段动词"
    if tag.startswith("v5"):
        return "五段动词"
    if tag in ("vs", "vs-i", "vs-s", "vs-c"):
        return "サ变动词"
    if tag == "vk":
        return "カ变动词"
    if tag.startswith(("v2", "v4")) or tag in ("vz", "vr", "vn", "v-unspec"):
        return "动词"
    return POS.get(tag)


def sense_details(senses, word, readings, written_in_kanji, words):
    labels = {}
    relations = {}
    examples = {}
    for sense in senses:
        if written_in_kanji and not applies(word, sense["appliesToKanji"]):
            continue
        if not any(applies(reading, sense["appliesToKana"]) for reading in readings):
            continue
        tags = sense["partOfSpeech"]
        transit = "自他两用" if "vi" in tags and "vt" in tags else "自动词" if "vi" in tags else "他动词" if "vt" in tags else ""
        for tag in tags:
            label = verb_label(tag)
            if label:
                if label.endswith("动词") and label != "助动词" and transit:
                    label = f"{label}（{transit}）"
                labels[label] = None
        for field, relation in (("antonym", "antonym"), ("related", "see_also")):
            for target in sense[field]:
                if isinstance(target[0], str):
                    text = normalize(target[0])
                    if text != normalize(word) and text in words:
                        relations[(text, relation)] = None
        for example in sense.get("examples", []):
            phrases = {item["lang"]: item["text"] for item in example["sentences"]}
            source = example["source"]
            ja, en = phrases.get("jpn"), phrases.get("eng")
            if ja and en and len(ja) <= 140 and len(en) <= 300 and source["type"] == "tatoeba":
                examples.setdefault(ja, [ja, en, str(source["value"])])
    return list(labels), list(relations), sorted(examples.values(), key=lambda row: len(row[0]))[:1]


def load_readings(path, words):
    readings = {}
    common = {}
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
                # The same spelling can occur in separate entries (人, ひと and じん).
                # Keep frequency signals for every reading, independently of the
                # default entry chosen for unaligned Chinese glosses.
                if spelling["common"]:
                    for item in kana:
                        if item["common"]:
                            common.setdefault(word, {})[kana_key(item["text"])] = None
                rank = (spelling["common"], any(item["common"] for item in kana))
                previous = readings.get(word)
                if previous is None or rank > previous[0]:
                    labels, relations, examples = sense_details(entry["sense"], text, concrete_readings, written_in_kanji, words)
                    keys = {kana_key(reading) for reading in concrete_readings}
                    variants = (normalize(item["text"]) for item in entry["kanji"]
                                if "sK" not in item["tags"] and any(
                                    applies(item["text"], reading["appliesToKanji"]) and kana_key(reading["text"]) in keys
                                    for reading in entry["kana"]))
                    for variant in dict.fromkeys(variants):
                        if variant != word and variant in words and len(relations) < 8:
                            relations.append((variant, "variant"))
                    readings[word] = (rank, concrete_readings, labels, relations[:8], examples)
    return readings, common


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("glosses", type=Path)
    parser.add_argument("jmdict", type=Path)
    parser.add_argument("jlpt", type=Path)
    args = parser.parse_args()
    verify(args.glosses, GLOSSES_SHA256)
    verify(args.jmdict, JMDICT_SHA256)
    words = load_glosses(args.glosses)
    verify(args.jlpt, JLPT_SHA256)
    levels = json.loads(args.jlpt.read_text(encoding="utf-8"))
    readings, common = load_readings(args.jmdict, words)
    rows = []
    for word, glosses in words.items():
        _, kana, pos, relations, examples = readings.get(word, (None, [], [], [], []))
        jlpt = {}
        for item in levels.get(word, []):
            if item["level"] in range(1, 6):
                jlpt.setdefault(kana_key(item["reading"]), []).append(f'N{item["level"]}')
        rows.append([word, kana, list(glosses), pos, relations, examples, jlpt, list(common.get(word, {}))])
    OUTPUT.write_bytes(gzip.compress(json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0))
    print(f"Imported {len(rows):,} entries with {len(readings):,} JMdict reading matches.")


if __name__ == "__main__":
    main()
