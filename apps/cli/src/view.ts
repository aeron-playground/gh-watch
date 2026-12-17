// The commands that read GitHub numbers: show, items, seen and status.
import {
  COLUMNS, badge, expandedItems, itemUrl, markSeen, parseRateLimit, parseTarget, searchHtmlUrl, summarize, targetText,
  targetUrl, windowSince
} from "@gh-watch/core";
import type { Column, ColumnSummary, Run, State, Target, TargetState } from "@gh-watch/core";
import { refresh, request } from "@gh-watch/github";
import { groupTargets } from "./args.ts";
import type { Args } from "./args.ts";
import { resolveToken } from "./auth.ts";
import type { TokenSource } from "./auth.ts";
import { fail, readConfig, targetError, usage, watchedTargets } from "./common.ts";
import type { Io, Paths } from "./common.ts";
import { ago, count, cut, shortAge, style, termSafe, waitFor, windowLabel } from "./render.ts";
import type { Style } from "./render.ts";
import { dropLock, loadPacing, loadState, pacingPath, saveState, savePacing, takeLock } from "./store.ts";
import type { Pacing } from "./store.ts";

const EMPTY = "Not watching anything yet. Add one with: gh-watch add owner/repo\n";
const LABELS: Record<Column, string> = { opened: "opened", merged: "merged", issues: "issue" };

// Updates the saved numbers if the core allows it. ok is false only when GitHub refused the login.
async function update(io: Io, paths: Paths, args: Args, targets: Target[]): Promise<{ state: State; ok: boolean }> {
  const now = io.transport.now();
  if (args.offline) return { state: loadState(paths.state, now), ok: true };
  const lock = paths.state + ".lock";
  if (!takeLock(lock, now)) {
    io.stderr("gh-watch: another gh-watch is updating now, so these are saved numbers.\n");
    return { state: loadState(paths.state, now), ok: true };
  }
  try {
    return await updateLocked(io, paths, targets, now);
  } finally {
    dropLock(lock);
  }
}

async function updateLocked(io: Io, paths: Paths, targets: Target[], now: number): Promise<{ state: State; ok: boolean }> {
  const state = loadState(paths.state, now);
  if (now < state.pausedUntilMs) {
    io.stderr("gh-watch: GitHub asked us to wait, so these are saved numbers. Updates resume in " +
      waitFor(state.pausedUntilMs, now) + ".\n");
    return { state, ok: true };
  }
  const keys = targets.map((x) => x.key);
  const pacing = loadPacing(pacingPath(paths.state));
  // Like the bar plugin, wait out the poll interval unless the watch list gained a target.
  if (pacing && now < pacing.nextRefreshAtMs && keys.every((k) => pacing.keys.includes(k))) return { state, ok: true };
  const auth = await resolveToken(io);
  if (auth.source === "none") {
    io.stderr("gh-watch: not logged in, so GitHub allows 60 requests an hour. Run gh auth login for 5,000.\n");
  }
  let shown = false;
  const progress = (done: number, left: number) => {
    shown = true;
    io.stderr("\r\u001b[2KUpdating from GitHub: " + done + " done, " + left + " left");
  };
  const result = await refresh({ state, targets, token: auth.token, transport: io.transport,
    previous: pacing ? lastRun(pacing) : null, onProgress: io.isTTY ? progress : undefined });
  if (shown) io.stderr("\r\u001b[2K");
  saveState(paths.state, result.state);
  savePacing(pacingPath(paths.state), { nextRefreshAtMs: result.nextRefreshAtMs, keys,
    lastRequestMs: result.run.lastRequestMs, lastSearchMs: result.run.lastSearchMs });
  if (result.run.outcome === "auth-failed") {
    io.stderr("gh-watch: GitHub refused the login from " + sourceName(auth.source) + ". Log in again with gh auth login" +
      (auth.source === "gh" ? "" : ", or fix " + auth.source) + ".\n");
    return { state: result.state, ok: false };
  }
  if (result.run.outcome === "offline") io.stderr("gh-watch: could not reach GitHub, so these are saved numbers.\n");
  if (result.run.outcome === "paused") {
    io.stderr("gh-watch: GitHub asked us to wait. Updates resume in " + waitFor(result.state.pausedUntilMs, io.transport.now()) + ".\n");
  }
  return { state: result.state, ok: true };
}

