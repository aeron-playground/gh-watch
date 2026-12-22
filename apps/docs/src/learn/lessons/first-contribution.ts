// Lesson 1, "Your first contribution": from a fork to a merged pull request.
import type { Action } from "@gh-watch/git-sim/start";
import type { Check, Lesson, Need, Now } from "../lesson.ts";
import { at, committed, didRun, fork, head, inside, joined, laptop, myPr, original, originIsFork, own, safeToDelete, stateOf, tidy, untouched, upstreamIs, wasRefused, within, working } from "./checks.ts";
import { LUMEN, ROUTER, SETUP } from "./lumen.ts";

const README = "README.md", TITLES = ["# Lumne", "# Lumen"], LINES = ["Lumen is teh small web server.", "Lumen is the small web server."];
const line = (text: string | undefined, i: number): string => text?.split("\n")[i] ?? "";
const typoFixed = (text: string | undefined): boolean => line(text, 1) === LINES[1];
const titleFixed = (text: string | undefined): boolean => line(text, 0) === TITLES[1];
const newest = (n: Now): string => at(original(n), "main")!;
const onMain: Check = (n) => laptop(n)?.head.branch === "main";
const forkTip = (n: Now): string | undefined => at(fork(n), n.branch);
const synced: Check = (n) => forkTip(n) === head(n);
const tracked: Check = (n) => laptop(n)?.labels.find((l) => l.name === n.branch)?.track?.upstream === `origin/${n.branch}`;

// What must stay true. The coach says the sentence when it does not.
const need = (ok: Check, say: Need["say"]): Need => ({ ok, say });
const NOT_ORIGINAL = need((n) => !laptop(n) || originIsFork(n), "You cloned the original project, not your fork. You cannot push to the original, so this lesson works with your own copy.");
const CLONED = need((n) => !!laptop(n) && originIsFork(n), "Your laptop does not know your fork as <code>origin</code> any more. The next steps need that name.");
const INSIDE = need(inside, "You left the project folder. Type <code>cd lumen</code> to go back in.");
const UPSTREAM_OK = need((n) => upstreamIs(n) !== "wrong", "The name <code>upstream</code> points at another project. It must be the address of <b>lumen-dev/lumen</b>.");
const UPSTREAM = need((n) => upstreamIs(n) === "right", "Your laptop does not know the original as <code>upstream</code> any more. The next steps need that name.");
const CALM = need((n) => !laptop(n)?.op, "Git is in the middle of something. The yellow bar shows how to finish it or how to go back.");
const hasOwn: Check = (n) => !!laptop(n)?.labels.some((l) => l.kind === "local" && l.name === n.branch); // your branch is there
const ATTACHED = need((n) => !!laptop(n)?.head.branch, (n) => `You are standing on a commit, not on a branch. Type <code>git switch ${hasOwn(n) ? "{branch}" : "main"}</code> to go back, or restart this step.`);
const MAIN_CLEAN = need((n) => within(n, at(laptop(n), "main"), newest(n)) && within(n, at(fork(n), "main"), newest(n)), "One of your <code>main</code> branches has changed. In this lesson, <code>main</code> only follows the original project.");
const OTHERS = need((n) => ["src/server.js", "src/router.js", "docs/setup.md"].every((p) => untouched(n, p)), "You changed another file too. This lesson only changes <code>README.md</code>.");
const BRANCH = need((n) => !onMain(n) && laptop(n)?.head.branch === n.branch, (n) => (hasOwn(n) ? "You are not on your own branch now. Type <code>git switch {branch}</code> to go back to it."
  : "Your own branch is gone. Press <b>Restart this step</b> to get it back."));
