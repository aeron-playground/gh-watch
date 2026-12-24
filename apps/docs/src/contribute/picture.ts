// A contributor page is a row of pictures. Each picture asks one question, and each part of it has its own words.
export type Link = [name: string, url: string];

export interface Part {
  id: string;
  name: string;
  text: string; // `code` and [links](https://...) work here, see rich()
  run?: string[]; // commands to copy
  links?: Link[];
}

export interface Picture { id: string; menu: string; ask: string; hint: string; draw: Draw; parts: Part[] }

// Along a lane from one day to another, and then up. two: the second change on the same road.
export interface Leg { from: number; to: number; up?: number; two?: true }
export interface Lane { part: string; name: string; sub: string; legs: Leg[]; marks: { at: number; text?: string; two?: true }[] }
export interface Box { part: string; name: string; sub: string; chips?: string[] }
export interface Room extends Box { area: string; big?: true; door?: "left" | "top" | "none" }

export type Draw =
  | { kind: "stairs"; days: number; lanes: Lane[]; dates: [day: number, text: string][]; band?: { from: number; to: number; text: string } }
  | { kind: "pairs"; heads: [string, string]; rows: { part: string; left: string; right: string }[] }
  | { kind: "flow"; columns: { head: string; boxes: Box[] }[] }
  | { kind: "people"; boss: Box; day: { part: string; name: string; pieces: [name: string, share: number][] }; groups: { name: string; boxes: Box[] }[]; crowd: { name: string; kinds: { part: string; name: string; count: number; fresh?: true }[] } }
  | { kind: "rooms"; plan: string[]; small: string[]; rooms: Room[] } // small: the plan on a phone
  | { kind: "weeks"; phases: { part: string; name: string; date: string; weeks: number[] }[] }
  | { kind: "years"; from: string; to: string; today: string; rows: { part: string; name: string; sub: string; from: string; to: string }[] }
  | { kind: "squares"; rows: { part: string; name: string; count?: number; each?: number; links?: Link[] }[] } // each: how many one square stands for
  | { kind: "shell"; lines: { part: string; cmd: string; out?: string }[] }
  | { kind: "mail"; lines: { part: string; text: string }[] }
  | { kind: "ways"; ways: { part: string; name: string; steps: string[]; count: number }[]; end: string }
  | { kind: "talk"; mails: { part: string; who: string; when: string; text: string; mine?: true }[] }
  | { kind: "links"; groups: { name: string; links: Link[] }[] };
export type Kind<K extends Draw["kind"]> = Extract<Draw, { kind: K }>;

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
export const rich = (text: string): string => text.replace(/[&<>]/g, (c) => ESCAPES[c])
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\[([^\]]+)\]\((https:[^)\s]+)\)/g, '<a href="$2">$1</a>');

// The parts that the drawing itself does not show. They get a row of their own below it.
export function left({ draw, parts }: Picture): Part[] {
  const drawn = new Set([...JSON.stringify(draw).matchAll(/"part":"([^"]+)"/g)].map((m) => m[1]));
  return draw.kind === "links" ? [] : parts.filter((p) => !drawn.has(p.id));
}
