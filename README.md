# gh-watch

See what is happening on GitHub for the repos and people you care about, wherever you work.

## Layout

| Folder | What it is |
|---|---|
| `packages/core` | Shared logic: watch targets, request planning, rate limits, counts. No I/O. |
| `apps/omarchy` | The [Omarchy](https://omarchy.org) bar widget, released to [omarchy-github-watch](https://github.com/aeron-playground/omarchy-github-watch). |

## Develop

```
pnpm install
pnpm test
```
