#!/usr/bin/env python3
"""Print the structure of one or two export files and never a value from them.

Built for the owner's private Hevy export trial (#23). README.md beside this file says how to run it.
"""

import argparse
import csv
import io
import json
import re
import sys
from collections import Counter
from dataclasses import dataclass, field

MASK = "{*}"
TOP = "(top)"
ROW = "row"

DATE = (
    r"(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}"
    r"|\d{1,2} [A-Za-z]{3,9},? \d{4}|[A-Za-z]{3,9} \d{1,2},? \d{4})"
)
CLOCK = r"\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:\s?[AaPp][Mm])?"
OFFSET = r"\s?(?:Z|[+-]\d{2}(?::?\d{2})?|UTC|GMT)"
# The first pattern that matches the whole value names its kind. The report asks
# whether a start time carries an offset, so that is its own kind.
KINDS = [
    (name, re.compile(pattern))
    for name, pattern in [
        ("integer", r"[+-]?\d+"),
        ("decimal", r"[+-]?(?:\d+[.,]\d*|[.,]\d+)"),
        ("boolean", r"(?i:true|false|yes|no)"),
        ("datetime with offset", DATE + r"(?:T|,?\s+)" + CLOCK + OFFSET),
        ("datetime without offset", DATE + r"(?:T|,?\s+)" + CLOCK),
        ("date", DATE),
        ("clock or hh:mm:ss", CLOCK + f"(?:{OFFSET})?"),
        (
            "duration text",
            r"(?i:P(?=\d|T\d)(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d+)?S)?)?"
            r"|(?:\d+\s*(?:h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?)\s*)+)",
        ),
    ]
]
# A name that holds a date, a number or an identifier is a value, not a field name.
VALUE_LIKE = re.compile(r"\d{4}|^[\d\s:./+-]+$|[0-9a-f]{8}-[0-9a-f]{4}|@", re.IGNORECASE)
CONTROL = re.compile(r"[\x00-\x1f\x7f]+")

WARNING = """\
Review this output before you share it. Every name below comes from the file.
Names that look like dates, numbers or identifiers are masked. A custom exercise
name used as a column or key name cannot be detected, and it is printed as it is.
"""

CHECKLIST = """\
## Report checklist

Fill each row by hand from the tables above: a field name and its counts, or "none".
Do not copy a value from the file.

| Item | Field | Filled | Empty or absent | Note |
|---|---|---|---|---|
| Session date | | | | |
| Start time | | | | offset or zone: yes or no |
| Duration | | | | a field, or only derivable |
| Workout title | | | | |
| Exercise name | | | | |
| Sets | | | | one entry per set, or a count |
| Reps | | | | |
| Weight | | | | |
| Weight unit | | | | a field, part of a name, or none |
| Reps in reserve | | | | |
| Per-set effort rating | | | | |
| Whole-session effort, 0 to 10 | | | | |
| Workout identifier | | | | |
"""


class Unsupported(Exception):
    """The file is not one this tool reads. The message never quotes the file."""


def kind_of(value):
    if value is None:
        return None
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "decimal"
    if isinstance(value, (list, dict)):
        return ("list" if isinstance(value, list) else "object") if value else None
    text = str(value).strip()
    if not text:
        return None
    for name, pattern in KINDS:
        if pattern.fullmatch(text):
            return name
    return "text"


@dataclass
class Stat:
    level: str
    filled: int = 0
    empty: int = 0
    kinds: Counter = field(default_factory=Counter)
    distinct: set = field(default_factory=set)

    def add(self, value):
        kind = kind_of(value)
        if kind is None:
            self.empty += 1
            return
        self.filled += 1
        self.kinds[kind] += 1
        if kind not in ("list", "object"):
            self.distinct.add(str(value).strip())


@dataclass
class Shape:
    format: str
    levels: dict = field(default_factory=dict)
    fields: dict = field(default_factory=dict)
    notes: list = field(default_factory=list)
    columns: list = field(default_factory=list)
    rows: list = field(default_factory=list)

    def stat(self, name, level):
        return self.fields.setdefault(name, Stat(level))


def masked_key(key, strict):
    # JSON keys are identifiers, so whitespace there suggests a name the user typed.
    # CSV headers often hold spaces, so only a value-like header is masked.
    return key == "" or bool(VALUE_LIKE.search(key)) or (strict and bool(re.search(r"\s", key)))


def join(prefix, name):
    return f"{prefix}.{name}" if prefix else name


def walk_items(shape, items, level):
    shape.levels[level] = shape.levels.get(level, 0) + len(items)
    for item in items:
        if isinstance(item, dict):
            walk_record(shape, item, level, level)
        elif isinstance(item, list):
            shape.stat(level, level).add(item)
            walk_items(shape, item, level + "[]")
        else:
            shape.stat(level, level).add(item)


