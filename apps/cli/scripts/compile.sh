#!/usr/bin/env bash
# Compiles the bundle into standalone binaries, named the way gh extension install looks for them.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f dist/gh-watch.mjs ] || { echo "dist/gh-watch.mjs is missing; run pnpm build first" >&2; exit 1; }
targets=("$@")
[ ${#targets[@]} -gt 0 ] || targets=(linux-amd64 linux-arm64 darwin-amd64 darwin-arm64 windows-amd64)
mkdir -p dist/bin
for target in "${targets[@]}"; do
  os=${target%-*}
  arch=${target#*-}
  case "$arch" in
    amd64) bun_arch=x64 ;;
    arm64) bun_arch=arm64 ;;
    *) echo "unknown arch: $arch" >&2; exit 1 ;;
  esac
  case "$os" in
    linux|darwin) ext="" ;;
    windows) ext=".exe" ;;
    *) echo "unknown os: $os" >&2; exit 1 ;;
  esac
  bun build dist/gh-watch.mjs --compile --no-compile-autoload-dotenv --no-compile-autoload-bunfig --target="bun-$os-$bun_arch" --outfile "dist/bin/gh-watch-$target$ext"
done
