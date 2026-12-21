import { createWorld } from "./sim.mjs";

export const YOU = { name: "You", email: "you@lumen.example" };
export const MIRA = { name: "Mira Chen", email: "mira@lumen.example" };
export const JONAS = { name: "Jonas Weber", email: "jonas@lumen.example" };

// Every line of every file is unique and not empty, so no diff or merge in the tests has a tie.
const lines = (...all) => all.join("\n") + "\n";
export const README = lines("# Lumne", "Lumen is teh small web server.", "It starts in one second.", "It serves files from one folder.",
  "It reloads when a file changes.", "It logs every request.", "It needs no setup.", "Install it with one command.", "Run it in any folder.",
  "Stop it with Ctrl+C.", "Read docs/setup.md for more.", "Made by the Lumen team.", "License: MIT.", "Questions go to the issue list.");
export const SERVER = lines("export const port = 8080;", 'export const root = "public";', "export function start() {", '  return "started";', "}");
export const ROUTER = lines("export const routes = [];", "export function add(path) {", "  routes.push(path);", "}");
export const SETUP = lines("Setup", "Install Node first.", "Then run the start command.", "Open the page in a browser.");

export const SEED = { user: YOU, seed: [
  { by: MIRA, message: "Start the project", files: { "README.md": README, "src/server.js": SERVER } },
  { by: JONAS, message: "Add the router", files: { "src/router.js": ROUTER } },
  { by: MIRA, message: "Write the setup guide", files: { "docs/setup.md": SETUP } },
] };

export const fresh = () => createWorld(SEED);
export const text = (result) => result.lines.map((l) => l.spans.map((s) => s.text).join("")).join("\n");

// The pretend GitHub: Mira maintains lumen-dev/lumen, Jonas also works on it.
export const MAINTAINER = "mira";
export const PEOPLE = { mira: MIRA, jonas: JONAS };
// The project is only on GitHub, and the shell is in the home folder.
export const GITHUB = { ...SEED, start: "github", people: PEOPLE, maintainer: MAINTAINER };
// Your fork is cloned to the laptop, upstream is added and fetched, and the shell is in the project.
export const CLONED = { ...SEED, start: "cloned", people: PEOPLE, maintainer: MAINTAINER };
