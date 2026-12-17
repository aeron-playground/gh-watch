// Watch targets: parsing, the settings list, and every link and search built from them.
import type { AddTargetResult, Column, ParseTargetResult, RepoPart, Target } from "./types.ts";

export const MAX_TARGETS = 20;
export const USER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
export const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
export const COLUMNS: readonly Column[] = Object.freeze(["opened", "merged", "issues"] as Column[]);

export function validUser(name: unknown): boolean {
  return USER_RE.test(String(name || ""));
}

export function validRepo(name: unknown): boolean {
  const s = String(name || "");
  return REPO_RE.test(s) && s !== "." && s !== "..";
}

// "owner/repo" -> {owner, repo} or an error code.
export function parseRepoPart(text: string): RepoPart {
  const parts = text.split("/");
  if (parts.length !== 2) return { error: "format" };
  if (!validUser(parts[0])) return { error: "user" };
  if (!validRepo(parts[1])) return { error: "repo" };
  return { owner: parts[0], repo: parts[1] };
}

export function parseTarget(text: unknown): ParseTargetResult {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (s === "") return { ok: false, error: "empty" };

  if (s.charAt(0) === "@") {
    const m = /^@(\S+)(?: in (\S+))?$/.exec(s);
    if (!m) return { ok: false, error: "format" };
    if (!validUser(m[1])) return { ok: false, error: "user" };
    if (m[2] === undefined) {
      return { ok: true, target: { kind: "user", owner: "", repo: "", user: m[1], key: "@" + m[1].toLowerCase() } };
    }
    const inRepo = parseRepoPart(m[2]);
    if (inRepo.error) return { ok: false, error: inRepo.error };
    return { ok: true, target: {
      kind: "user-in-repo", owner: inRepo.owner, repo: inRepo.repo, user: m[1],
      key: ("@" + m[1] + " in " + inRepo.owner + "/" + inRepo.repo).toLowerCase()
    } };
  }

  if (s.indexOf(" ") !== -1) return { ok: false, error: s.indexOf("/") !== -1 ? "repo" : "format" };
  const repo = parseRepoPart(s);
  if (repo.error) return { ok: false, error: repo.error };
  return { ok: true, target: {
    kind: "repo", owner: repo.owner, repo: repo.repo, user: "",
    key: (repo.owner + "/" + repo.repo).toLowerCase()
  } };
}

// The text form stored in settings, with the user's casing kept.
export function targetText(target: Target): string {
  if (target.kind === "user") return "@" + target.user;
  if (target.kind === "user-in-repo") return "@" + target.user + " in " + target.owner + "/" + target.repo;
  return target.owner + "/" + target.repo;
}

export function addTarget(list: string[] | null | undefined, text: unknown): AddTargetResult {
  const parsed = parseTarget(text);
  if (!parsed.ok) return parsed;
  const current = list || [];
  for (let i = 0; i < current.length; i++) {
    const existing = parseTarget(current[i]);
    if (existing.ok && existing.target.key === parsed.target.key) return { ok: false, error: "duplicate" };
  }
  if (current.length >= MAX_TARGETS) return { ok: false, error: "limit" };
  return { ok: true, list: current.concat([targetText(parsed.target)]) };
}

// Reuses addTarget's checks, then moves the entry back to where it was.
export function restoreTarget(list: string[] | null | undefined, text: unknown, index: number): string[] {
  const added = addTarget(list, text);
  if (!added.ok) return (list || []).slice();
  const out = added.list.slice(0, -1);
  out.splice(Math.max(0, Math.min(index, out.length)), 0, added.list[added.list.length - 1]);
  return out;
}

export function removeTarget(list: string[] | null | undefined, key: string): string[] {
  const out: string[] = [];
  const current = list || [];
  for (let i = 0; i < current.length; i++) {
    const parsed = parseTarget(current[i]);
    if (!parsed.ok || parsed.target.key !== key) out.push(current[i]);
  }
  return out;
}

// A repo name from GitHub data, or "" when it is not a plain owner/repo.
export function movedName(name: unknown): string {
  const s = String(name || "");
  return parseRepoPart(s).error ? "" : s;
}

export function checkPath(target: Target): string {
  if (target.kind === "user") return "/users/" + target.user + "/events/public?per_page=1";
  return "/repos/" + target.owner + "/" + target.repo + "/events?per_page=1";
}

export function searchQuery(target: Target, column: Column, sinceIso: string): string {
  const terms: string[] = [];
  if (target.kind !== "user") terms.push("repo:" + target.owner + "/" + target.repo);
  if (target.kind !== "repo") terms.push("author:" + target.user);
  terms.push("is:public");
  if (column === "issues") terms.push("is:issue", "created:>=" + sinceIso);
  else if (column === "merged") terms.push("is:pr", "is:merged", "merged:>=" + sinceIso);
  else terms.push("is:pr", "created:>=" + sinceIso);
  return terms.join(" ");
}

export function searchPath(target: Target, column: Column, sinceIso: string): string {
  const sort = column === "merged" ? "updated" : "created";
  return "/search/issues?q=" + encodeURIComponent(searchQuery(target, column, sinceIso)) +
    "&sort=" + sort + "&order=desc&per_page=100";
}

export function targetUrl(target: Target): string {
  if (target.kind === "user") return "https://github.com/" + target.user;
  const base = "https://github.com/" + target.owner + "/" + target.repo;
  if (target.kind === "user-in-repo") return base + "/pulls?q=" + encodeURIComponent("author:" + target.user.toLowerCase());
  return base;
}

export function searchHtmlUrl(target: Target, column: Column, sinceIso: string): string {
  return "https://github.com/search?q=" + encodeURIComponent(searchQuery(target, column, sinceIso)) + "&type=issues";
}

// The only way an item link reaches the browser.
export function itemUrl(item: { url?: unknown } | null | undefined): string {
  const url = item && typeof item.url === "string" ? item.url : "";
  return url.indexOf("https://github.com/") === 0 ? url : "";
}
