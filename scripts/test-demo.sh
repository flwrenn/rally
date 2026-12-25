#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

demo() {
	LC_ALL=C /bin/bash -c '
		pnpm() {
			env -i PATH="$PATH" psql -XAtw -h "$work" -p 5432 -U demo -d postgres -c "SHOW server_encoding"
		}
		if [[ $1 == invalid ]]; then
			initdb() {
				command initdb "$@"
				echo "rally_invalid_option = 1" >> "$work/db/postgresql.conf"
			}
		fi
		set --
		source scripts/demo.sh
	' scripts/demo.sh "$1"
}

encoding=$(demo valid | tail -n 1)
if errors=$(demo invalid 2>&1 >/dev/null); then
	echo "The demo accepted an invalid PostgreSQL setting." >&2
	exit 1
fi
echo "Demo server encoding: $encoding (expected UTF8)"
if [[ $errors != *rally_invalid_option* ]]; then
	echo "PostgreSQL startup error did not name the invalid setting." >&2
	echo "$errors" >&2
	exit 1
fi
[[ $encoding == UTF8 ]]
echo "Demo startup checks passed."
