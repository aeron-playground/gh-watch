// Small helpers that turn numbers and GitHub text into terminal text.
import { ageParts } from "@gh-watch/core";

// C1 codes can act like escape sequences and bidi marks can reorder a line, so neither is printed.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export function termSafe(text: string): string {
  return text.replace(UNSAFE, " ").replace(/ {2,}/g, " ").trim();
}

export interface Style {
  bold(text: string): string;
  dim(text: string): string;
  accent(text: string): string;
  warn(text: string): string;
}

export function style(enabled: boolean): Style {
  const wrap = (code: string) => (text: string) => enabled && text !== "" ? "\u001b[" + code + "m" + text + "\u001b[0m" : text;
  return { bold: wrap("1"), dim: wrap("2"), accent: wrap("36"), warn: wrap("33") };
}

// "5m", "3h", "2d" or "now".
export function shortAge(ms: number, nowMs: number): string {
  const a = ageParts(ms, nowMs);
  return a.unit === "now" ? "now" : a.n + a.unit;
}

export function ago(ms: number, nowMs: number): string {
  if (!ms) return "never updated";
  const a = shortAge(ms, nowMs);
  return a === "now" ? "updated just now" : "updated " + a + " ago";
}

// How long until a time in the future, like "10m".
export function waitFor(untilMs: number, nowMs: number): string {
  const a = ageParts(nowMs, untilMs);
  return a.unit === "now" ? "under a minute" : a.n + a.unit;
}

export function windowLabel(window: string): string {
  return window === "24h" ? "last 24 hours" : "last 7 days";
}

export function count(n: number, lowerBound: boolean): string {
  return n + (lowerBound ? "+" : "");
}

// Cuts by characters, not bytes, so a title never ends in half a letter.
export function cut(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max - 1).join("") + "\u2026";
}