def walk_record(shape, record, level, prefix):
    mapped = []
    for key, value in record.items():
        if masked_key(str(key), strict=True):
            mapped.append(value)
            continue
        name = join(prefix, CONTROL.sub(" ", str(key)))
        shape.stat(name, level).add(value)
        if isinstance(value, dict):
            walk_record(shape, value, level, name)
        elif isinstance(value, list):
            walk_items(shape, value, name + "[]")
    # Entries under masked keys are records of a map, so they get a level of their own.
    if mapped:
        walk_items(shape, mapped, join(prefix, MASK))


def read_json(data, form):
    shape = Shape(form)
    if isinstance(data, list):
        walk_items(shape, data, "[]")
    elif isinstance(data, dict):
        shape.levels[TOP] = 1
        walk_record(shape, data, TOP, "")
    else:
        raise Unsupported("JSON whose top is a single value, not an object or a list")
    return shape


def column_names(header):
    names, seen, masked = [], set(), 0
    for i, raw in enumerate(header, start=1):
        name = CONTROL.sub(" ", raw).strip()
        if not name:
            name = f"(unnamed column {i})"
        elif masked_key(name, strict=False):
            name = f"(masked column {i})"
            masked += 1
        elif name in seen:
            name = f"{name} (column {i})"
        seen.add(name)
        names.append(name)
    return names, masked


def read_csv(text, delimiter, label):
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    header = next(reader, None)
    if not header:
        raise Unsupported("a CSV file with no header row")
    names, masked = column_names(header)
    shape = Shape(f"CSV, {label}-separated", columns=names)
    blank = longer = 0
    for row in reader:
        if not row:
            blank += 1
            continue
        shape.rows.append(row)
        longer += len(row) > len(names)
        for i, name in enumerate(names):
            stat = shape.stat(name, ROW)
            if i < len(row):
                stat.add(row[i])
    shape.levels[ROW] = len(shape.rows)
    if masked:
        shape.notes.append(
            f"{masked} column names looked like dates, numbers or identifiers and are masked. "
            "The file may be in a wide layout, one column per exercise or per day."
        )
    if longer:
        shape.notes.append(f"{longer} rows have more cells than the header has names.")
    if blank:
        shape.notes.append(f"{blank} blank lines were skipped.")
    return shape


DELIMITERS = {",": "comma", ";": "semicolon", "\t": "tab", "|": "pipe"}
SIGNATURES = [
    (b"PK\x03\x04", "a zip archive (an .xlsx workbook is one too). Unzip it and pass the CSV or JSON inside"),
    (b"PK\x05\x06", "an empty zip archive"),
    (b"\x1f\x8b", "a gzip archive. Decompress it and pass the file inside"),
    (b"%PDF", "a PDF document"),
    (b"SQLite format 3", "an SQLite database"),
]


def decode(raw):
    for signature, what in SIGNATURES:
        if raw.startswith(signature):
            raise Unsupported(what)
    utf16 = raw.startswith((b"\xff\xfe", b"\xfe\xff"))
    if not utf16 and b"\x00" in raw[:4096]:
        raise Unsupported("a binary file")
    try:
        return raw.decode("utf-16" if utf16 else "utf-8-sig")
    except UnicodeDecodeError:
        raise Unsupported("text that is neither UTF-8 nor UTF-16") from None


def read(raw):
    text = decode(raw)
    start = text.lstrip()[:1]
    if not start:
        raise Unsupported("an empty file")
    if start in "{[":
        try:
            return read_json(json.loads(text), "JSON")
        except json.JSONDecodeError as error:
            if error.msg != "Extra data":
                raise Unsupported(
                    f"JSON that does not parse (line {error.lineno}, column {error.colno})"
                ) from None
        try:
            records = [json.loads(line) for line in text.splitlines() if line.strip()]
        except json.JSONDecodeError as error:
            raise Unsupported(f"JSON lines that do not parse (line {error.lineno})") from None
        shape = Shape("JSON lines")
        walk_items(shape, records, "[]")
        return shape
    if start == "<":
        raise Unsupported("XML or HTML")
    sample = text[:65536]
    try:
        delimiter = csv.Sniffer().sniff(sample, delimiters="".join(DELIMITERS)).delimiter
    except csv.Error:
        first = sample.splitlines()[0]
        counts = {d: first.count(d) for d in DELIMITERS}
        delimiter = max(counts, key=counts.get)
        if not counts[delimiter]:
            raise Unsupported("text that is neither CSV nor JSON") from None
    return read_csv(text, delimiter, DELIMITERS[delimiter])


def parse_level(spec):
    label, sep, columns = spec.partition("=")
    names = [c.strip() for c in columns.split(",") if c.strip()]
    if not sep or not label.strip() or not names:
        raise ValueError
    return label.strip(), names


