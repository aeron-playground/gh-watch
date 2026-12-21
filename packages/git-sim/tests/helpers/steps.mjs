import { sub } from "./parity.mjs";

// Shared steps for scripts. The README is 14 lines: line 2 has the typo, line 11 points to the docs.
export const typo = sub("README.md", "teh", "the");                                 // line 2
export const name = sub("README.md", "Lumne", "Lumen");                             // line 1, touches line 2
export const tiny = sub("README.md", "teh small", "a tiny");                        // line 2, clashes with typo
export const tinyAfterTypo = sub("README.md", "the small", "a tiny");               // line 2, on top of typo
export const docs = sub("README.md", "Read docs/setup.md", "See docs/setup.md");    // line 11, far from line 2
export const port = sub("src/server.js", "8080", "9090");
export const port2 = sub("src/server.js", "public", "site");
export const guide = sub("docs/setup.md", "Setup", "Set up");
export const c = (msg) => `git commit -am "${msg}"`;
// After this, fix and main each changed line 2 of the README in a different way. You are on main.
export const clash = ["git switch -c fix", typo, c("Fix a typo"), "git switch main", tiny, c("Say tiny")];
