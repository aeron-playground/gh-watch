#!/usr/bin/env bash
# Runs smoke/cases.mjs in Quickshell's QML engine and in Node, and fails unless both print the same.
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
core=${SMOKE_CORE:-$here/dist/core.mjs}
command -v qs >/dev/null || { echo "qs not found: this check needs Quickshell" >&2; exit 2; }
[ -f "$core" ] || { echo "No core at $core. Run pnpm build first." >&2; exit 1; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp "$core" "$tmp/core.mjs"
cp "$here/smoke/cases.mjs" "$tmp/cases.mjs"
cat > "$tmp/shell.qml" <<'QML'
import QtQuick
import Quickshell
import "cases.mjs" as Cases

ShellRoot {
  Component.onCompleted: console.log("SMOKE " + Cases.run())
}
QML

# qs never exits on its own, so timeout stops it; the log goes to a file because a pipe can lose it.
timeout 8 qs -p "$tmp/shell.qml" > "$tmp/qml.txt" 2>&1 || true
sed -i 's/\x1b\[[0-9;]*m//g' "$tmp/qml.txt"
qml=$(sed -n 's/.*SMOKE //p' "$tmp/qml.txt" | head -n 1)
js=$(node --input-type=module -e 'const c = await import(process.argv[1]); console.log(c.run());' "$tmp/cases.mjs" 2>&1) || true

if [ -z "$qml" ]; then
  echo "QML printed no result. Engine errors:" >&2
  grep -iE "error|exception" "$tmp/qml.txt" | head -n 10 >&2 || true
  exit 1
fi
if [ "$qml" != "$js" ]; then
  echo "QML and Node disagree." >&2
  node -e '
    const a = JSON.parse(process.argv[1]); let b;
    try { b = JSON.parse(process.argv[2]); } catch (e) { console.log("Node: " + process.argv[2].slice(0, 400)); process.exit(0); }
    for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
      console.log("case " + k + "\n  QML:  " + JSON.stringify(a[k]).slice(0, 300) + "\n  Node: " + JSON.stringify(b[k]).slice(0, 300));
    }' "$qml" "$js" >&2
  exit 1
fi
n=$(node -e 'console.log(Object.keys(JSON.parse(process.argv[1])).length)' "$qml")
echo "QML parity: OK ($n cases)"
