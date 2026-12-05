#!/bin/sh
# Checks that every DOI cited in docs/EVIDENCE.md is registered at doi.org.
# A registered DOI proves the identifier exists, not that the paper says what the doc claims.
# Needs the network, so scripts/check.sh and CI do not run it.
set -eu

cd "$(dirname "$0")/.."
failed=0
count=0

for doi in $(grep -Eo 'doi:10\.[0-9]+/[^[:space:]]+' docs/EVIDENCE.md | sed 's/^doi://' | sort -u); do
	count=$((count + 1))
	status=$(curl -s -o /dev/null -w '%{http_code}' -I --max-time 20 "https://doi.org/$doi" || true)
	case $status in
	30?) echo "ok   $doi" ;;
	*)
		echo "FAIL $doi (HTTP $status)"
		failed=1
		;;
	esac
done

echo "$count DOIs checked"
exit $failed
