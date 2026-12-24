// Finds links in the built site that lead nowhere: a missing file, or a missing place on a page.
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
  const broken = new Set(), pages = new Map();
  const read = (path) => pages.get(path) ?? pages.set(path, tags(readFileSync(path, "utf8"))).get(path);
  const hasPlace = (path, id) => id === "" || id === "top" || !path.endsWith(".html") || read(path).some(({ attrs }) => attrs.id === id);

  for (const file of filesIn(distDir, ".html")) {
    for (const { attrs } of read(join(distDir, file))) {
      for (const link of [attrs.href, attrs.src]) {
        if (!link || link.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(link)) continue;
        const path = safeDecode(link.replace(/[?#].*$/, "")), place = safeDecode(/#(.*)$/.exec(link)?.[1] ?? "");
        if (path === "") {
          if (!hasPlace(join(distDir, file), place)) broken.add(`${file} -> ${link}`);
          continue;
        }
        if (path.startsWith("/") && !path.startsWith(base + "/")) {
          broken.add(`${file} -> ${link} (missing ${base})`);
          continue;
        }
        const target = path.startsWith("/")
          ? join(distDir, path.slice(base.length))
          : join(distDir, dirname(file), path);
        const found = path.endsWith("/") || (!extname(path) && !isFile(target)) ? join(target, "index.html") : target;
        if (!isFile(found) || !hasPlace(found, place)) broken.add(`${file} -> ${link}`);
      }
    }
  }
  return [...broken];
}
