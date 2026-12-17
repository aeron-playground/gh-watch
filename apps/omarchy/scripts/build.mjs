// Builds dist/: the plugin exactly as it ships to the Omarchy plugin repo.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("..", import.meta.url));
const dist = join(app, "dist");
const FILES = ["Panel.qml", "Service.qml", "README.md", "LICENSE", "preview.png", "ui", "i18n"];

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
for (const f of FILES) cpSync(join(app, f), join(dist, f), { recursive: true, dereference: true });
cpSync(fileURLToPath(import.meta.resolve("@gh-watch/core")), join(dist, "core.mjs"), { dereference: true });

// The version lives in package.json so Changesets can bump it; it goes right after "name".
const pkg = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));
const source = JSON.parse(readFileSync(join(app, "manifest.json"), "utf8"));
const manifest = {};
for (const [key, value] of Object.entries(source)) {
  manifest[key] = value;
  if (key === "name") manifest.version = pkg.version;
}
writeFileSync(join(dist, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("Built dist/ at version " + pkg.version);
