#!/usr/bin/env bash
# Turns a plugin build into one new release commit and tag on top of the release repo. Never pushes.
set -euo pipefail

fail() {
  echo "$*" >&2
  exit 1
}

[ $# -eq 2 ] || fail "Usage: sync-release.sh <build-dir> <release-checkout>"
build=$(cd "$1" 2>/dev/null && pwd) || fail "Build folder not found: $1"
rel=$(cd "$2" 2>/dev/null && pwd) || fail "Release checkout not found: $2"

# The marketplace checks for these at the repo root.
for f in manifest.json README.md LICENSE preview.png; do
  [ -f "$build/$f" ] || fail "Build is missing $f"
done
[ -z "$(find "$build" -type l -print -quit)" ] || fail "Build contains a symlink; Omarchy rejects plugins with symlinks"
version=$(node -p 'require(process.argv[1]).version' "$build/manifest.json") || fail "Cannot read the version from manifest.json"
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Bad version in manifest.json: $version"

git -C "$rel" rev-parse --git-dir >/dev/null 2>&1 || fail "$rel is not a git checkout"
branch=$(git -C "$rel" symbolic-ref --quiet --short HEAD) || fail "$rel is not on a branch"
[ -z "$(git -C "$rel" status --porcelain)" ] || fail "$rel is not clean"

# A new id would install as a different plugin, so every existing user would stop getting updates.
build_id=$(node -p 'require(process.argv[1]).id' "$build/manifest.json")
if released=$(git -C "$rel" show HEAD:manifest.json 2>/dev/null); then
  rel_id=$(printf '%s' "$released" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).id')
  [ "$build_id" = "$rel_id" ] || fail "Plugin id changed from $rel_id to $build_id"
fi

# Snapshot the build as a git tree with a throwaway index, so the checkout is untouched until we commit.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
GIT_INDEX_FILE="$tmp/index" git -C "$rel" --work-tree="$build" add -A
tree=$(GIT_INDEX_FILE="$tmp/index" git -C "$rel" write-tree)
# Check what git will commit, since an ignore rule could leave a required file out.
committed=$(git -C "$rel" ls-tree --name-only "$tree")
for f in manifest.json README.md LICENSE preview.png; do
  grep -qxF "$f" <<< "$committed" || fail "$f would not be committed; check your gitignore rules"
done
if [ "$tree" = "$(git -C "$rel" rev-parse 'HEAD^{tree}')" ]; then
  echo "No changes to release"
  exit 0
fi
git -C "$rel" rev-parse --quiet --verify "refs/tags/v$version" >/dev/null && fail "v$version is already released"

git -C "$rel" rm -rq .
cp -a "$build/." "$rel/"
git -C "$rel" add -A
[ "$(git -C "$rel" write-tree)" = "$tree" ] || fail "Staged files do not match the build"
git -C "$rel" commit -q -m "Release $version"
git -C "$rel" tag -a "v$version" -m "v$version"
echo "Committed Release $version and tagged v$version in $rel"
echo "Push with: git -C $rel push --atomic origin $branch v$version"
