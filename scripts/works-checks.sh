#!/bin/bash
# Every check of The Works prototype, one line each. Takes about fifteen minutes run whole.
#   bash scripts/works-checks.sh            everything
#   bash scripts/works-checks.sh town pin   only the named checks (era, tsc, or a works-<name>-check.ts)
# Exits 1 if any check fails. Full output of each check is kept in $WORKS_CHECK_LOGS (default: a temp folder).
cd "$(dirname "$0")/.." || exit 1
L="${WORKS_CHECK_LOGS:-$(mktemp -d)}"
mkdir -p "$L"
ALL="tsc era joins economy engine face deep offices offices-night knockon goals lines trade town tote audit progress handbook shell pin firstday nouns"
bad=0
one() {
  local name="$1"; shift
  local s; s=$(date +%s)
  "$@" > "$L/$name.log" 2>&1
  local e=$?
  [ $e -ne 0 ] && bad=1
  echo "$name exit $e ($(( $(date +%s) - s ))s) | $(tail -1 "$L/$name.log" | cut -c1-110)"
}
for c in ${@:-$ALL}; do
  case "$c" in
    tsc) one tsc npx tsc --noEmit -p tsconfig.json ;;
    era)
      one era npx tsx scripts/works-check.ts
      for p in 3 6 12; do one "era-$p" npx tsx scripts/works-check.ts --people $p; done ;;
    *)
      if [ -f "scripts/works-$c-check.ts" ]; then one "$c" npx tsx "scripts/works-$c-check.ts"
      else echo "$c absent"; bad=1; fi ;;
  esac
done
echo "logs in $L"
exit $bad
