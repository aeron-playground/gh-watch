// Bundles the CLI into one file that runs on plain Node 22 or newer.
import { chmodSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const pkg = JSON.parse(readFileSync(here("../package.json"), "utf8"));
const out = here("../dist/gh-watch.mjs");

rmSync(here("../dist"), { recursive: true, force: true });
await build({
  entryPoints: [here("../src/bin.ts")],
  outfile: out,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  banner: { js: "#!/usr/bin/env node" },
  define: { __VERSION__: JSON.stringify(pkg.version) },
  logLevel: "warning"
});
chmodSync(out, 0o755);