const README_OK = need((n) => TITLES.includes(line(working(n, README), 0)) && LINES.includes(line(working(n, README), 1)), "The first lines of <code>README.md</code> are not what this step needs.");
const TITLE_LATER = need((n) => !titleFixed(working(n, README)), "You fixed the title of <code>README.md</code> early. It gets its own step later.");
const TYPO_FIXED = need((n) => typoFixed(working(n, README)), "The typo is back in <code>README.md</code>. This step needs the fixed file.");
const FIX_SAVED = need((n) => stateOf(n, README) === "  " && typoFixed(committed(n, README)) && own(n).length > 0, "Your fix to <code>README.md</code> is no longer saved in a commit on this branch.");
const REMEMBERED = need((n) => !synced(n) || tracked(n), "The push worked, but git does not remember this place yet. Push once more, this time with <code>-u</code>.");
const FOLLOWS = need((n) => !!forkTip(n) && tracked(n), "Your branch does not follow the branch on your fork any more.");
const NOT_MERGED = need((n) => !n.v.prs.some((p) => p.state === "merged"), "Your change is merged already. In this lesson, a maintainer does that at the end.");
const PR_OPEN = need((n) => myPr(n)?.state === "open", "Your pull request is closed now. The next steps need it open.");
const SAME_STORY = need((n) => within(n, forkTip(n), head(n)), "You changed an old commit, so your fork and your laptop have a different history. Here we add a new commit.");
const TWO_SAVED = need((n) => stateOf(n, README) === "  " && titleFixed(committed(n, README)) && typoFixed(committed(n, README)) && own(n).length > 1, "Your two fixes to <code>README.md</code> are no longer saved as two commits on this branch.");
const STILL = need(synced, "This step only downloads. Your own branch should not move yet.");
const NEWS = need((n) => at(laptop(n), "upstream/main") === newest(n), "Your laptop does not have the newest version of the project. Type <code>git fetch upstream</code>.");
const NO_MERGE = need((n) => !joined(n), "You used a merge, and now there is an extra commit that joins two lines. That works too, but here we practice a rebase.");
const ON_TOP = need((n) => within(n, newest(n), head(n)), "Your work is no longer on top of the newest version of the project.");
const PR_MERGED = need((n) => myPr(n)?.state === "merged", "This step is about your merged pull request, and now another one is in its place.");
const BRANCH_DONE = need((n) => safeToDelete(n, n.branch), "Your branch <code>{branch}</code> has a commit that is not part of the project. This lesson needs the branch as it was merged.");
const ON_MAIN = need(onMain, "This step works on <code>main</code>. Type <code>git switch main</code> to go there.");
const MAIN_NEW = need((n) => at(laptop(n), "main") === newest(n), "The <code>main</code> on your laptop is not the newest one any more.");
const TIDY = need(tidy, "You have a change that is not in a commit. A rebase needs a clean folder first.");
const SAVED = need((n) => stateOf(n, README) === "  ", "<code>README.md</code> has a change that is not in a commit.");

const PROJECT = [CLONED, INSIDE, UPSTREAM, CALM, ATTACHED, MAIN_CLEAN, OTHERS]; // from the branch step on
const EDITING = [...PROJECT, NOT_MERGED, BRANCH, README_OK];
const SHARED = [...EDITING, PR_OPEN, FOLLOWS]; // while the pull request is open
const KEEPING_UP = [...SHARED, NO_MERGE, TWO_SAVED];
const MERGED = [...PROJECT, PR_MERGED, SAVED, BRANCH_DONE];

const REPO = "https://github.com/lumen-dev/lumen.git";
const CURRENT = "ref:laptop:{branch}";

