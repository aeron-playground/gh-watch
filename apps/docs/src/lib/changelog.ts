// Reads what changed in each app. An app without a changelog file yet still shows its version.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface ChangelogSection {
  name: string;
  pkg: string;
  version: string;
  releasesUrl: string;
  markdown: string | null;
}

const APPS = [
  { dir: "omarchy", name: "Omarchy plugin", repo: "aeron-playground/omarchy-github-watch" },
  { dir: "cli", name: "Command line tool", repo: "aeron-playground/gh-watch" },
];

export function loadChangelogs(repoRoot: string): ChangelogSection[] {
  return APPS.map(({ dir, name, repo }) => {
    const app = join(repoRoot, "apps", dir);
    const pkg = JSON.parse(readFileSync(join(app, "package.json"), "utf8")) as { name: string; version: string };
    const file = join(app, "CHANGELOG.md");
    return {
      name,
      pkg: pkg.name,
      version: pkg.version,
      releasesUrl: `https://github.com/${repo}/releases`,
      // The first line is only the package name, and the page has its own heading.
      markdown: existsSync(file) ? readFileSync(file, "utf8").replace(/^\s*# .*\n+/, "") : null,
    };
  });
}
