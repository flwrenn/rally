#!/usr/bin/env bash
#
# Enforces docs/ARCHITECTURE.md boundary 1 (decision D29): the engine imports
# nothing. A source file under DIR may import only relative paths, and a
# `*.test.ts` file may also import `vitest`. The package.json beside DIR must
# declare no dependencies.
#
# TypeScript 7 ships no JavaScript API to parse with, so this matches text. It
# is built to fail closed: comment stripping is narrow, so a comment it does not
# recognise can cause a false report but cannot hide an import, and a dynamic
# import or require passes only with a literal relative path.
#
# Usage:  scripts/check-engine-purity.sh DIR      (for example packages/engine/src)
# Exit:   0 clean, 1 violations found, 2 bad invocation.

set -uo pipefail

TARGET="${1:-}"
TARGET="${TARGET%/}"

if [ -z "$TARGET" ] || [ ! -d "$TARGET" ]; then
	printf 'usage: check-engine-purity.sh DIR (no such directory: %s)\n' "${TARGET:-<none>}" >&2
	exit 2
fi

status=0

report() { # <file> <line> <problem> <code>
	printf '  %s:%s: %s\n      %s\n' "$1" "$2" "$3" "$4" >&2
	status=1
}

# Lines are blanked, never deleted, so reported line numbers match the file.
# The `//` rule needs a separator before it so that "https://…" survives.
strip_comments() {
	sed -E \
		-e 's:^[[:space:]]*\*.*$::' \
		-e 's:/\*([^*]|\*+[^*/])*\*+/::g' \
		-e 's:^[[:space:]]*/\*.*$::' \
		-e 's:(^|[[:space:];,{}()])//.*$:\1:' \
		"$1"
}

# A keyword counts only when it is not part of a longer name or a member access.
BEFORE='(^|[^[:alnum:]_$.])'
STATIC="${BEFORE}(from|import)[[:space:]]*[\"'][^\"']*[\"']"
DYNAMIC="${BEFORE}(import|require)[[:space:]]*\\([^)]*\\)?"
RELATIVE_CALL="\\([[:space:]]*[\"']\\.\\.?/[^\"']*[\"'][[:space:]]*\\)\$"

while IFS= read -r file; do
	hits=$(strip_comments "$file" | grep -nEo "$STATIC|$DYNAMIC") || continue

	while IFS= read -r hit; do
		line=${hit%%:*}
		code=$(printf '%s' "${hit#*:}" | sed -E 's/^[^[:alpha:]]*//')

		case $code in
		*\(*)
			printf '%s' "$code" | grep -Eq "$RELATIVE_CALL" ||
				report "$file" "$line" "dynamic import or require of anything but a literal relative path" "$code"
			;;
		*)
			specifier=$(printf '%s' "$code" | sed -E "s/^.*[\"']([^\"']*)[\"']\$/\\1/")
			case $specifier in
			. | .. | ./* | ../*) ;;
			vitest)
				case $file in
				*.test.ts) ;;
				*) report "$file" "$line" "imports \"vitest\" outside a *.test.ts file" "$code" ;;
				esac
				;;
			*) report "$file" "$line" "imports \"$specifier\", which is not a relative path" "$code" ;;
			esac
			;;
		esac
	done <<<"$hits"
done < <(find "$TARGET" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.mts' -o -name '*.cts' \
	-o -name '*.js' -o -name '*.jsx' -o -name '*.mjs' -o -name '*.cjs' \) | sort)

manifest="$(dirname "$TARGET")/package.json"
if [ -f "$manifest" ]; then
	declared=$(grep -nE '"(dependencies|peerDependencies|optionalDependencies)"[[:space:]]*:' "$manifest")
	if [ -n "$declared" ]; then
		report "$manifest" "${declared%%:*}" "the engine package declares dependencies" \
			"$(printf '%s' "${declared#*:}" | sed -n '1s/^[[:space:]]*//p')"
	fi
fi

if [ "$status" -ne 0 ]; then
	printf '\nengine-purity: FAILED for %s\n' "$TARGET" >&2
	printf 'This is boundary 1 in docs/ARCHITECTURE.md. Do not add an exception here.\n' >&2
	printf 'Pass what the engine needs as an argument from the package that owns it.\n' >&2
	exit 1
fi

printf 'engine-purity: clean (%s)\n' "$TARGET"
