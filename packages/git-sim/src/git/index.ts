import type { Handler } from "../cli.ts";
import { add, restore } from "./add.ts";
import { commit } from "./commit.ts";
import { status } from "./status.ts";

// Every git command the simulator runs.
export const GIT: Record<string, Handler> = { status, add, restore, commit };

// How closely each command's text must match real git in the tests.
export const TEXT_LEVEL: Record<string, "exact" | "shape" | "ours"> = { status: "exact", add: "exact", restore: "exact", commit: "exact" };