def apply_levels(shape, specs, index):
    """Label each CSV column with the coarsest group it never varies within."""
    position = {name: i for i, name in enumerate(shape.columns)}
    missing = [n for _, names in specs for n in names if n not in position]
    if missing:
        shape.notes.append(
            f"--level was not applied to file {index}: {len(missing)} of its fields are not columns here."
        )
        return
    key, levels = [], {}
    labelled = set()
    for label, names in specs:
        key += [position[n] for n in names]
        groups = {}
        for row in shape.rows:
            cells = [row[i] if i < len(row) else None for i in range(len(shape.columns))]
            seen = groups.setdefault(tuple(cells[i] for i in key), [set() for _ in shape.columns])
            for i, cell in enumerate(cells):
                seen[i].add(cell)
        levels[label] = len(groups)
        for i, name in enumerate(shape.columns):
            if name not in labelled and all(len(seen[i]) <= 1 for seen in groups.values()):
                shape.fields[name].level = label
                labelled.add(name)
    levels[ROW] = shape.levels[ROW]
    shape.levels = levels


def cell(text):
    return text.replace("|", "\\|")


def render(index, shape, out):
    out(f"## File {index}\n")
    out(f"Format: {shape.format}.\n")
    tabular = shape.format.startswith("CSV")
    out("| Level | Count |")
    out("|---|---|")
    for level, count in shape.levels.items():
        noun = "records" if not tabular else "rows" if level == ROW else "groups"
        out(f"| {cell(level)} | {count} {noun} |")
    out("")
    order = list(shape.levels)
    out("| Level | Field | Filled | Empty | Absent | Distinct | Kinds |")
    out("|---|---|---|---|---|---|---|")
    for name, stat in sorted(shape.fields.items(), key=lambda item: order.index(item[1].level)):
        # A CSV cell is absent when its row is short, whatever group the column belongs to.
        records = shape.levels[ROW] if tabular else shape.levels[stat.level]
        absent = records - stat.filled - stat.empty
        kinds = ", ".join(f"{kind} {n}" for kind, n in stat.kinds.most_common()) or "none"
        out(
            f"| {cell(stat.level)} | {cell(name)} | {stat.filled} | {stat.empty} | {absent} "
            f"| {len(stat.distinct)} | {kinds} |"
        )
    out("")
    for note in shape.notes:
        out(f"Note: {note}\n")


def render_overlap(shapes, names, out):
    out("## Identifiers in both files\n")
    stats = []
    for index, (shape, name) in enumerate(zip(shapes, names), start=1):
        stat = shape.fields.get(name)
        if stat is None:
            out(f"The identifier field given for file {index} is not a field there.\n")
            return
        out(f"File {index}: {stat.filled} filled, {stat.empty} empty, {len(stat.distinct)} distinct.")
        stats.append(stat.distinct)
    first, second = stats
    out("")
    out(f"In both files: {len(first & second)}")
    out(f"Only in file 1: {len(first - second)}")
    out(f"Only in file 2: {len(second - first)}\n")


class Parser(argparse.ArgumentParser):
    def error(self, message):
        # argparse quotes the offending argument, which may be a path.
        self.print_usage(sys.stderr)
        print("The arguments are not valid. Run with --help.", file=sys.stderr)
        sys.exit(2)


def run(argv):
    parser = Parser(
        description="Print the structure of one or two export files: field names and counts, never a value."
    )
    parser.add_argument("files", nargs="+", metavar="FILE", help="one or two CSV or JSON export files")
    parser.add_argument(
        "--id",
        action="append",
        default=[],
        metavar="FIELD",
        help="identifier field to compare across two files; give it twice if the names differ",
    )
    parser.add_argument(
        "--level",
        action="append",
        default=[],
        metavar="NAME=FIELD[,FIELD]",
        help="CSV only: the columns that identify one group, coarsest first, e.g. workout=... then exercise=...",
    )
    args = parser.parse_args(argv)
    if len(args.files) > 2 or len(args.id) > 2 or (args.id and len(args.files) != 2):
        parser.error("")
    try:
        specs = [parse_level(spec) for spec in args.level]
    except ValueError:
        parser.error("")

    out = print
    out("# Export structure\n")
    out(WARNING)
    shapes, failed = [], False
    for index, path in enumerate(args.files, start=1):
        try:
            with open(path, "rb") as handle:
                raw = handle.read()
        except OSError as error:
            out(f"## File {index}\n\nCould not be opened ({type(error).__name__}).\n")
            failed = True
            continue
        try:
            shape = read(raw)
        except Unsupported as reason:
            out(f"## File {index}\n\nNot handled: the file is {reason}.\n")
            failed = True
            continue
        if specs and shape.format.startswith("CSV"):
            apply_levels(shape, specs, index)
        elif specs:
            shape.notes.append("--level applies to CSV only. JSON levels come from its nesting.")
        render(index, shape, out)
        shapes.append(shape)
    if args.id:
        if len(shapes) == 2:
            render_overlap(shapes, [args.id[0], args.id[-1]], out)
        else:
            out("## Identifiers in both files\n\nSkipped: both files must be readable.\n")
    out(CHECKLIST)
    return 1 if failed else 0


def main(argv=None):
    try:
        return run(argv)
    except Exception as error:
        # A traceback or an exception message can quote the file.
        print(f"Stopped on an unexpected {type(error).__name__}. Nothing from the file is shown.", file=sys.stderr)
        return 3


if __name__ == "__main__":
    sys.exit(main())