// The last process's request times, so this run keeps the same gaps after them.
function lastRun(p: Pacing): Run {
  return { jobs: [], cost: 0, pollMs: 60000, budget: null, lastRequestMs: p.lastRequestMs, lastSearchMs: p.lastSearchMs, outcome: "" };
}

function sourceName(source: TokenSource): string {
  return source === "gh" ? "gh" : source === "none" ? "no login" : source;
}

function statusNote(ts: TargetState | undefined): string {
  if (!ts) return "";
  if (ts.status === "notFound") return "not found";
  if (ts.status === "stopped") return "not found 3 times, no longer checked";
  if (ts.status === "moved") {
    const to = termSafe(ts.movedTo);
    return "moved to " + to + " (watch it with: gh-watch add " + to + ")";
  }
  if (ts.status !== "error") return "";
  if (ts.error === "network") return "could not reach GitHub";
  if (ts.error === "timeout") return "GitHub did not answer in time";
  return /^\d{3}$/.test(ts.error) ? "GitHub answered " + ts.error : "GitHub sent an answer we could not read";
}

function cell(c: ColumnSummary): string {
  return c.missing ? "-" : count(c.count, c.lowerBound);
}

export async function show(io: Io, paths: Paths, args: Args): Promise<number> {
  const config = readConfig(io, paths);
  if (!config) return 1;
  const targets = watchedTargets(config.targets);
  if (targets.length === 0) { io.stdout(EMPTY); return 0; }
  const window = args.window || config.window;
  const { state, ok } = await update(io, paths, args, targets);
  const now = io.transport.now();
  if (args.json) {
    io.stdout(JSON.stringify(showJson(state, targets, window, now), null, 2) + "\n");
  } else {
    io.stdout(showText(state, targets, window, now, style(io.isTTY && !io.env.NO_COLOR)));
  }
  return ok ? 0 : 1;
}

function showText(state: State, targets: Target[], window: string, now: number, s: Style): string {
  const names = targets.map(targetText);
  const width = Math.max(6, ...names.map((n) => n.length));
  const num = (text: string) => "  " + text.padStart(6);
  let out = s.bold(windowLabel(window).replace(/^l/, "L")) + s.dim(" · " + ago(state.updatedMs, now)) + "\n";
  out += " ".repeat(width) + s.bold(num("Opened") + num("Merged") + num("Issues")) + "\n";
  targets.forEach((t, i) => {
    const ts = state.targets[t.key];
    const sum = summarize(ts || null, window, state.lastSeenMs, now);
    const fresh = badge(state, [t], state.lastSeenMs, now);
    const note = statusNote(ts);
    let line = names[i].padEnd(width) + COLUMNS.map((c) => num(cell(sum[c]))).join("");
    if (fresh.count > 0) line += "  " + s.accent(count(fresh.count, fresh.lowerBound) + " new");
    if (note) line += "  " + s.warn(note);
    out += line + "\n";
  });
  return out;
}

function showJson(state: State, targets: Target[], window: string, now: number) {
  return {
    window, updatedMs: state.updatedMs, pausedUntilMs: state.pausedUntilMs, lastSeenMs: state.lastSeenMs,
    targets: targets.map((t) => {
      const ts = state.targets[t.key];
      const sum = summarize(ts || null, window, state.lastSeenMs, now);
      const fresh = badge(state, [t], state.lastSeenMs, now);
      const col = (c: ColumnSummary) => c.missing ? null : { count: c.count, lowerBound: c.lowerBound, new: c.newCount };
      return {
        target: targetText(t), kind: t.kind, url: targetUrl(t), status: ts ? ts.status : "pending",
        note: statusNote(ts), new: { count: fresh.count, lowerBound: fresh.lowerBound },
        opened: col(sum.opened), merged: col(sum.merged), issues: col(sum.issues)
      };
    })
  };
}

