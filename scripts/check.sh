#!/bin/sh
# Commit messages are checked over $CHECK_RANGE, default origin/main..HEAD. Set it empty to skip.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
step() { printf '\n==> %s\n' "$*"; }

# `next build` sends usage telemetry unless told not to, and docs/CONVENTIONS.md
# says this command never needs the network.
export NEXT_TELEMETRY_DISABLED=1

step "Lint and format (Biome)"
pnpm lint

step "Typecheck"
pnpm typecheck

step "Test"
pnpm test

step "Review check (offline)"
python3 -B -m unittest discover -s .github/review

step "Engine purity"
scripts/check-engine-purity.sh packages/engine/src

# A gate that has never been seen to fail is not a gate. Each case holds one kind
# of violation, so a rule that stops matching fails here instead of hiding behind the others.
step "Engine purity gate rejects planted violations"
for case_dir in scripts/fixtures/purity-violation/*/src; do
	# Exit 1 is a rejection. Exit 2 is a bad invocation, which proves nothing.
	code=0
	scripts/check-engine-purity.sh "$case_dir" >/dev/null 2>&1 || code=$?
	if [ "$code" -ne 1 ]; then
		echo "The purity gate exited $code for $case_dir, which holds a planted violation. It must exit 1." >&2
		exit 1
	fi
	echo "rejected: $case_dir"
done

step "Rule table"
node scripts/check-rule-table.ts

step "Rule table gate rejects a changed document"
changed_rules=$(mktemp)
rejects() {
	code=0
	node scripts/check-rule-table.ts "$changed_rules" >/dev/null 2>&1 || code=$?
	if [ "$code" -ne 1 ]; then
		echo "The rule table gate exited $code for a document with $1. It must exit 1." >&2
		exit 1
	fi
	echo "rejected: $1"
}
l4='| Convention | Coaching convention | None |'
sed "s/$l4/| Trial evidence | Coaching convention | None |/" docs/RULES.md >"$changed_rules"
rejects "a raised evidence grade"
sed "s/$l4/| Convention | Design choice | None |/" docs/RULES.md >"$changed_rules"
rejects "another basis"
awk '1; /^\| L5 \|/ { print "| **L6** | A new limit. | Convention | Design choice | None |" }' \
	docs/RULES.md >"$changed_rules"
rejects "a rule that the engine lacks"
awk '1; /^\| L4 \|/' docs/RULES.md >"$changed_rules"
rejects "a rule that stands there twice"
awk '1; /^- \*\*English:\*\* / { print "- **English:** dizzy spell" }' docs/RULES.md >"$changed_rules"
rejects "a second list of words"
awk '1; /^\| L4 \|/ { print substr($0, 3, length($0) - 4) }' docs/RULES.md >"$changed_rules"
rejects "a repeated rule without the outer pipes"
awk '1; /^- \*\*English:\*\* / { print "  * **English:** dizzy spell" }' docs/RULES.md >"$changed_rules"
rejects "a second list of words with another bullet"
rm -f "$changed_rules"

step "Dependency direction"
node scripts/check-dependency-direction.ts

# The clean root uses every import the table allows, so a gate that rejects everything fails here.
step "Dependency direction gate accepts what the table allows"
node scripts/check-dependency-direction.ts scripts/fixtures/direction-clean

step "Dependency direction gate rejects planted violations"
for case_dir in scripts/fixtures/direction-violation/*/; do
	code=0
	report=$(node scripts/check-dependency-direction.ts "$case_dir" 2>&1) || code=$?
	if [ "$code" -ne 1 ]; then
		echo "The direction gate exited $code for $case_dir, which holds a planted violation. It must exit 1." >&2
		exit 1
	fi
	# A crash exits 1 too, and proves nothing about the rule.
	if ! printf '%s' "$report" | grep -q '^dependency-direction: FAILED'; then
		echo "The direction gate exited 1 for $case_dir without reporting a violation:" >&2
		printf '%s\n' "$report" >&2
		exit 1
	fi
	echo "rejected: $case_dir"
done

# The linter bans what the direction gate cannot follow: any reference to
# require or createRequire, and an import whose target is computed. Biome skips
# scripts/fixtures, so each planted file is copied to a folder it reads, and
# linted with the repo's own config. The folder is new each run, so that
# nothing of the user's is overwritten.
step "Lint plugins reject planted violations"
planted_folder=$(mktemp -d scripts/lint/planted.XXXXXX)
trap 'rm -rf "$planted_folder"' EXIT
planted=$planted_folder/planted.ts
for case_file in scripts/fixtures/lint-violation/*.ts; do
	cp "$case_file" "$planted"
	if report=$(pnpm exec biome lint "$planted" 2>&1); then
		echo "Biome passed $case_file, which holds a planted violation." >&2
		exit 1
	fi
	# A failure for any other reason proves nothing about the plugins.
	if ! printf '%s' "$report" | grep -q ' plugin '; then
		echo "Biome failed $case_file, and not through a plugin:" >&2
		printf '%s\n' "$report" >&2
		exit 1
	fi
	echo "rejected: $case_file"
done

step "Lint plugins accept ordinary code"
cp scripts/fixtures/lint-clean/index.ts "$planted"
pnpm exec biome lint "$planted"
rm -rf "$planted_folder"

step "Build"
pnpm build

range=${CHECK_RANGE-origin/main..HEAD}
if [ "${CHECK_RANGE+set}" != set ] && ! git rev-parse --verify --quiet origin/main >/dev/null; then
	step "Commit messages (skipped: there is no origin/main to compare with yet)"
	range=
fi
# GitHub sends an all-zero "before" for the first push to a branch. With no base,
# every commit reachable from the pushed head is new.
zero=0000000000000000000000000000000000000000
case $range in
"$zero"..*) range=${range#"$zero"..} ;;
esac
if [ -n "$range" ]; then
	step "Commit messages ($range)"
	scripts/commit-lint.sh "$range"
fi

printf '\nAll checks passed.\n'
