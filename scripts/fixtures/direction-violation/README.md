# Planted direction violations

Each folder is a small workspace root that holds one kind of violation of boundary 12 in `docs/ARCHITECTURE.md`. `scripts/check.sh` runs `scripts/check-dependency-direction.ts` on every folder here and fails if the gate passes any of them.

`scripts/fixtures/direction-clean` is the opposite case. It is a root that uses every import the table allows, beside comments that quote the imports it forbids. `scripts/check.sh` fails if the gate rejects it.

These files are not workspace members. Biome, `tsc`, and Vitest never read them.

When you add a rule to the gate, add a folder here with one package that breaks only that rule.
