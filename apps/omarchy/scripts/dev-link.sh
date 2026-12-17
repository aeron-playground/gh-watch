#!/usr/bin/env bash
# Swaps the installed GitHub Watch plugin for this repo's build, and back again.
set -euo pipefail

plugin="$HOME/.config/omarchy/plugins/aeron-gh.github-watch"
backup="$HOME/.local/state/gh-watch/installed-plugin"
dist=${DEV_LINK_DIST:-$(cd "$(dirname "$0")/.." && pwd)/dist}

fail() {
  echo "$*" >&2
  exit 1
}

link() {
  [ -f "$dist/manifest.json" ] || fail "No build at $dist. Run pnpm build first."
  if [ -L "$plugin" ]; then
    [ "$(readlink "$plugin")" = "$dist" ] || fail "$plugin links somewhere else. Remove that link first."
    echo "Already linked"
    return
  fi
  if [ -e "$plugin" ]; then
    [ -e "$backup" ] && fail "A backup already exists at $backup. Run restore first."
    mkdir -p "$(dirname "$backup")"
    mv "$plugin" "$backup"
  fi
  mkdir -p "$(dirname "$plugin")"
  ln -s "$dist" "$plugin"
  echo "Linked. Now run: omarchy restart shell"
}

restore() {
  local changed=0
  if [ -L "$plugin" ]; then
    rm "$plugin"
    changed=1
  fi
  if [ -e "$backup" ]; then
    [ -e "$plugin" ] && fail "$plugin is a real folder. Not overwriting it with the backup."
    mv "$backup" "$plugin"
    changed=1
  fi
  if [ "$changed" = 1 ]; then echo "Restored. Now run: omarchy restart shell"; else echo "Nothing to restore"; fi
}

status() {
  if [ -L "$plugin" ]; then echo linked
  elif [ -e "$plugin" ]; then echo installed
  else echo missing
  fi
}

case "${1:-}" in
  link) link ;;
  restore) restore ;;
  status) status ;;
  *) echo "Usage: dev-link.sh link|restore|status" >&2; exit 2 ;;
esac
