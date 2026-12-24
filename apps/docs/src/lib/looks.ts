// The colours of the site, from five real Omarchy themes, and which one a visitor sees first.
export interface Look { id: string; name: string; light?: true; colors: Record<(typeof KEYS)[number], string> }

// deep: behind the windows. up: a row under the mouse. hi: headlines. ac: links.
const KEYS = ["bg", "deep", "up", "fg", "hi", "dim", "line", "ac", "ora", "grn", "red"] as const;
const look = (id: string, name: string, colors: string, light?: true): Look =>
  ({ id, name, light, colors: Object.fromEntries(colors.split(" ").map((c, i) => [KEYS[i], "#" + c])) as Look["colors"] });

// A few colours are a little stronger than in the theme, because small text has to be easy to read.
export const LOOKS = [
  look("tokyo-night", "Tokyo Night", "1a1b26 13141c 24283b a9b1d6 c0caf5 8189b3 414868 7aa2f7 ff9e64 9ece6a f7768e"),
  look("flexoki-light", "Flexoki Light", "fffcf0 e5e2d8 f2efe4 403e3c 100f0f 5f5d58 b7b5ac 205ea6 a8470c 536907 af3029", true),
  look("gruvbox", "Gruvbox", "282828 1e1e1e 3c3836 d4be98 ebdbb2 a89984 665c54 8fb8b0 e78a4e a9b665 ea6962"),
  look("retro-82", "Retro 82", "05182e 020c17 0a2540 f6dcac fff1d6 8cbfb8 2a6b78 faa968 f9a03f 4fc3bf ff7a52"),
  look("jade-horse", "Jade Horse", "142620 0a1713 203b31 dfede5 f0faf4 91ad9f 64887b 8bcbb1 d2ab8d a7dfc5 e6a6aa"),
];

const vars = (l: Look) => Object.entries(l.colors).map(([k, v]) => `--${k}:${v}`).join(";") + `;color-scheme:${l.light ? "light" : "dark"}`;

const chosen = LOOKS.map((l) => `:root[data-look="${l.id}"]{${vars(l)}}`).join("");

// Without a choice, the first dark or the first light one, as the visitor's system asks.
export const LOOKS_CSS = `:root{${vars(LOOKS[0])}}@media(prefers-color-scheme:light){:root{${vars(LOOKS[1])}}}${chosen}`;
// The guide and the book: a script sets data-theme there, and their code boxes follow it.
export const DOCS_CSS = `:root{${vars(LOOKS[0])}}:root[data-theme="light"]{${vars(LOOKS[1])}}${chosen}`;
export const LIGHT = LOOKS.filter((l) => l.light).map((l) => l.id);
