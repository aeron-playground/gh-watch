// The made-up project every lesson uses. Each line is unique, so no diff or merge has a tie.
import type { Scenario } from "@gh-watch/git-sim/start";

const YOU = { name: "You", email: "you@lumen.example" };
const MIRA = { name: "Mira Chen", email: "mira@lumen.example" };
const JONAS = { name: "Jonas Weber", email: "jonas@lumen.example" };
const text = (...lines: string[]) => lines.join("\n") + "\n";

// The README's first two lines hold the two typos that lesson 1 fixes.
export const README = text("# Lumne", "Lumen is teh small web server.", "It starts in one second.", "It serves files from one folder.",
  "It reloads when a file changes.", "It logs every request.", "It needs no setup.", "Install it with one command.", "Run it in any folder.",
  "Stop it with Ctrl+C.", "Read docs/setup.md for more.", "Made by the Lumen team.", "License: MIT.", "Questions go to the issue list.");
export const SETUP = text("Setup", "Install Node first.", "Then run the start command.", "Open the page in a browser.");
export const ROUTER = text("export const routes = [];", "export function add(path) {", "  routes.push(path);", "}");
const SERVER = text("export const port = 8080;", 'export const root = "public";', "export function start() {", '  return "started";', "}");

// Mira maintains lumen-dev/lumen, and Jonas works on it too. You have nothing yet.
export const LUMEN: Scenario = {
  user: YOU, start: "github", people: { mira: MIRA, jonas: JONAS }, maintainer: "mira",
  seed: [
    { by: MIRA, message: "Start the project", files: { "README.md": README, "src/server.js": SERVER } },
    { by: JONAS, message: "Add the router", files: { "src/router.js": ROUTER } },
    { by: MIRA, message: "Write the setup guide", files: { "docs/setup.md": SETUP } },
  ],
};

// The same project later: the typos are fixed, and you have your fork and your clone.
export const FIXED = README.replace("Lumne", "Lumen").replace("teh", "the");
export const LUMEN_CLONED: Scenario = {
  ...LUMEN, start: "cloned",
  seed: LUMEN.seed.map((c) => (c.files["README.md"] ? { ...c, files: { ...c.files, "README.md": FIXED } } : c)),
};
