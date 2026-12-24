# gh-watch

New PRs and issues for the GitHub repos and people you watch, in one table.

```
$ gh watch
Last 7 days · updated 2m ago
                        Opened  Merged  Issues
cli/cli                     14       9      11  6 new
@dhh in omacom/omarchy       2       1       0
```

## Install

- As a `gh` extension: `gh extension install aeron-playground/gh-watch`, then run `gh watch`.
- As a binary: download yours from [Releases](https://github.com/aeron-playground/gh-watch/releases), check it
  against `SHA256SUMS`, and put it on your `PATH`.

## Use

| Command | What it does |
|---|---|
| `gh-watch` | Update if due, then show the counts |
| `gh-watch items <target>` | Newest PRs and issues for one target, with links |
| `gh-watch add <target>...` | Watch `owner/repo`, `@login`, or `@login in owner/repo` (up to 20) |
| `gh-watch remove <target>...` | Stop watching |
| `gh-watch list` | Show the watch list |
| `gh-watch seen` | Mark everything seen, so "new" counts start now |
| `gh-watch window 24h` | Set the default window (`24h` or `7d`) |
| `gh-watch status` | Login, rate limit and file locations |

Add `--offline` to skip GitHub and show saved numbers, `--json` for scripts, and `-w 24h` or `-w 7d` for one run.

## Login

`gh-watch` uses `GH_TOKEN` or `GITHUB_TOKEN` if set, else your `gh` login, else no login. Without a login
GitHub allows 60 requests an hour instead of 5,000. The token is only sent to `api.github.com`.

## Gentle on your account

- One request at a time, at least a second apart, and searches spaced 2.5 seconds apart (7 without a login).
- Repo and people checks use ETags, so with a login an unchanged repo costs nothing. Without a login every check
  counts. A second run within a minute sends no requests at all.
- If GitHub says to slow down, `gh-watch` waits as long as GitHub asks, even across runs.

## Files

- Watch list: `~/.config/gh-watch/config.json` (`%APPDATA%\gh-watch` on Windows)
- Saved numbers: `~/.local/state/gh-watch/state.json` (`%LOCALAPPDATA%\gh-watch` on Windows)

`XDG_CONFIG_HOME` and `XDG_STATE_HOME` are respected.
