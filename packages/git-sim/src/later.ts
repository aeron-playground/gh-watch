// The commands the first step of a lesson does not need. Importing this file adds them to the tables.
import { GH, GH_WORDS } from "./gh/index.ts";
import { SUBS, pr } from "./gh/pr.ts";
import { branch } from "./git/branch.ts";
import { diff } from "./git/diff.ts";
import { fetch } from "./git/fetch.ts";
import { GIT } from "./git/index.ts";
import { log, reflog, show } from "./git/log.ts";
import { merge } from "./git/merge.ts";
import { cherryPick, revert } from "./git/pick.ts";
import { pull } from "./git/pull.ts";
import { rebase } from "./git/rebase.ts";
import { reset } from "./git/reset.ts";
import { stash } from "./git/stash.ts";

Object.assign(GIT, { branch, fetch, diff, log, show, reflog, reset, merge, "cherry-pick": cherryPick, revert, rebase, stash, pull });
GH.pr = pr;
GH_WORDS.pr = Object.keys(SUBS);
