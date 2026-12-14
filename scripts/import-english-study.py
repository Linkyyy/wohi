"""Attach Open English WordNet and CEFR reference metadata to Wohi headwords."""

import argparse
import csv
from collections import defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import re
import unicodedata
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
HASHES = (
    "4be64823834af267cb311995bcd46fca7a64f1c7d5b5f21c3fd747f78b861c5c",
    "b0dd3c635f1c9a4fdf1490c7e5b7c48e8bbe55b652ad0c9860a95f98e10ae498",
    "18c33a407f2f89f7b8de9671c6d45fe3ea0bce45e7d2d7dcaab48d73e0f7b380"
)
POS = {"n": "n.", "v": "v.", "a": "adj.", "s": "adj.", "r": "adv."}
RELATIONS = {"antonym": "antonym", "similar": "see_also", "also": "see_also", "hypernym": "see_also"}


def clean(text):
    return " ".join(unicodedata.normalize("NFKC", text).split())


def local_words():
    words = {}
    for word, _, _, _, forms in json.loads(gzip.decompress((ROOT / "data/ecdict.json.gz").read_bytes())):
        words[clean(word)] = forms
    for entry in json.loads((ROOT / "data/featured.json").read_text(encoding="utf-8")):
        words.setdefault(clean(entry["word"]), []).extend(entry.get("forms", []))
    return words


def read_levels(paths, words):
    levels = defaultdict(set)
    for path in paths:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                for spelling in row["headword"].split("/"):
                    spelling = clean(spelling)
                    if spelling in words and re.fullmatch("[ABC][12]", row["CEFR"]):
                        levels[spelling].add(row["CEFR"])
    return levels


def attach_wordnet(path, words):
    with gzip.open(path) as stream:
        lexicon = ET.parse(stream).getroot().find("Lexicon")
    by_word = defaultdict(list)
    by_sense = {}
    members = defaultdict(list)
    for lexical in lexicon.findall("LexicalEntry"):
        lemma = lexical.find("Lemma")
        word = clean(lemma.attrib["writtenForm"])
        if word not in words:
            continue
        for sense in lexical.findall("Sense"):
            by_word[word].append((lemma.attrib["partOfSpeech"], sense))
            by_sense[sense.attrib["id"]] = word
            members[sense.attrib["synset"]].append(word)

    synsets = {item.attrib["id"]: item for item in lexicon.findall("Synset")}
    for word, senses in by_word.items():
        forms = dict.fromkeys([word, *words[word]])
        pattern = re.compile(r"(?<![\w-])(?:" + "|".join(re.escape(form) for form in forms) + r")(?![\w-])", re.I)
        parts, examples, related = {}, {}, defaultdict(dict)
        for part, sense in senses:
            if part in POS:
                parts[POS[part]] = None
            synset = synsets[sense.attrib["synset"]]
            for example in synset.findall("Example"):
                line = clean(example.text or "")
                if 14 <= len(line) <= 180 and pattern.search(line) and len(line.split()) >= 4:
                    examples[line] = None
            for sibling in members[sense.attrib["synset"]]:
                if sibling.casefold() != word.casefold():
                    related["synonym"][sibling] = None
            for relation in sense.findall("SenseRelation") + synset.findall("SynsetRelation"):
                kind = RELATIONS.get(relation.attrib["relType"])
                if not kind:
                    continue
                destination = relation.attrib["target"]
                siblings = [by_sense[destination]] if destination in by_sense else members.get(destination, [])
                for sibling in siblings:
                    if sibling.casefold() != word.casefold():
                        related[kind][sibling] = None
        links = [(sibling, kind) for kind, maximum in (("antonym", 3), ("synonym", 4), ("see_also", 2))
                 for sibling in list(related[kind])[:maximum]]
        yield word, (list(parts), list(examples)[:1], links)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wordnet", type=Path)
    parser.add_argument("cefrj", type=Path)
    parser.add_argument("octanove", type=Path)
    args = parser.parse_args()
    for path, expected in zip((args.wordnet, args.cefrj, args.octanove), HASHES):
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                parser.exit(1, f"Unexpected checksum for {path}\n")
    words = local_words()
    levels = read_levels((args.cefrj, args.octanove), words)
    wordnet = dict(attach_wordnet(args.wordnet, words))
    rows = [[word, *wordnet.get(word, ([], [], [])), sorted(levels[word])] for word in sorted(wordnet.keys() | levels.keys())]
    encoded = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    (ROOT / "data/english-study.json.gz").write_bytes(gzip.compress(encoded, compresslevel=9, mtime=0))
    print(f"Wrote reference metadata for {len(rows):,} headwords.")


if __name__ == "__main__":
    main()
