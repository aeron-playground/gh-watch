# gh-watch

See what is happening on GitHub for the repos and people you care about, wherever you work.

## Layout

| Folder | What it is |
|---|---|
| `packages/core` | Shared logic: watch targets, request planning, rate limits, counts. No I/O. |
| `packages/github` | Sends the core's requests with `fetch`, at the pace the core sets. For Node, browsers and mobile. |
| `apps/cli` | The `gh-watch` command line tool, also a `gh` extension. |
| `apps/omarchy` | The [Omarchy](https://omarchy.org) bar widget, released to [omarchy-github-watch](https://github.com/aeron-playground/omarchy-github-watch). |
| `apps/docs` | The [website](https://aeron-playground.github.io/gh-watch/): home page with a live demo, guide and changelog. |
| `packaging/aur` | The Arch (AUR) recipe for the Omarchy plugin. |

## Develop

```
pnpm install
pnpm test
```

## Use the command line tool

```
gh extension install aeron-playground/gh-watch
gh watch add cli/cli
gh watch
```

Or download a binary from [Releases](https://github.com/aeron-playground/gh-watch/releases), or run
`pnpm build` here and use `node apps/cli/dist/gh-watch.mjs`. See [apps/cli](apps/cli/README.md).

## Try the Omarchy plugin from this repo

```
pnpm build
pnpm --filter @gh-watch/omarchy dev:link
omarchy restart shell
```

`dev:link` moves your installed copy aside and points Omarchy at `apps/omarchy/dist`. Put it back with
`pnpm --filter @gh-watch/omarchy dev:restore`, then `omarchy restart shell` again.

## Website

```
pnpm build
pnpm --filter @gh-watch/docs dev
pnpm turbo run test --filter=@gh-watch/docs...
```

`dev` opens it on your machine while you edit. The last command builds it, then checks every link, the size of
the home page and that nothing loads from another site. The build downloads the font, so it needs the network.

When `main` changes, the **Website** workflow runs the same checks and publishes to GitHub Pages. One-time setup:
in the repo settings, under **Pages**, set the source to **GitHub Actions**.

## Release the Omarchy plugin

1. Describe each change with `pnpm changeset`, and pick patch, minor or major for `@gh-watch/omarchy`.
2. To release, run `pnpm changeset version`, check the new version and changelog, and commit.
3. On an Omarchy machine, run `pnpm --filter @gh-watch/core smoke:qml`. It runs the core inside Quickshell,
   which CI cannot do. It must print `QML parity: OK`.
4. On `main`, tag only the plugin and push that tag:
   `git tag -a @gh-watch/omarchy@<version> -m @gh-watch/omarchy@<version>`, then
   `git push origin @gh-watch/omarchy@<version>`.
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

## Release the command line tool

1. Add a changeset for `gh-watch` with `pnpm changeset`, then run `pnpm changeset version` and commit.
2. On `main`, tag only the CLI and push that tag: `git tag -a gh-watch@<version> -m gh-watch@<version>`, then
   `git push origin gh-watch@<version>`.
3. The **Release CLI** workflow builds binaries for Linux, macOS and Windows and publishes them as a GitHub
   release, which `gh extension install` and `gh extension upgrade` read.

A changeset that bumps a package must also bump every package that depends on it, because each app ships its
own copy. The tests check this.

## Arch package

`packaging/aur` holds the AUR recipe for the Omarchy plugin. Until it is on the AUR, build and install it
from a clone:

```
cd packaging/aur
makepkg -si
omarchy-github-watch-setup
```
