import type { Handler } from "../cli.ts";
import { add, restore } from "./add.ts";
import { branch } from "./branch.ts";
import { commit } from "./commit.ts";
import { remote } from "./remote.ts";
import { push } from "./push.ts";
import { fetch } from "./fetch.ts";
import { status } from "./status.ts";
import { checkout, switchTo } from "./switch.ts";

// The git commands the simulator runs. later.ts adds the ones that change or read history.
export const GIT: Record<string, Handler> = { status, add, restore, commit, branch, switch: switchTo, checkout, remote, push, fetch };

// How closely each command's text must match real git in the tests.
export const TEXT_LEVEL: Record<string, "exact" | "shape" | "ours"> = { status: "exact", add: "exact", restore: "exact", commit: "exact", diff: "exact", log: "exact", show: "exact", reflog: "exact", branch: "exact", switch: "exact", checkout: "exact", reset: "exact", merge: "exact", "cherry-pick": "exact", revert: "exact", rebase: "exact", stash: "exact", remote: "exact", clone: "shape", push: "shape", fetch: "shape", pull: "shape" };