export const FIRST: Lesson = {
  id: "first-contribution",
  version: 1,
  title: "Your first contribution",
  chapters: ["Get your own copy", "Make a change", "Share it", "Change your PR", "Keep up", "Merged"],
  scenario: LUMEN,
  steps: [
    {
      id: "fork", chapter: 0, title: "Fork the project",
      text: "You found a typo in <b>lumen-dev/lumen</b>. You are not allowed to change their project directly. So first you make your own copy of it on GitHub. That copy is called a <b>fork</b>.",
      command: "gh repo fork lumen-dev/lumen",
      parts: [["gh", "GitHub's own command line tool"], ["repo fork", "make my own copy of a project on GitHub"], ["lumen-dev/lumen", "the project to copy: owner/name"]],
      drag: { say: "Or drag the blue <b>lumen-dev/lumen</b> block onto the empty place under it.", what: "repo:original", onto: "place:fork" },
      needs: [NOT_ORIGINAL], goal: (n) => !!fork(n),
      after: "Every commit was copied. Each dot is one commit: one saved change. The fork is yours, so you can change anything in it. The original stays safe.",
    },
    {
      id: "clone", chapter: 0, title: "Bring it to your laptop",
      text: "Your fork lives on GitHub. To work on it, you need the files on your own computer. Downloading a project with its full history is called a <b>clone</b>.",
      command: "git clone https://github.com/you/lumen.git",
      parts: [["git", "the tool that keeps the history"], ["clone", "download a project with its full history"], ["https://github.com/you/lumen.git", "the address of your fork"]],
      drag: { say: "Or drag the green <b>you/lumen</b> block down to your laptop.", what: "repo:fork", onto: "place:laptop" },
      needs: [NOT_ORIGINAL], goal: (n) => !!laptop(n) && originIsFork(n),
      after: "The commits flew down. Git also remembers where they came from, and calls that place <code>origin</code>. The green label <code>origin/main</code> is your laptop's memory of your fork.",
    },
    {
      id: "cd", chapter: 0, title: "Go into the folder",
      text: "The clone made a new folder called <b>lumen</b>. Git only works inside a project folder. So go into it first. Many people forget this step.",
      command: "cd lumen",
      parts: [["cd", "change folder: go into another folder"], ["lumen", "the folder that the clone made"]],
      needs: [CLONED], goal: inside,
      after: "You are inside the project now. The prompt in the terminal shows the folder and the branch: <code>~/lumen (main)</code>. If git ever says <b>not a git repository</b>, you are in the wrong folder.",
    },
    {
      id: "upstream", chapter: 0, title: "Remember the original",
      text: "The original project will keep changing. Give it a name on your laptop too, so you can get its news later. People call it <b>upstream</b>.",
      command: `git remote add upstream ${REPO}`,
      parts: [["git remote", "the places this project knows"], ["add", "save a new one"], ["upstream", "the name you give it"], [REPO, "the address of the original project"]],
      drag: { say: "Or drag the blue <b>lumen-dev/lumen</b> block down to your laptop.", what: "repo:original", onto: "place:laptop" },
      needs: [CLONED, INSIDE, UPSTREAM_OK], goal: (n) => upstreamIs(n) === "right",
      after: "Nothing moved in the graph: you only saved an address. Now git knows two places. <code>origin</code> is your fork, <code>upstream</code> is the original. Next time, <code>gh repo fork lumen-dev/lumen --clone</code> does all of this in one go.",
    },
    {
      id: "branch", chapter: 1, title: "Start a branch",
      text: "Don't work on <code>main</code>. Make a <b>branch</b> for this one change. Then your work stays separate, and <code>main</code> stays clean.",
      command: "git switch -c fix-typo",
      parts: [["git switch", "go to a branch"], ["-c", "create it first"], ["fix-typo", "the name of the new branch. You can pick your own."]],
      needs: PROJECT, goal: (n) => !onMain(n),
      after: "No new dot appeared. A branch is only a label that points at a commit. The orange <b>HEAD</b> mark shows where you are now: on <code>{branch}</code>.",
    },
    {
      id: "typo", chapter: 1, title: "Fix the typo",
      text: "Now the real work. The file <code>README.md</code> on your laptop has a wrong word. Find <b>teh</b> in the file and click it.",
      edit: { path: README, from: "teh", to: "the" },
      needs: [...EDITING, TITLE_LATER], goal: (n) => typoFixed(working(n, README)),
      after: "The file changed, but git has saved nothing yet. The file now shows up under <b>Changed</b>.",
    },
    {
      id: "look", chapter: 1, title: "Look before you save",
      text: "Check what you changed. This command changes nothing, so use it as often as you like. After it, try <code>git diff</code> too.",
      command: "git status",
      parts: [["git", "the tool that keeps the history"], ["status", "show where I am and which files changed"]],
      needs: [...EDITING, TITLE_LATER, TYPO_FIXED], goal: (n) => didRun(n, /^git (status|diff)\b/),
      after: "<code>git status</code> tells you where you are and which files changed. <code>git diff</code> shows the exact lines: red is the old line, green is the new one.",
    },
    {
      id: "stage", chapter: 1, title: "Pick what to save",
      text: "You choose what goes into the next commit. Putting a change on that list is called <b>staging</b>.",
      command: "git add README.md",
      parts: [["git add", "put a change on the list for the next commit"], ["README.md", "the file to add"]],
      drag: { say: "Or drag <b>README.md</b> from Changed to Staged.", what: "file:README.md", onto: "staged" },
      needs: [...EDITING, TITLE_LATER, TYPO_FIXED], goal: (n) => stateOf(n, README) === "M " || typoFixed(committed(n, README)),
      after: "A dashed circle appeared on the graph. That is your next commit, waiting. Why two steps? If you changed five files, you can save only two of them now.",
    },
    {
      id: "commit", chapter: 1, title: "Save it as a commit",
      text: "Now save it for real. Add a short message that says what you did. Other people will read it.",
      command: 'git commit -m "Fix typo in README"',
      parts: [["git commit", "save the staged changes in the history"], ["-m", "the message comes next"], ['"Fix typo in README"', "a short line that says what you did"]],
      drag: { say: "Or drag the staged file onto the dashed circle.", what: "staged:README.md", onto: "next" },
      needs: [...EDITING, TITLE_LATER, TYPO_FIXED], goal: FIX_SAVED.ok,
      after: "The dashed circle became a real commit. It is orange because it is yours. The label <code>{branch}</code> moved forward with it, and <code>main</code> stayed behind.",
    },
    {
      id: "push", chapter: 2, title: "Push it up",
      text: "Your commit lives only on your laptop. Look up: your fork does not have it. <b>Push</b> sends it there.",
      command: "git push -u origin {branch}",
      parts: [["git push", "send my commits to GitHub"], ["-u", "remember this place for next time"], ["origin", "your fork"], ["{branch}", "the branch to send"]],
      drag: { say: "Or drag the <b>{branch}</b> label up to <b>you/lumen</b>.", what: CURRENT, onto: "place:fork" },
      needs: [...EDITING, TITLE_LATER, FIX_SAVED, REMEMBERED], goal: (n) => synced(n) && tracked(n),
      after: "Your commit flew up to your fork. <code>-u</code> tells git to remember this place. Next time, a plain <code>git push</code> is enough.",
    },
    {
      id: "pr", chapter: 2, title: "Open a pull request",
      text: "Now ask the project to take your change. That question is called a <b>pull request</b>, or PR.",
      command: "gh pr create --fill",
      parts: [["gh pr", "pull requests on GitHub"], ["create", "open a new one"], ["--fill", "use my commit message as the title"]],
      drag: { say: "Or drag <b>{branch}</b> from your fork up to <b>lumen-dev/lumen</b>.", what: "ref:fork:{branch}", onto: "place:original" },
      needs: [...EDITING, TITLE_LATER, FIX_SAVED, FOLLOWS, STILL], goal: (n) => myPr(n)?.state === "open",
      after: "Your PR is open. A PR is not a copy of your commit. It <b>follows your branch</b>. Keep that in mind for the next chapter.",
    },
    {
      id: "review", chapter: 3, title: "They ask for more",
      before: (n) => [{ type: "review", pr: myPr(n)?.number ?? 0, by: "mira", state: "changes", text: "Nice! The title has a typo as well. Can you fix it in this PR too?" }],
      text: "A maintainer is a person who runs the project. One of them answered your PR. This is normal, and it is good news. Click <b>Lumne</b> in the file to fix it. Then commit:",
      edit: { path: README, from: "Lumne", to: "Lumen" },
      command: 'git commit -am "Fix the title too"',
      parts: [["git commit", "save changes in the history"], ["-am", "stage every changed file first, and take a message"], ['"Fix the title too"', "what you did this time"]],
      needs: [...SHARED, SAME_STORY, TYPO_FIXED], goal: TWO_SAVED.ok,
      after: "A second orange commit, on the same branch. <code>-am</code> stages and commits in one go. Look up: your fork and the PR do not have it yet.",
    },
    {
      id: "push-again", chapter: 3, title: "Add it to the same PR",
      text: "Do <b>not</b> open a new PR. Yours follows your branch, so you only push again.",
      command: "git push",
      parts: [["git push", "send my new commits to the place git remembers"]],
      drag: { say: "Or drag the <b>{branch}</b> label up to your fork again.", what: CURRENT, onto: "place:fork" },
      needs: [...SHARED, SAME_STORY, TWO_SAVED], goal: synced,
      after: "Look at the PR card: it shows 2 commits now. Every push to this branch lands in the open PR.",
    },
    {
      id: "fetch", chapter: 4, title: "The project moved on",
      before: (): Action[] => [
        { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Add a port note", files: { "docs/setup.md": SETUP + "The port is 8080.\n" } },
        { type: "push", by: "mira", repo: "lumen-dev/lumen", branch: "main", message: "Say what the router does", files: { "src/router.js": "// Finds the file for each address.\n" + ROUTER } },
      ],
      text: "While you worked, two other changes landed in the original project. Your branch is built on the old version. First, get the news.",
      command: "git fetch upstream",
      parts: [["git fetch", "download new commits, and change nothing else"], ["upstream", "from the original project"]],
      drag: { say: "Or drag the blue <b>lumen-dev/lumen</b> block down to your laptop.", what: "repo:original", onto: "place:laptop" },
      needs: [...SHARED, STILL, TWO_SAVED], goal: NEWS.ok,
      after: "The two new commits are on your laptop now, under the blue label <code>upstream/main</code>. <b>Fetch only downloads.</b> Your own branches did not move.",
    },
    {
      id: "rebase", chapter: 4, title: "Move your work on top",
      text: "Now put your two commits on top of the newest version. This is called a <b>rebase</b>.",
      command: "git rebase upstream/main",
      parts: [["git rebase", "copy my commits onto a new place"], ["upstream/main", "the newest version of the original"]],
      drag: { say: "Or drag your <b>{branch}</b> label onto <b>upstream/main</b>.", what: CURRENT, onto: "label:upstream/main" },
      needs: [...KEEPING_UP, NEWS, TIDY], goal: ON_TOP.ok,
      after: "Look at the ids under your commits: they are new. Git did not move your commits. It made <b>new copies</b> on top. The faded ones are the old copies, and your fork still has those.",
    },
    {
      id: "rejected", chapter: 4, title: "Push… and get rejected", refused: true,
      text: "Try to push as usual. It will fail, and that is fine. Everyone meets this error one day.",
      command: "git push",
      parts: [["git push", "send my commits to the place git remembers"]],
      drag: { say: "Or drag the <b>{branch}</b> label up to your fork.", what: CURRENT, onto: "place:fork" },
      needs: [...KEEPING_UP, NEWS, ON_TOP], goal: (n) => wasRefused(n) || synced(n),
      after: (n) => (wasRefused(n)
        ? "Your fork has the old copies. Your laptop has the new ones. Git sees two different histories and stops, so that no work gets lost by accident."
        : "You went straight to a force push, so git did not refuse it. A plain <code>git push</code> fails here, because your fork had the old copies."),
    },
    {
      id: "lease", chapter: 4, title: "Force push, the careful way",
      text: "You know why it failed, and it is <b>your own</b> branch. So you may tell git: replace it with my version. <code>--force-with-lease</code> still stops if someone else pushed there in the meantime.",
      command: "git push --force-with-lease",
      parts: [["git push", "send my commits to GitHub"], ["--force-with-lease", "replace what is there, but only if nobody else changed it"]],
      drag: { say: "Or drag the <b>{branch}</b> label up once more.", what: CURRENT, onto: "place:fork" },
      needs: [...KEEPING_UP, NEWS, ON_TOP], goal: synced,
      after: "The old copies are gone, and your PR is up to date. Never force push to <code>main</code>, or to a branch that other people work on.",
    },
    {
      id: "merged", chapter: 5, title: "Your work is merged",
      before: (n) => [{ type: "merge-pr", pr: myPr(n)?.number ?? 0, by: "mira", how: "merge" }],
      text: "The maintainer pressed Merge. Your commits are part of the project now. Go back to <code>main</code>.",
      command: "git switch main",
      parts: [["git switch", "go to a branch"], ["main", "the main line of the project"]],
      needs: MERGED, goal: onMain,
      after: "You are on <code>main</code>. Look at the file: the typos are back! Your <code>main</code> is still the old one, from the day you cloned. Switching branches changes your files.",
    },
    {
      id: "pull", chapter: 5, title: "Get the newest main",
      text: "<b>Pull</b> is fetch plus one more step: it also moves your branch forward.",
      command: "git pull upstream main",
      parts: [["git pull", "download new commits, and move my branch to them"], ["upstream", "from the original project"], ["main", "its main branch"]],
      needs: [...MERGED, ON_MAIN], goal: MAIN_NEW.ok,
      after: "Your <code>main</code> is now the same as the project's <code>main</code>, with your two commits inside. The typos are fixed here too.",
    },
    {
      id: "push-main", chapter: 5, title: "Update your fork too",
      text: "One place is still behind: <code>main</code> on your fork. Send it the new commits.",
      command: "git push origin main",
      parts: [["git push", "send my commits to GitHub"], ["origin", "to your fork"], ["main", "the branch to send"]],
      drag: { say: "Or drag the <b>main</b> label up to your fork.", what: "ref:laptop:main", onto: "place:fork" },
      needs: [...MERGED, ON_MAIN, MAIN_NEW], goal: (n) => at(fork(n), "main") === newest(n),
      after: "All three places have the same <code>main</code> now. Look how the dots line up from top to bottom.",
    },
    {
      id: "cleanup", chapter: 5, title: "Clean up",
      text: "The branch did its job. Delete the label. The commits are safe inside <code>main</code>.",
      command: "git branch -d {branch}",
      parts: [["git branch", "work with branches"], ["-d", "delete one, only if its commits are safe"], ["{branch}", "the branch that did its job"]],
      needs: [...MERGED, ON_MAIN, MAIN_NEW], goal: (n) => !at(laptop(n), n.branch),
      after: "That was a full contribution, from fork to merge. To delete the branch on your fork too, type <code>git push origin --delete {branch}</code>.",
    },
  ],
};
