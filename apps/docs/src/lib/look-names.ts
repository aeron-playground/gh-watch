// The themes a visitor can choose. Without a choice they get the first or the second, as their system asks.
export interface LookName { id: string; name: string; light?: true }
export const NAMES: LookName[] = [
  { id: "tokyo-night", name: "Tokyo Night" },
  { id: "flexoki-light", name: "Flexoki Light", light: true },
  { id: "gruvbox", name: "Gruvbox" },
  { id: "retro-82", name: "Retro 82" },
  { id: "jade-horse", name: "Jade Horse" },
];
export const LIGHT = NAMES.filter((l) => l.light).map((l) => l.id);
