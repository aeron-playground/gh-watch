// Small helpers for reading the built site.
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

const TAG = /<([a-zA-Z][\w-]*)((?:\s+[^\s=>"'/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/g;
const ATTR = /([^\s=>"'/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

// Every file under dir with one of the extensions, as paths relative to dir with "/" separators.
export function filesIn(dir, ...extensions) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && extensions.some((x) => e.name.endsWith(x)))
    .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join("/"))
    .sort();
}

// Every opening tag, as {name, attrs}. Comments and the text inside scripts are skipped.
export function tags(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, "").replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, "$1$2");
  return [...clean.matchAll(TAG)].map((m) => {
    const attrs = {};
    for (const a of m[2].matchAll(ATTR)) {
      attrs[a[1].toLowerCase()] = (a[2] ?? a[3] ?? a[4] ?? "").replace(/&amp;/g, "&").replace(/&#38;/g, "&");
    }
    return { name: m[1].toLowerCase(), attrs };
  });
}
