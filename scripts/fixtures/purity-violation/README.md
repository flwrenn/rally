# Planted purity violations

Each folder holds one kind of violation of boundary 1 in `docs/ARCHITECTURE.md`. `scripts/check.sh` runs `scripts/check-engine-purity.sh` on every `*/src` here and fails if the gate passes any of them.

These files are not workspace members. Biome, `tsc`, and Vitest never read them.

When you add a rule to the gate, add a folder here with one file that breaks only that rule.