export async function items(io: Io, paths: Paths, args: Args): Promise<number> {
  const texts = groupTargets(args.words);
  if (texts.length !== 1) return usage(io, "items needs one target");
  const parsed = parseTarget(texts[0]);
  if (!parsed.ok) return fail(io, targetError(texts[0], parsed.error));
  const config = readConfig(io, paths);
  if (!config) return 1;
  const targets = watchedTargets(config.targets);
  const target = targets.find((t) => t.key === parsed.target.key);
  if (!target) return fail(io, "Not watching " + texts[0] + ". Add it with: gh-watch add " + texts[0]);
  const window = args.window || config.window;
  const { state, ok } = await update(io, paths, args, targets);
  const now = io.transport.now();
  const sum = summarize(state.targets[target.key] || null, window, state.lastSeenMs, now);
  const list = expandedItems(sum, args.count);
  const since = windowSince(window, now);
  const more = COLUMNS.filter((c) => list.moreByColumn && list.moreByColumn[c]).map((c) => {
    const m = (list.moreByColumn || {})[c] as { count: number; lowerBound: boolean };
    return { column: c, count: m.count, lowerBound: m.lowerBound, url: searchHtmlUrl(target, c, since) };
  });
  const lines = list.lines.map((l) => ({
    column: l.column, repo: l.item.repo, number: l.item.number, title: termSafe(l.item.title),
    author: termSafe(l.item.author), url: itemUrl(l.item), timeMs: l.timeMs
  }));
  if (args.json) {
    io.stdout(JSON.stringify({ target: targetText(target), window, items: lines, more }, null, 2) + "\n");
    return ok ? 0 : 1;
  }
  const s = style(io.isTTY && !io.env.NO_COLOR);
  let out = s.bold(targetText(target)) + s.dim(" · " + windowLabel(window)) + "\n";
  if (lines.length === 0) out += "Nothing new in the " + windowLabel(window) + ".\n";
  const refs = lines.map((l) => (target.kind === "repo" ? "" : l.repo) + "#" + l.number);
  const refWidth = Math.max(0, ...refs.map((r) => r.length));
  const titles = lines.map((l) => io.isTTY ? cut(l.title, 60) : l.title);
  const titleWidth = Math.max(0, ...titles.map((t) => Array.from(t).length));
  const authorWidth = Math.max(0, ...lines.map((l) => l.author.length));
  lines.forEach((l, i) => {
    const pad = titleWidth - Array.from(titles[i]).length;
    const age = l.timeMs === null ? "" : shortAge(l.timeMs, now);
    out += s.dim(LABELS[l.column].padEnd(6)) + "  " + refs[i].padEnd(refWidth) + "  " + titles[i] + " ".repeat(pad) +
      "  " + l.author.padEnd(authorWidth) + "  " + s.dim(age.padStart(3)) + "  " + l.url + "\n";
  });
  for (const m of more) {
    out += s.dim(count(m.count, m.lowerBound) + " more " + LABELS[m.column] + (m.column === "issues" ? "s" : "") + ": ") + m.url + "\n";
  }
  io.stdout(out);
  return ok ? 0 : 1;
}

export function seen(io: Io, paths: Paths): number {
  const now = io.transport.now();
  saveState(paths.state, markSeen(loadState(paths.state, now), now));
  io.stdout("Marked everything seen. New counts start from now.\n");
  return 0;
}

export async function status(io: Io, paths: Paths, args: Args): Promise<number> {
  const now = io.transport.now();
  const state = loadState(paths.state, now);
  const auth = await resolveToken(io);
  const info: Record<string, unknown> = { login: auth.source, configPath: paths.config, statePath: paths.state,
    updatedMs: state.updatedMs, pausedUntilMs: state.pausedUntilMs, rate: null };
  let code = 0;
  const out: string[] = ["Login: " + (auth.source === "none" ? "none (60 requests an hour)" : auth.source)];
  if (now < state.pausedUntilMs) {
    out.push("Paused: GitHub asked us to wait. Updates resume in " + waitFor(state.pausedUntilMs, now) + ".");
  } else if (!args.offline) {
    // GitHub does not count calls to /rate_limit against the limit.
    const resp = await request({ type: "rate" }, auth.token, io.transport);
    const rate = resp.ok && resp.status === 200 ? parseRateLimit(resp.body) : null;
    if (resp.ok && resp.status === 401) {
      out.push("GitHub refused this login. Log in again with gh auth login.");
      code = 1;
    } else if (rate) {
      info.rate = rate;
      out.push("Requests: " + rate.core.remaining + " of " + rate.core.limit + " left, resets in " + waitFor(rate.core.resetMs, now));
      out.push("Searches: " + rate.search.remaining + " of " + rate.search.limit + " left this minute");
    } else {
      out.push("Rate limit: could not reach GitHub");
    }
  }
  out.push("Last update: " + ago(state.updatedMs, now).replace(/^updated /, ""));
  out.push("Watch list: " + paths.config);
  out.push("Saved numbers: " + paths.state);
  io.stdout(args.json ? JSON.stringify(info, null, 2) + "\n" : out.join("\n") + "\n");
  return code;
}
