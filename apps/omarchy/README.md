# GitHub Watch

An [Omarchy](https://omarchy.org) bar widget that shows what is happening on GitHub
for the repos and people you care about, in one grid:

![GitHub Watch panel](preview.png)

```
target                     PR open   merged   issues    last
omacom/omarchy               38 +1       13       19   1m ago
@dhh in omarchy                  2        1        0   1h ago
ghostty-org/ghostty              4        3        0  38m ago
```

- **PR open**: pull requests created in the window
- **merged**: pull requests merged in the window
- **issues**: issues opened in the window
- The accent `+N` is what's new since you last pressed **Mark seen**. The red badge on the bar icon counts those items once each.
- `100+` means "at least 100". The widget never shows a guess as an exact number.

Switch between the last **24h** and **7d**. Click a row to see the actual items, then click
one to open it. Hover a number to see who did the work. Click a name to open it on GitHub.
Hover a row and click ✕ to stop watching it. **Undo** shows for 8 seconds.

## Install

```
omarchy plugin add https://github.com/aeron-playground/omarchy-github-watch --enable
```

Update later with `omarchy plugin update aeron-gh.github-watch`.

## Remove

```
omarchy plugin remove aeron-gh.github-watch
rm -rf ~/.local/state/omarchy-github-watch
```

The second line deletes the cached counts. If you made a token file, delete
`~/.config/omarchy-github-watch/` too.

## Requirements

- `curl`, `timeout` and `stat`, which every Omarchy install already has.
- Optional: the [GitHub CLI](https://cli.github.com) (`gh`), logged in, for the best limits.

## What you can watch

| Type in the panel | Watches |
|---|---|
| `owner/repo` | everything in that repo |
| `@user` | everything that person opens, in any public repo |
| `@user in owner/repo` | that person, in that repo only |

Up to 20 targets. You can also script it:

```
omarchy-shell aeron-gh.github-watch addTarget omacom/omarchy
omarchy-shell aeron-gh.github-watch refresh
omarchy-shell aeron-gh.github-watch status
```

## Login

The widget only reads public data, but logged-in requests get a much bigger budget.

1. If the [GitHub CLI](https://cli.github.com) is installed and logged in (`gh auth login`), it is used. The widget never sees your token.
2. Otherwise, put a token in `~/.config/omarchy-github-watch/token` with `chmod 600`. It is passed to `curl` on stdin, never on the command line.
3. Otherwise it works without a login, limited to 60 requests per hour.

## Why it won't get your account blocked

- **Small checks first.** Each refresh asks GitHub "anything new?" with an ETag. With a login, a `304 Not Modified` answer does not count against your limit, so quiet targets cost nothing. Without a login, every check counts.
- **Search only when needed.** The exact counts come from GitHub search, which runs only for targets that changed, or that weren't searched in the last hour.
- **One request at a time.** Requests are never sent in parallel. Searches are spaced 2.5 s apart (7 s without a login).
- **GitHub sets the pace.** It follows `X-Poll-Interval`, `Retry-After` and the rate-limit headers. When GitHub asks it to wait, it waits, and the footer shows how long.
- **You see the budget.** The footer shows how many requests are left this hour and what the last refresh cost.

Background refresh is **off** until you say yes. The first time you open the panel, it asks
whether to check every 30 minutes. You can change that later in the widget's settings.

## Good to know

- GitHub's activity feed can lag from 30 seconds to a few hours, so this is "soon", not instant.
- Counts for a person follow the **author**. A PR that `@dhh` merged but someone else wrote counts for the author.
- If a repo was renamed or moved, the row says where it went. Update the target to the new name.
- Only public activity is counted.

## Development

This plugin is built from [gh-watch](https://github.com/aeron-playground/gh-watch). Send issues and
pull requests there. `core.mjs` holds all the logic as plain functions with no QML, shared with the
other gh-watch apps and tested with Node. `Service.qml` runs the requests. `Panel.qml` and `ui/` draw
the widget.

## License

MIT
