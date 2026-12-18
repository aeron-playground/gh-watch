import { fail } from "./cli.ts";

// The paths in `known` that a path argument names: the file itself, or everything in that folder.
export function matchPaths(spec: string, known: string[]): string[] {
  if (/[*?\[:]/.test(spec) || spec.startsWith("/") || spec.split("/").includes("..")) {
    fail("sim.not-supported", 2, `The simulator only takes plain file and folder names, not "${spec}".`);
  }
  let s = spec;
  while (s.startsWith("./")) s = s.slice(2);
  s = s.replace(/\/+$/, "");
  if (s === "." || s === "") return [...known];
  return known.filter((k) => k === s || k.startsWith(s + "/"));
}
