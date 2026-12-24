// General Sans may not be changed. JetBrains Mono may, and its files are in src/fonts.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { filesIn } from "./html.mjs";

const MAX_FILES = 5, OWN = fileURLToPath(new URL("../src/fonts", import.meta.url));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function get(url, fetchFn) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export async function checkFonts(distDir, cssUrl, fetchFn = fetch) {
  const files = filesIn(distDir, ".woff2", ".woff", ".ttf", ".otf");
  const problems = [];
  if (files.length === 0) problems.push("no font files in the built site");
  if (files.length > MAX_FILES) problems.push(`${files.length} font files, at most ${MAX_FILES} allowed`);

  const css = (await get(cssUrl, fetchFn)).toString("utf8");
  const urls = [...css.matchAll(/url\(['"]?([^'")]+\.woff2)['"]?\)/g)].map((m) => m[1].replace(/^\/\//, "https://"));
  const official = new Set(filesIn(OWN, ".woff2").map((f) => sha256(readFileSync(join(OWN, f)))));
  for (const url of urls) official.add(sha256(await get(url, fetchFn)));

  for (const file of files) {
    if (!official.has(sha256(readFileSync(join(distDir, file))))) problems.push(`${file} is not an official Fontshare file, and not one of ours`);
  }
  return problems;
}
