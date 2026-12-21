import type { Handler } from "../cli.ts";
import { add, restore } from "./add.ts";
import { branch } from "./branch.ts";
import { commit } from "./commit.ts";
import { diff } from "./diff.ts";
import { log, reflog, show } from "./log.ts";
import { merge } from "./merge.ts";
import { cherryPick, revert } from "./pick.ts";
import { rebase } from "./rebase.ts";
import { stash } from "./stash.ts";
import { remote } from "./remote.ts";
import { push } from "./push.ts";
import { fetch } from "./fetch.ts";
import { pull } from "./pull.ts";
import { reset } from "./reset.ts";
import { status } from "./status.ts";
import { checkout, switchTo } from "./switch.ts";

// Every git command the simulator runs.
export const GIT: Record<string, Handler> = { status, add, restore, commit, diff, log, show, reflog, branch, switch: switchTo, checkout, reset, merge, "cherry-pick": cherryPick, revert, rebase, stash, remote, push, fetch, pull };

// How closely each command's text must match real git in the tests.
export const TEXT_LEVEL: Record<string, "exact" | "shape" | "ours"> = { status: "exact", add: "exact", restore: "exact", commit: "exact", diff: "exact", log: "exact", show: "exact", reflog: "exact", branch: "exact", switch: "exact", checkout: "exact", reset: "exact", merge: "exact", "cherry-pick": "exact", revert: "exact", rebase: "exact", stash: "exact", remote: "exact", clone: "shape", push: "shape", fetch: "shape", pull: "shape" };
