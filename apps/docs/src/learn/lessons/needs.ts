// What must stay true in every lesson. The coach says the sentence when it does not.
import type { Check, Need, Now } from "../lesson.ts";
import { at, fork, head, inside, laptop, myPr, original, originIsFork, tidy, untouched, upstreamIs, within } from "./checks.ts";

export const newest = (n: Now): string => at(original(n), "main")!;
export const onMain: Check = (n) => laptop(n)?.head.branch === "main";
export const forkTip = (n: Now): string | undefined => at(fork(n), n.branch);
export const synced: Check = (n) => forkTip(n) === head(n);
export const tracked: Check = (n) => laptop(n)?.labels.find((l) => l.name === n.branch)?.track?.upstream === `origin/${n.branch}`;
export const hasOwn: Check = (n) => !!laptop(n)?.labels.some((l) => l.kind === "local" && l.name === n.branch); // your branch is there

export const need = (ok: Check, say: Need["say"]): Need => ({ ok, say });
export const CLONED = need((n) => !!laptop(n) && originIsFork(n), "Your laptop does not know your fork as <code>origin</code> any more. The next steps need that name.");
export const INSIDE = need(inside, "You left the project folder. Type <code>cd lumen</code> to go back in.");
export const UPSTREAM = need((n) => upstreamIs(n) === "right", "Your laptop does not know the original as <code>upstream</code> any more. The next steps need that name.");
export const CALM = need((n) => !laptop(n)?.op, "Git is in the middle of something. The box above the input shows how to finish it or how to go back.");
export const ATTACHED = need((n) => !!laptop(n)?.head.branch, (n) => `You are standing on a commit, not on a branch. Type <code>git switch ${hasOwn(n) ? "{branch}" : "main"}</code> to go back, or restart this step.`);
export const MAIN_CLEAN = need((n) => within(n, at(laptop(n), "main"), newest(n)) && within(n, at(fork(n), "main"), newest(n)), "One of your <code>main</code> branches has changed. In this lesson, <code>main</code> only follows the original project.");
export const OTHERS = need((n) => ["src/server.js", "src/router.js", "docs/setup.md"].every((p) => untouched(n, p)), "You changed another file too. This lesson only changes <code>README.md</code>.");
export const BRANCH = need((n) => !onMain(n) && laptop(n)?.head.branch === n.branch, (n) => (hasOwn(n) ? "You are not on your own branch now. Type <code>git switch {branch}</code> to go back to it."
  : "Your own branch is gone. Press <b>Restart this step</b> to get it back."));
export const FOLLOWS = need((n) => !!forkTip(n) && tracked(n), "Your branch does not follow the branch on your fork any more.");
export const NOT_MERGED = need((n) => !n.v.prs.some((p) => p.state === "merged"), "Your change is merged already. In this lesson, a maintainer does that at the end.");
export const PR_OPEN = need((n) => myPr(n)?.state === "open", "Your pull request is closed now. The next steps need it open.");
export const STILL = need(synced, "This step only downloads. Your own branch should not move yet.");
export const NEWS = need((n) => at(laptop(n), "upstream/main") === newest(n), "Your laptop does not have the newest version of the project. Type <code>git fetch upstream</code>.");
export const TIDY = need(tidy, "You have a change that is not in a commit. A rebase needs a clean folder first.");
