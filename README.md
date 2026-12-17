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

## Try the Omarchy plugin from this repo

```
pnpm build
pnpm --filter @gh-watch/omarchy dev:link
omarchy restart shell
```

`dev:link` moves your installed copy aside and points Omarchy at `apps/omarchy/dist`. Put it back with
`pnpm --filter @gh-watch/omarchy dev:restore`, then `omarchy restart shell` again.
