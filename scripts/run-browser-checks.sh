#!/usr/bin/env bash
# Starts the game on a fresh workspace, runs the browser checks (G1, G2, G3), then stops the server.
# Usage (from the p5-academy-game folder):
#   export W5_PACKAGE="<course folder>/assets/integrated-release"
#   bash scripts/run-browser-checks.sh [workspace-dir]
set -u

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${PORT:-5055}"
BASE="http://127.0.0.1:${PORT}"
: "${W5_PACKAGE:?Set W5_PACKAGE to the assets/integrated-release folder (see README.md)}"
export W5_BROWSER_DIR="${W5_BROWSER_DIR:-$W5_PACKAGE/browser}"

WORKSPACE="${1:-$(mktemp -d "$HOME/p5-browser-XXXX")}"
mkdir -p "$WORKSPACE"
echo "workspace: $WORKSPACE"

python3 "$W5_PACKAGE/run.py" serve --source "$PROJECT_DIR" --workspace "$WORKSPACE/serve" \
  --hint-mode success --port "$PORT" > "$WORKSPACE/serve.log" 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null; wait $SERVER_PID 2>/dev/null' EXIT

for _ in $(seq 1 60); do
  curl -sf "$BASE/health" >/dev/null && break
  sleep 2
done
curl -sf "$BASE/health" >/dev/null || { echo "server did not start; see $WORKSPACE/serve.log"; exit 1; }

overall=0
for check in completed-game g2-reload-and-hint-unavailable g3-failures g3-theme g4-3d-scene v1-environment; do
  node "$PROJECT_DIR/browser-tests/$check.mjs" "$BASE" 2>&1 | tee "$WORKSPACE/$check.txt"
  code=${PIPESTATUS[0]}
  echo "$check exit=$code"
  [ "$code" -eq 0 ] || overall=1
done
exit $overall
