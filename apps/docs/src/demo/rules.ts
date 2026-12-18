// The plugin's own limits and error messages. The target rules themselves come from @gh-watch/core.
import { MAX_TARGETS } from "@gh-watch/core";
import type { TargetError } from "@gh-watch/core";
import en from "../../../omarchy/i18n/en.json" with { type: "json" };

export type AddError = TargetError | "duplicate" | "limit";

export const ERRORS: Record<AddError, string> = {
  empty: en["add.error.empty"],
  format: en["add.error.format"],
  user: en["add.error.user"],
  repo: en["add.error.repo"],
  duplicate: en["add.error.duplicate"],
  limit: en["add.error.limit"],
};

export const MAX = MAX_TARGETS;
// Service.qml waits at least this long between refreshes.
export const WAIT_MS = 60_000;
// Panel.qml shows Undo for this long.
export const UNDO_MS = 8_000;
