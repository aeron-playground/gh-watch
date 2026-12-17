# gh-watch

See what is happening on GitHub for the repos and people you care about, wherever you work.

## Layout

| Folder | What it is |
|---|---|
| `packages/core` | Shared logic: watch targets, request planning, rate limits, counts. No I/O. |
| `apps/omarchy` | The [Omarchy](https://omarchy.org) bar widget, released to [omarchy-github-watch](https://github.com/aeron-playground/omarchy-github-watch). |
| `packaging/aur` | The Arch (AUR) recipe for the Omarchy plugin. |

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

## Release the Omarchy plugin

1. Describe each change with `pnpm changeset`, and pick patch, minor or major for `@gh-watch/omarchy`.
2. To release, run `pnpm changeset version`, check the new version and changelog, and commit.
3. On an Omarchy machine, run `pnpm --filter @gh-watch/core smoke:qml`. It runs the core inside Quickshell,
   which CI cannot do. It must print `QML parity: OK`.
4. On `main`, run `pnpm changeset git-tag` and push the new tag: `git push origin @gh-watch/omarchy@<version>`.
5. The **Release Omarchy plugin** workflow builds the plugin and adds one `Release <version>` commit and a
   `v<version>` tag to [omarchy-github-watch](https://github.com/aeron-playground/omarchy-github-watch).
6. Open a "[Verify]" issue on the [plugin marketplace](https://github.com/omacom/omarchy-plugin-marketplace)
   for the new commit.

One-time setup: the workflow pushes with a deploy key that only works for the plugin repo.

```
ssh-keygen -t ed25519 -N "" -C gh-watch-release -f release_key
```

Add `release_key.pub` as a deploy key with write access on `aeron-playground/omarchy-github-watch`, save
`release_key` as the `OMARCHY_RELEASE_DEPLOY_KEY` secret on `aeron-playground/gh-watch`, then delete both files.

## Arch package

`packaging/aur` holds the AUR recipe for the Omarchy plugin. Until it is on the AUR, build and install it
from a clone:

```
cd packaging/aur
makepkg -si
omarchy-github-watch-setup
```
