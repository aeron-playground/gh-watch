// Shapes shared by every module of the core.

export type Column = "opened" | "merged" | "issues";
export type TargetKind = "repo" | "user" | "user-in-repo";
export type TargetError = "empty" | "format" | "user" | "repo";
export type TargetStatus = "ok" | "error" | "notFound" | "stopped" | "moved";
export type Loose = Record<string, unknown>;

export interface Target {
  kind: TargetKind;
  owner: string;
  repo: string;
  user: string;
  key: string;
}

export type ParseTargetResult = { ok: true; target: Target } | { ok: false; error: TargetError };

export type AddTargetResult =
  | { ok: true; list: string[] }
  | { ok: false; error: TargetError | "duplicate" | "limit" };

export type RepoPart =
  | { owner: string; repo: string; error?: undefined }
  | { error: TargetError; owner?: undefined; repo?: undefined };

export type Headers = Record<string, string>;

export type HttpResponse =
  | { ok: true; status: number; headers: Headers; body: unknown; bodyText: string }
  | { ok: false; error: string };

export interface Pause {
  pausedUntilMs: number;
  backoffMs: number;
}

export interface RateBucket {
  limit: number;
  remaining: number;
  used: number;
  resetMs: number;
}

export interface RateLimit {
  core: RateBucket;
  search: RateBucket;
}

export interface Budget {
  core?: RateBucket | null;
  search?: RateBucket | null;
}

export interface Item {
  url: string;
  repo: string;
  number: number;
  isPr: boolean;
  title: string;
  author: string;
  createdMs: number;
  updatedMs: number;
  mergedMs: number | null;
}

export interface ColumnData {
  total: number;
  items: Item[];
  searchedMs: number;
  incomplete: boolean;
}

export interface TargetState {
  etag: string;
  pollMs: number;
  nextAllowedMs: number;
  notFound: number;
  status: TargetStatus;
  error: string;
  movedTo: string;
  columns: Record<Column, ColumnData | null>;
}

export interface State {
  version: number;
  lastSeenMs: number;
  updatedMs: number;
  pausedUntilMs: number;
  backoffMs: number;
  targets: Record<string, TargetState>;
}

export type Job =
  | { type: "search"; key: string; column: Column; path: string }
  | { type: "check"; key: string; path: string; etag: string }
  | { type: "rate"; phase?: "before" | "after" };

export type RunOutcome = "" | "paused" | "auth-failed" | "offline";

export interface Run {
  jobs: Job[];
  cost: number;
  pollMs: number;
  budget: Budget | null;
  lastRequestMs: number;
  lastSearchMs: number;
  outcome: RunOutcome;
}

export interface Plan {
  state: State;
  jobs: Job[];
}

export interface AuthorCount {
  login: string;
  count: number;
}

export interface Range {
  count: number;
  lowerBound: boolean;
  items: Item[];
}

export interface ColumnSummary {
  count: number;
  lowerBound: boolean;
  newCount: number;
  newLowerBound: boolean;
  authors: AuthorCount[];
  items: Item[];
  missing: boolean;
}

export type Summary = { lastMs: number; seenCapped: boolean } & Record<Column, ColumnSummary>;

export interface ExpandedLine {
  column: Column;
  item: Item;
  timeMs: number | null;
}

export interface MoreCount {
  count: number;
  lowerBound: boolean;
}

export interface Expanded {
  lines: ExpandedLine[];
  more: number;
  moreByColumn?: Partial<Record<Column, MoreCount>>;
  moreLowerBound?: boolean;
}

export interface Age {
  n: number;
  unit: "now" | "m" | "h" | "d";
}
