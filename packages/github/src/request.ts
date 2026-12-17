// One GitHub API request, turned into the core's answer shape.
import type { HttpResponse, Job } from "@gh-watch/core";

export const API_URL = "https://api.github.com";
export const MAX_BYTES = 2000000;
export const TIMEOUT_MS = 15000;
export const MAX_REDIRECTS = 3;

export interface Transport {
  fetch(url: string, init: RequestInit): Promise<Response>;
  now(): number;
  sleep(ms: number): Promise<void>;
}

export function systemTransport(): Transport {
  return {
    fetch: (url, init) => fetch(url, init),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  };
}

export function jobPath(job: Job): string {
  return job.type === "rate" ? "/rate_limit" : job.path;
}

// Error answers are fixed words, so nothing from the request (like the token) can leak into them.
export async function request(job: Job, token: string, transport: Transport): Promise<HttpResponse> {
  const headers: Record<string, string> = {
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "gh-watch"
  };
  if (token !== "") headers["Authorization"] = "Bearer " + token;
  if (job.type === "check" && job.etag) headers["If-None-Match"] = job.etag;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let url = API_URL + jobPath(job);
    let res = await transport.fetch(url, { headers, redirect: "manual", signal });
    // Renamed repos answer with a redirect; only API redirects are followed, so the token stays on GitHub.
    for (let hops = 0; hops < MAX_REDIRECTS && isRedirect(res.status); hops++) {
      const next = new URL(res.headers.get("location") || "", url).href;
      if (!next.startsWith(API_URL + "/")) break;
      await res.body?.cancel();
      url = next;
      res = await transport.fetch(url, { headers, redirect: "manual", signal });
    }
    const text = await readCapped(res, MAX_BYTES);
    if (text === null) return { ok: false, error: "too-large" };
    const out: Record<string, string> = {};
    res.headers.forEach((value, key) => { out[key.toLowerCase()] = value; });
    return { ok: true, status: res.status, headers: out, body: parseJson(text), bodyText: text };
  } catch (e) {
    return { ok: false, error: e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "timeout" : "network" };
  }
}

function isRedirect(status: number): boolean {
  return status === 301 || status === 302 || status === 307 || status === 308;
}

function parseJson(text: string): unknown {
  if (text.trim() === "") return null;
  try { return JSON.parse(text); } catch (e) { return null; }
}

// Stops reading past the cap, so a huge answer never fills memory.
async function readCapped(res: Response, max: number): Promise<string | null> {
  if (Number(res.headers.get("content-length")) > max) { await res.body?.cancel(); return null; }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) { all.set(c, offset); offset += c.byteLength; }
  return new TextDecoder().decode(all);
}
