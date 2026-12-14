"""Select high-frequency records from the pinned MIT-licensed ECDICT CSV."""

import argparse
import csv
import gzip
import hashlib
import heapq
import json
import re
from pathlib import Path

SOURCE_HASH = "d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc"
OUTPUT = Path(__file__).resolve().parent.parent / "data" / "ecdict.json.gz"
ENTRY_LIMIT = 30_000
PART_OF_SPEECH = re.compile(r"^([a-z]+\.)\s+(.+)$")
VALID_FORMS = {"p", "d", "i", "3", "r", "t", "s"}


def split_lines(value):
    return [line.strip() for line in value.replace("\\n", "\n").splitlines() if line.strip()]


def select_common_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            ranks = [int(row[key]) for key in ("frq", "bnc") if row[key].isdecimal() and int(row[key]) > 0]
            translations = [line for line in split_lines(row["translation"]) if not line.startswith("[网络]")]
            if ranks and translations and row["word"]:
                yield min(ranks), row, translations


def prepare_record(row, translations):
    meanings = []
    for line in dict.fromkeys(translations):
        match = PART_OF_SPEECH.match(line)
        meanings.append([match[1], match[2]] if match else ["", line])
    forms = []
    for change in row["exchange"].split("/"):
        form_type, _, variants = change.partition(":")
        if form_type in VALID_FORMS:
            forms.extend(form.strip() for form in variants.split(",") if form.strip())
    phonetic = row["phonetic"].strip().replace("'", "ˈ").replace(":", "ː")
    return [
        row["word"].strip(),
        phonetic,
        meanings,
        list(dict.fromkeys(split_lines(row["definition"]))),
        list(dict.fromkeys(forms)),
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_path", type=Path)
    args = parser.parse_args()
    with args.csv_path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != SOURCE_HASH:
            parser.exit(1, "ECDICT CSV checksum does not match the pinned source.\n")
    selected = heapq.nsmallest(
        ENTRY_LIMIT, select_common_rows(args.csv_path), key=lambda candidate: (candidate[0], candidate[1]["word"])
    )
    entries = [prepare_record(row, translations) for _, row, translations in selected]
    contents = json.dumps(entries, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    OUTPUT.write_bytes(gzip.compress(contents, compresslevel=9, mtime=0))
    print(f"Wrote {len(entries):,} entries to {OUTPUT}")


if __name__ == "__main__":
    main()
