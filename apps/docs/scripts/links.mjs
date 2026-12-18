// Finds links and assets in the built site that would be a 404 once deployed.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { filesIn, tags } from "./html.mjs";

const isFile = (path) => existsSync(path) && statSync(path).isFile();

function safeDecode(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function findBrokenLinks(distDir, base) {
  const broken = new Set();
  for (const file of filesIn(distDir, ".html")) {
    for (const { attrs } of tags(readFileSync(join(distDir, file), "utf8"))) {
      for (const link of [attrs.href, attrs.src]) {
        if (!link || link.startsWith("#") || link.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(link)) continue;
        const path = safeDecode(link.replace(/[?#].*$/, ""));
        if (path === "") continue;
        if (path.startsWith("/") && !path.startsWith(base + "/")) {
          broken.add(`${file} -> ${link} (missing ${base})`);
          continue;
        }
        const target = path.startsWith("/")
          ? join(distDir, path.slice(base.length))
          : join(distDir, dirname(file), path);
        const found = path.endsWith("/") || (!extname(path) && !isFile(target))
          ? isFile(join(target, "index.html"))
          : isFile(target);
        if (!found) broken.add(`${file} -> ${link}`);
      }
    }
  }
  return [...broken];
}
