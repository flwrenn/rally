"""Every fixture is invented. Each test also asserts that no value from a fixture reaches the output."""

import csv
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

SCRIPT = Path(__file__).with_name("export_structure.py")

LONG_CSV = """\
title,start_time,end_time,exercise_title,set_index,weight_kg,reps,rpe,workout_id,description
FAKE Upper Body Alpha,2031-02-03 07:08:09+02:00,2031-02-03 08:19:41+02:00,FAKE Kettlebell Swirl,0,61.75,8,7.5,fake-wid-0001,FAKE-NOTE-ostrich
FAKE Upper Body Alpha,2031-02-03 07:08:09+02:00,2031-02-03 08:19:41+02:00,FAKE Kettlebell Swirl,1,63.25,6,,fake-wid-0001,FAKE-NOTE-ostrich
FAKE Upper Body Alpha,2031-02-03 07:08:09+02:00,2031-02-03 08:19:41+02:00,FAKE Cable Moonwalk,0,41.5,12,8,fake-wid-0001,FAKE-NOTE-ostrich
FAKE Legs Beta,2031-02-05 18:00:00+02:00,2031-02-05 19:02:33+02:00,FAKE Sled Lunge Zeta,0,143.25,5,,fake-wid-0002,
"""

WIDE_CSV = """\
Exercise,2031-02-03,2031-02-05,1f2e3d4c-aaaa-4bbb-8ccc-0123456789ab,Comment
FAKE Kettlebell Swirl,61.75x8,63.25x6,FAKE-UUID-CELL,FAKE-NOTE-heron
FAKE Cable Moonwalk,,41.5x12,,
"""

NESTED = {
    "workouts": [
        {
            "id": "fake-wid-0001",
            "title": "FAKE Upper Body Alpha",
            "start_time": "2031-02-03T07:08:09Z",
            "duration_seconds": 4292,
            "rating": 7,
            "exercises": [
                {
                    "title": "FAKE Kettlebell Swirl",
                    "notes": "",
                    "sets": [
                        {"index": 0, "weight_kg": 61.75, "reps": 8, "rpe": None},
                        {"index": 1, "weight_kg": 63.25, "reps": 6, "rpe": 9.5},
                    ],
                },
                {"title": "FAKE Cable Moonwalk", "sets": [{"index": 0, "weight_kg": 41.5, "reps": 12}]},
            ],
        },
        {"id": "fake-wid-0002", "title": "FAKE Legs Beta", "start_time": "2031-02-05T18:00:00", "exercises": []},
    ],
    "personal_records": {
        "2031-02-03": {"weight_kg": 777.5},
        "FAKE Squat Name Key": {"weight_kg": 888.25},
    },
}
NESTED_KEYS = ["2031-02-03", "FAKE Squat Name Key"]

OVERLAP_JSON = {
    "workouts": [
        {"id": "fake-wid-0002", "title": "FAKE Legs Beta"},
        {"id": "fake-wid-0003", "title": "FAKE Pull Gamma"},
        {"id": "", "title": "FAKE Untitled Delta"},
    ]
}

IDS_A = "id,title\nfake-id-x1,FAKE One\nfake-id-x2,FAKE Two\nfake-id-x3,FAKE Three\n"
IDS_B = "id,title\nfake-id-x2,FAKE Two\nfake-id-x3,FAKE Three\nfake-id-x4,FAKE Four\nfake-id-x5,FAKE Five\n"

JSON_LINES = '{"id": "fake-line-0001", "reps": 8}\n{"id": "fake-line-0002", "reps": 9, "weight": 55.5}\n'


def csv_values(text):
    rows = list(csv.reader(io.StringIO(text)))
    return [cell for row in rows[1:] for cell in row]


def json_values(data):
    if isinstance(data, dict):
        return [v for value in data.values() for v in json_values(value)]
    if isinstance(data, list):
        return [v for value in data for v in json_values(value)]
    return [] if data is None or isinstance(data, bool) else [str(data)]


class ExportStructureTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)
        self.secrets = {self.dir.name}

    def tearDown(self):
        self.dir.cleanup()

    def csv_file(self, name, text):
        self.secrets.update(csv_values(text))
        return self.file(name, text.encode())

    def json_file(self, name, data, keys=()):
        self.secrets.update(json_values(data))
        self.secrets.update(keys)
        return self.file(name, json.dumps(data).encode())

    def file(self, name, raw):
        path = self.root / name
        path.write_bytes(raw)
        self.secrets.add(path.stem)
        return str(path)

    def run_tool(self, *args):
        before = sorted(os.listdir(self.root))
        result = subprocess.run(
            [sys.executable, "-I", "-B", str(SCRIPT), *args],
            cwd=self.root,
            capture_output=True,
            text=True,
            check=False,
        )
        output = result.stdout + result.stderr
        leaked = sorted(s for s in self.secrets if len(s) >= 3 and s in output)
        self.assertEqual(leaked, [], "a value from a fixture reached the output")
        self.assertEqual(sorted(os.listdir(self.root)), before, "the tool wrote a file")
        return result.returncode, output

    def test_long_csv_counts_filled_and_empty_cells(self):
        code, out = self.run_tool(self.csv_file("fake-owner-name-workouts.csv", LONG_CSV))
        self.assertEqual(code, 0)
        self.assertIn("Format: CSV, comma-separated.", out)
        self.assertIn("| row | 4 rows |", out)
        self.assertIn("| row | rpe | 2 | 2 | 0 | 2 |", out)
        self.assertIn("| row | description | 3 | 1 | 0 | 1 |", out)
        self.assertIn("| row | start_time | 4 | 0 | 0 | 2 | datetime with offset 4 |", out)
        self.assertIn("| row | weight_kg | 4 | 0 | 0 | 4 | decimal 4 |", out)
        self.assertIn("| Whole-session effort, 0 to 10 |", out)

    def test_level_option_finds_workout_exercise_and_set_columns(self):
        path = self.csv_file("fake-long.csv", LONG_CSV)
        code, out = self.run_tool(path, "--level", "workout=workout_id", "--level", "exercise=exercise_title")
        self.assertEqual(code, 0)
        self.assertIn("| workout | 2 groups |", out)
        self.assertIn("| exercise | 3 groups |", out)
        self.assertIn("| row | 4 rows |", out)
        for level, name in [
            ("workout", "title"),
            ("workout", "start_time"),
            ("workout", "description"),
            ("exercise", "exercise_title"),
            ("row", "set_index"),
            ("row", "reps"),
        ]:
            self.assertIn(f"| {level} | {name} |", out)

    def test_wide_csv_masks_headers_that_look_like_values(self):
        code, out = self.run_tool(self.csv_file("fake-wide.csv", WIDE_CSV))
        self.assertEqual(code, 0)
        for header in ["2031-02-03", "2031-02-05", "1f2e3d4c"]:
            self.assertNotIn(header, out)
        self.assertIn("| row | (masked column 2) | 1 | 1 | 0 |", out)
        self.assertIn("| row | (masked column 4) |", out)
        self.assertIn("3 column names looked like dates", out)
        self.assertIn("wide layout", out)
        self.assertIn("custom exercise", out)

    def test_nested_json_reports_each_level(self):
        code, out = self.run_tool(self.json_file("fake-export.json", NESTED, NESTED_KEYS))
        self.assertEqual(code, 0)
        self.assertIn("Format: JSON.", out)
        self.assertIn("| (top) | 1 records |", out)
        self.assertIn("| workouts[] | 2 records |", out)
        self.assertIn("| workouts[].exercises[] | 2 records |", out)
        self.assertIn("| workouts[].exercises[].sets[] | 3 records |", out)
        self.assertIn("| personal_records.{*} | 2 records |", out)
        self.assertIn("| workouts[].exercises[].sets[] | workouts[].exercises[].sets[].rpe | 1 | 1 | 1 |", out)
        self.assertIn("| workouts[] | workouts[].rating | 1 | 0 | 1 |", out)
        self.assertIn("| workouts[] | workouts[].exercises | 1 | 1 | 0 |", out)
        self.assertIn("datetime with offset 1, datetime without offset 1", out)

    def test_two_csv_files_share_identifiers_as_counts(self):
        a = self.csv_file("fake-a.csv", IDS_A)
        b = self.csv_file("fake-b.csv", IDS_B)
        code, out = self.run_tool(a, b, "--id", "id")
        self.assertEqual(code, 0)
        self.assertIn("## File 2", out)
        self.assertIn("In both files: 2", out)
        self.assertIn("Only in file 1: 1", out)
        self.assertIn("Only in file 2: 2", out)

    def test_csv_and_json_share_identifiers_under_different_names(self):
        a = self.csv_file("fake-long.csv", LONG_CSV)
        b = self.json_file("fake-other.json", OVERLAP_JSON)
        code, out = self.run_tool(a, b, "--id", "workout_id", "--id", "workouts[].id")
        self.assertEqual(code, 0)
        self.assertIn("File 2: 2 filled, 1 empty, 2 distinct.", out)
        self.assertIn("In both files: 1", out)
        self.assertIn("Only in file 1: 1", out)
        self.assertIn("Only in file 2: 1", out)

    def test_unknown_identifier_field_is_named_by_file_number_only(self):
        a = self.csv_file("fake-a.csv", IDS_A)
        b = self.csv_file("fake-b.csv", IDS_B)
        code, out = self.run_tool(a, b, "--id", "missing_field")
        self.assertEqual(code, 0)
        self.assertIn("The identifier field given for file 1 is not a field there.", out)

    def test_json_lines(self):
        self.secrets.update(["fake-line-0001", "fake-line-0002", "55.5"])
        code, out = self.run_tool(self.file("fake-lines.json", JSON_LINES.encode()))
        self.assertEqual(code, 0)
        self.assertIn("Format: JSON lines.", out)
        self.assertIn("| [] | [].weight | 1 | 0 | 1 |", out)

    def test_zip_archive_is_named_and_not_read(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            archive.writestr("fake-inner-name.csv", LONG_CSV)
        self.secrets.update(csv_values(LONG_CSV) + ["fake-inner-name"])
        code, out = self.run_tool(self.file("fake-archive.zip", buffer.getvalue()))
        self.assertEqual(code, 1)
        self.assertIn("Not handled: the file is a zip archive", out)

    def test_other_formats_are_named_and_not_read(self):
        cases = [
            (b"\x00\x01FAKE-BINARY-CONTENT\x00", "a binary file"),
            (b"FAKE prose line one\nFAKE prose line two\n", "neither CSV nor JSON"),
            (b'{"title": "FAKE-BROKEN-VALUE", ', "JSON that does not parse"),
            (b"<html>FAKE-MARKUP</html>", "XML or HTML"),
            (b"%PDF-1.7 FAKE-PDF-BODY", "a PDF document"),
            (b"\xff\xfeF\x00A\x00K\x00E\x00\x00\xd8", "neither UTF-8 nor UTF-16"),
            (b"FAKE-LATIN1-\xe9\xe8,second\n", "neither UTF-8 nor UTF-16"),
        ]
        self.secrets.update(["FAKE-LATIN1-", "FAKE-BINARY-CONTENT", "FAKE prose", "FAKE-BROKEN-VALUE", "FAKE-MARKUP", "FAKE-PDF-BODY"])
        for raw, message in cases:
            with self.subTest(message=message):
                code, out = self.run_tool(self.file("fake-odd.bin", raw))
                self.assertEqual(code, 1)
                self.assertIn(message, out)

    def test_missing_file_does_not_echo_its_path(self):
        missing = str(self.root / "fake-missing-owner-file.csv")
        self.secrets.add("fake-missing-owner-file")
        code, out = self.run_tool(missing)
        self.assertEqual(code, 1)
        self.assertIn("Could not be opened (FileNotFoundError).", out)

    def test_bad_arguments_do_not_echo_paths(self):
        a = self.csv_file("fake-a.csv", IDS_A)
        for args in [(a, a, a), (a, "--id", "id"), (a, "--level", "no-equals-sign")]:
            with self.subTest(args=len(args)):
                code, out = self.run_tool(*args)
                self.assertEqual(code, 2)
                self.assertIn("The arguments are not valid.", out)


if __name__ == "__main__":
    unittest.main()
