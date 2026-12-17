// Picks the login: a token from the environment, else the gh login, else none. Never prints a token.
import { validToken } from "@gh-watch/core";
import type { Env } from "./paths.ts";

export type TokenSource = "GH_TOKEN" | "GITHUB_TOKEN" | "gh" | "none";

export interface AuthIo {
  env: Env;
  stderr(text: string): void;
  runGh(args: string[]): Promise<{ code: number; stdout: string }>;
}

export async function resolveToken(io: AuthIo): Promise<{ token: string; source: TokenSource }> {
  for (const name of ["GH_TOKEN", "GITHUB_TOKEN"] as const) {
    const value = (io.env[name] || "").trim();
    if (value === "") continue;
    if (validToken(value)) return { token: value, source: name };
    io.stderr("gh-watch: " + name + " does not look like a GitHub token, so it is not used.\n");
  }
  // gh prints the token on stdout, so it never appears in any program's arguments.
  const gh = await io.runGh(["auth", "token", "--hostname", "github.com"]);
  const token = gh.code === 0 ? gh.stdout.trim() : "";
  if (validToken(token)) return { token, source: "gh" };
  return { token: "", source: "none" };
}
