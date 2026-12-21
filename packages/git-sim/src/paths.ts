import { fail } from "./cli.ts";

// A path argument that names the project's top folder: ".", "./" or "".
export function isTop(spec: string): boolean {
  let s = spec;
  while (s.startsWith("./")) s = s.slice(2);
  s = s.replace(/\/+$/, "");
  return s === "." || s === "";
}

// The paths in `known` that a path argument names: the file itself, or everything in that folder.
export function matchPaths(spec: string, known: string[]): string[] {
  if (/[*?\[:]/.test(spec) || spec.startsWith("/") || spec.split("/").includes("..")) {
    fail("sim.not-supported", 2, `The simulator only takes plain file and folder names, not "${spec}".`);
  }
  if (isTop(spec)) return [...known];
  let s = spec;
  while (s.startsWith("./")) s = s.slice(2);
  s = s.replace(/\/+$/, "");
  return known.filter((k) => k === s || k.startsWith(s + "/"));
}
