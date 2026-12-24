// Every font of the built site has to be one of ours, in src/fonts. Their license allows that.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { filesIn } from "./html.mjs";

const OWN = fileURLToPath(new URL("../src/fonts", import.meta.url));

export function checkFonts(distDir) {
  const own = filesIn(OWN, ".woff2").map((file) => readFileSync(join(OWN, file)));
  const files = filesIn(distDir, ".woff2", ".woff", ".ttf", ".otf");
  if (files.length === 0) return ["no font files in the built site"];
  return files.filter((file) => { const bytes = readFileSync(join(distDir, file)); return !own.some((o) => o.equals(bytes)); }).map((file) => `${file} is not in src/fonts`);
}
