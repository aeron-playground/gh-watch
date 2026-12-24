// The colours of the site, from five real Omarchy themes.
import { NAMES, type LookName } from "./look-names.ts";

// deep: behind the windows. up: a row under the mouse. hi: headlines. ac: links. them: commits of other people.
const KEYS = ["bg", "deep", "up", "fg", "hi", "dim", "line", "ac", "ora", "grn", "red", "them"] as const;
export interface Look extends LookName { colors: Record<(typeof KEYS)[number], string> }

// A few colours are a little stronger than in the theme, because small text has to be easy to read.
const COLORS = [
  "1a1b26 13141c 24283b a9b1d6 c0caf5 8189b3 414868 7aa2f7 ff9e64 9ece6a f7768e 7aa2f7",
  "fffcf0 e5e2d8 f2efe4 403e3c 100f0f 5f5d58 b7b5ac 205ea6 a8470c 536907 af3029 205ea6",
  "282828 1e1e1e 3c3836 d4be98 ebdbb2 a89984 665c54 8fb8b0 e78a4e a9b665 ea6962 8fb8b0",
  "05182e 020c17 0a2540 f6dcac fff1d6 8cbfb8 2a6b78 faa968 f9a03f 4fc3bf ff7a52 4fc3bf",
  "142620 0a1713 203b31 dfede5 f0faf4 91ad9f 64887b 8bcbb1 d2ab8d a7dfc5 e6a6aa 8bcbb1",
];
export const LOOKS: Look[] = NAMES.map((name, i) => ({ ...name, colors: Object.fromEntries(COLORS[i].split(" ").map((c, k) => [KEYS[k], "#" + c])) as Look["colors"] }));

const vars = (l: Look) => Object.entries(l.colors).map(([k, v]) => `--${k}:${v}`).join(";") + `;color-scheme:${l.light ? "light" : "dark"}`;
const chosen = LOOKS.map((l) => `:root[data-look="${l.id}"]{${vars(l)}}`).join("");

export const LOOKS_CSS = `:root{${vars(LOOKS[0])}}@media(prefers-color-scheme:light){:root{${vars(LOOKS[1])}}}${chosen}`;
// The guide and the book: a script sets data-theme there, and their code boxes follow it.
export const DOCS_CSS = `:root{${vars(LOOKS[0])}}:root[data-theme="light"]{${vars(LOOKS[1])}}${chosen}`;
