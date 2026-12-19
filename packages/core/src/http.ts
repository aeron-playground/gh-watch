// Reading GitHub's answers: raw HTTP text, headers, rate limits and timestamps.
import type { Headers, HttpResponse, Loose, Pause, RateBucket, RateLimit } from "./types.ts";

export const MAX_TITLE = 200;
export const MAX_LOGIN = 39;
export const ETAG_RE = /^(W\/)?"[^"\r\n]{1,200}"$/;
export const TOKEN_RE = /^[A-Za-z0-9_]{20,255}$/;
export const API_REPO_RE = /^https:\/\/api\.github\.com\/repos\/([^\/]+)\/([^\/]+)$/;

// Cuts control chars and newlines so one item always stays one line.
export function sanitizeText(value: unknown, maxLen: number): string {
  if (value === null || value === undefined) return "";
  let s = String(value).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (s.length > maxLen) s = s.slice(0, maxLen - 1) + "\u2026";
  return s;
}

// Anything not shaped like a GitHub token is never sent.
export function validToken(s: unknown): boolean {
  return typeof s === "string" && TOKEN_RE.test(s);
}

export function validEtag(s: unknown): boolean {
  return ETAG_RE.test(String(s || ""));
}

// Runs a command through `head`, so at most one byte over the cap ever reaches the caller.
// The words are passed as arguments, so the script itself never changes.
export function cappedCommand(command: string[], maxBytes: number, seconds: number): string[] {
  return ["timeout", String(seconds), "sh", "-c", 'n=$1; shift; "$@" | head -c "$n"', "sh", String(maxBytes + 1)].concat(command);
}

// Parses `gh api -i` or `curl -i` output; gh mixes LF and CRLF line ends.
export function parseHttpResponse(raw: unknown, maxBytes: number): HttpResponse {
  let text = String(raw || "");
  if (text.trim() === "") return { ok: false, error: "no-response" };
  if (text.length > maxBytes) return { ok: false, error: "too-large" };

  while (true) {
    const status = /^HTTP\/[0-9.]+ (\d{3})/.exec(text);
    if (!status) return { ok: false, error: "bad-format" };
    const split = /\r?\n\r?\n/.exec(text);
    const head = split ? text.slice(0, split.index) : text;
    const rest = split ? text.slice(split.index + split[0].length) : "";
    const code = parseInt(status[1], 10);
    // Skip 1xx and redirect blocks; curl -L prints every hop.
    if ((code < 200 || (code >= 300 && code < 400)) && /^HTTP\//.test(rest)) { text = rest; continue; }

    const headers: Headers = {};
    const lines = head.split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
      const colon = lines[i].indexOf(":");
      if (colon > 0) headers[lines[i].slice(0, colon).trim().toLowerCase()] = lines[i].slice(colon + 1).trim();
    }
    let body: unknown = null;
    if (rest.trim() !== "") {
      try { body = JSON.parse(rest); } catch (e) { body = null; }
    }
    return { ok: true, status: code, headers: headers, body: body, bodyText: rest };
  }
}

export function pollIntervalMs(headers: Headers | null | undefined, prevMs: number): number {
  const raw = headers ? headers["x-poll-interval"] : undefined;
  if (raw !== undefined && /^\d+$/.test(String(raw)) && parseInt(raw, 10) > 0) return parseInt(raw, 10) * 1000;
  return prevMs > 0 ? prevMs : 60000;
}

export function isRateLimited(status: number, headers: Headers | null | undefined, bodyText: unknown): boolean {
  const h = headers || {};
  if (status === 429) return true;
  if (status !== 403) return false;
  return h["retry-after"] !== undefined || h["x-ratelimit-remaining"] === "0" || /rate limit/i.test(String(bodyText || ""));
}

export function nextPause(status: number, headers: Headers | null | undefined, bodyText: unknown,
  prevBackoffMs: number, nowMs: number): Pause | null {
  if (!isRateLimited(status, headers, bodyText)) return null;
  const h = headers || {};
  const retry = parseInt(h["retry-after"], 10);
  if (!isNaN(retry) && retry >= 0) return { pausedUntilMs: nowMs + retry * 1000, backoffMs: prevBackoffMs || 0 };
  const reset = parseInt(h["x-ratelimit-reset"], 10);
  if (h["x-ratelimit-remaining"] === "0" && !isNaN(reset)) {
    const until = reset * 1000 > nowMs ? reset * 1000 : nowMs + 60000;
    return { pausedUntilMs: until, backoffMs: prevBackoffMs || 0 };
  }
  const backoff = prevBackoffMs > 0 ? Math.min(prevBackoffMs * 2, 1800000) : 60000;
  return { pausedUntilMs: nowMs + backoff, backoffMs: backoff };
}

export function rateBucket(b: unknown): RateBucket | null {
  if (!b || typeof b !== "object") return null;
  const r = b as Loose;
  const limit = Number(r.limit), remaining = Number(r.remaining), used = Number(r.used), reset = Number(r.reset);
  if ([limit, remaining, used, reset].some(isNaN)) return null;
  return { limit: limit, remaining: remaining, used: used, resetMs: reset * 1000 };
}

export function parseRateLimit(body: unknown): RateLimit | null {
  const res = body ? (body as Loose).resources as Loose | undefined : undefined;
  const core = rateBucket(res && res.core);
  const search = rateBucket(res && res.search);
  if (!core || !search) return null;
  return { core: core, search: search };
}

export function parseTime(s: unknown): number | null {
  const ms = Date.parse(String(s || ""));
  return isNaN(ms) ? null : ms;
}
