# Export structure

`export_structure.py` prints the structure of one or two export files. It prints field names and counts, and never a value from the file. It is for the owner's private check of the Hevy export in [#23](https://github.com/flwrenn/rally/issues/23), which decides T4 in [`docs/DECISIONS.md`](../../docs/DECISIONS.md). It is not a data-source adapter, and nothing in the app calls it.

It needs Python 3.11 or newer and nothing else. It reads the files, writes only to the terminal, and uses no network.

## Run it

Only the owner runs it, on their own machine. Keep the export out of the repository.

```sh
python3 -I scripts/export-structure/export_structure.py ~/Downloads/workouts.csv
```

Give a second file to compare two exports, for example a CSV and a JSON file. Name the identifier field to count the identifiers that appear in both. Give `--id` twice if the field has a different name in each file. Copy the names from the first run's tables.

```sh
python3 -I scripts/export-structure/export_structure.py first.csv second.json --id workout_id --id 'workouts[].id'
```

A CSV file has one table, so the script cannot tell a workout column from a set column by itself. Name the columns that identify a workout, then the columns that identify an exercise within it. Each column is then labelled with the coarsest group that it never varies within. A column labelled `row` varies from row to row, as a set does.

```sh
python3 -I scripts/export-structure/export_structure.py workouts.csv --level workout=title,start_time --level exercise=exercise_title
```

## Read the output

- **Level.** In JSON, each list or map is a level, such as `workouts[]` or `workouts[].exercises[].sets[]`. In CSV, `row` unless `--level` is given.
- **Filled, Empty, Absent.** Entries with a value, entries present but blank or null, and entries missing from the record or row.
- **Distinct.** The number of different values. The values themselves are not shown.
- **Kinds.** How many values look like integers, decimals, dates, datetimes with or without an offset, clock times, durations, or text.

The output ends with a checklist of the items #23 asks for. Fill it by hand with field names and counts.

**Review the output before you share it.** Every name in it comes from the file. Column or key names that look like dates, numbers or identifiers are masked. A custom exercise name used as a column name, in a wide layout, cannot be detected and is printed.

## What it does not read

A zip archive (an `.xlsx` workbook is one), a gzip archive, a PDF, an SQLite database, XML or HTML, a binary file, and text that is neither UTF-8 nor UTF-16. It names the format and stops. Unzip an archive and pass the CSV or JSON inside.

## Test it

`pnpm check` runs the tests, which use invented files only:

```sh
python3 -B -m unittest discover -s scripts/export-structure
```
