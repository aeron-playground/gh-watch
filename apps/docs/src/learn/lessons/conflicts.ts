// Lesson 2, "Fix a conflict": two people change the same line, and you solve it with a rebase and with a merge.
import { conflictBlocks, pickSide, type Action } from "@gh-watch/git-sim/start";
import type { Check, Lesson, Need, Now } from "../lesson.ts";
import { committed, didRun, head, joined, laptop, myPr, own, stateOf, tidy, within, working } from "./checks.ts";
import { FIXED, LUMEN_CLONED } from "./lumen.ts";
import { need, newest, synced, ATTACHED, BRANCH, CALM, CLONED, FOLLOWS, INSIDE, MAIN_CLEAN, NEWS, OTHERS, PR_OPEN, STILL, TIDY, UPSTREAM } from "./needs.ts";

const README = "README.md";
const FAST = "It starts in one second.", INSTALL = "Install it with one command.";
const MINE = { fast: "It starts in half a second.", install: "Install it with npm, in one command." };
const THEIRS = { fast: "It starts in one second on any laptop.", install: "Install it with one short command." };
const ANSWER = "Install it with npm, in one short command.";
const JONAS_1 = FIXED.replace(FAST, THEIRS.fast), JONAS_2 = JONAS_1.replace(INSTALL, THEIRS.install);
const jonas = (message: string, text: string): Action => ({ type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message, files: { [README]: text } });

const doing = (n: Now): string | undefined => laptop(n)?.op?.kind;
const has = (text: string | undefined, ...lines: string[]): boolean => lines.every((l) => text?.split("\n").includes(l));
const marked = (text: string | undefined): boolean => /^(<{7}|={7}|>{7})( |$)/m.test(text ?? "");
const taken: Check = (n) => /^[^U?] $/.test(stateOf(n, README)); // git has the file as it is in the folder now
const answered: Check = (n) => working(n, README) !== undefined && !marked(working(n, README));
const onTop: Check = (n) => within(n, newest(n), head(n));

const unless = (kind: string, { ok, say }: Need): Need => ({ ok: (n) => doing(n) === kind || ok(n), say }); // not asked while git is busy with that
const NOT_MERGED = need((n) => myPr(n)?.state !== "merged", "Your pull request is merged already. This lesson needs it open.");
const WORDS = need((n) => has(committed(n, README), MINE.fast, MINE.install), "The two lines you changed in <code>README.md</code> are not in your last commit any more. This lesson needs them.");
const NPM = need((n) => has(working(n, README), MINE.install), (n) => doing(n) === "rebase" && working(n, README) === JONAS_1
  ? stateOf(n, README).startsWith("U") ? "This is Jonas's whole file, so your line about npm is gone too. In a rebase, your own side is called <code>--theirs</code>."
    : "This is Jonas's whole file, and <code>git add</code> took it as your answer. <b>Restart this step</b> brings your line about npm back."
  : "Your line about npm is gone from <code>README.md</code>. The next chapter needs it, so only change the line with the conflict.");
const NO_MERGE = need((n) => doing(n) !== "merge" && !joined(n), "You used a merge. That works too, and it comes in the last chapter. Here we practice a rebase.");
const stopped = (what: string) => (n: Now): string => `The ${what} is stopped, ` + (tidy(n) ? `and everything is back to how it was. Type <code>git ${what} upstream/main</code> to begin it again.`
  : "but your folder has changes that are not in a commit. Type <code>git reset --hard</code> to throw them away.");
const REBASING = need((n) => doing(n) === "rebase" || onTop(n), stopped("rebase"));
const KEPT = need((n) => doing(n) === "rebase" || own(n).length > 0, "Your own commit is gone from this branch. That happens after <code>--skip</code>, after a reset, or when nothing of your change is left. <b>Restart this step</b> brings it back.");
const NOT_SAVED = need((n) => !marked(committed(n, README)), "The marker lines are saved in a commit now. Git does not check that. Press <b>Restart this step</b> to try again.");
const HERE = need((n) => working(n, README) !== undefined, "<code>README.md</code> is gone from your folder. Press <b>Restart this step</b> to get it back.");
const WHOLE = need((n) => !marked(working(n, README)) || conflictBlocks(working(n, README)!).length > 0, "A marker line is still in <code>README.md</code>, without the others. Press <b>Edit</b> and take it out.");
const ANSWERED = need(answered, "<code>README.md</code> has marker lines again. Take them out with a button or with <b>Edit</b>.");
const NO_REBASE = need((n) => doing(n) !== "rebase" && (joined(n) || !onTop(n)), "You used a rebase again. That works too, but here we practice a merge.");
const NOT_YET = need((n) => doing(n) === "merge" || !joined(n), "You finished the merge already. That is fine, but this step shows how to stop one.");
const MERGING = need((n) => doing(n) === "merge" || joined(n), stopped("merge"));
const SWEPT = need((n) => MERGING.ok(n) || tidy(n), stopped("merge"));
const CLEAN = need((n) => doing(n) === "merge" || tidy(n), "You have a change that is not in a commit. Git can refuse to merge then. Save it in a commit first, or undo it.");
const JOINED = need((n) => joined(n) && onTop(n), "The merge commit is gone from your branch. This step needs it.");

const PROJECT = [CLONED, INSIDE, UPSTREAM, MAIN_CLEAN, OTHERS, NOT_MERGED];
const CALM_BRANCH = [...PROJECT, CALM, ATTACHED, BRANCH, FOLLOWS];
const SHARED = [...CALM_BRANCH, PR_OPEN];
const IN_REBASE = [...PROJECT, NO_MERGE, unless("rebase", ATTACHED), unless("rebase", BRANCH), PR_OPEN, NEWS, KEPT, REBASING, NOT_SAVED, HERE, NPM];
const IN_MERGE = [...PROJECT, unless("rebase", ATTACHED), unless("rebase", BRANCH), KEPT, NO_REBASE, FOLLOWS, PR_OPEN, NEWS, NOT_SAVED, HERE];

const CURRENT = "ref:laptop:{branch}";
const NEWS_DRAG = { say: "Or drag the blue <b>lumen-dev/lumen</b> block down to your laptop.", what: "repo:original", onto: "place:laptop" };
const ADD_DRAG = { say: "Or drag <b>README.md</b> from Changed to Staged.", what: `file:${README}`, onto: "staged" };
const MERGE_DRAG = { say: "Or drag the <b>upstream/main</b> label onto your <b>{branch}</b> label.", what: "ref:laptop:upstream/main", onto: "label:{branch}" };
const FETCH: [string, string][] = [["git fetch", "download new commits, and change nothing else"], ["upstream", "from the original project"]];
const ADD: [string, string][] = [["git add", "tell git that this file is fixed"], [README, "the file with the conflict"]];

// Show me writes one answer: your own side, or a line with something from both.
const answer = (n: Now, change: (text: string) => string): Action[] => {
  const text = working(n, README) ?? "";
  return conflictBlocks(text).length ? [{ type: "edit", path: README, text: change(text) }] : [];
};
const addAgain = (n: Now): string[] => (taken(n) ? [] : ["git add README.md"]); // for words that changed after git add

export const CONFLICTS: Lesson = {
  id: "conflicts",
  version: 1,
  title: "Fix a conflict",
  then: { id: "playground", name: "Open the playground" },
  chapters: ["Two people, one line", "The rebase stops", "Fix it", "The other way: merge"],
  scenario: LUMEN_CLONED,
  setup: [
    "git switch -c quick-start",
    { type: "edit", path: README, text: FIXED.replace(FAST, MINE.fast).replace(INSTALL, MINE.install) },
    'git commit -am "Say how to start fast"',
    "git push -u origin quick-start",
  ],
  steps: [
    {
      id: "open", chapter: 0, title: "Open your pull request",
      text: "You changed two lines in <code>README.md</code>. Your commit is on your fork already. Now ask the project to take it.",
      command: "gh pr create --fill",
      parts: [["gh pr", "pull requests on GitHub"], ["create", "open a new one"], ["--fill", "use my commit message as the title"]],
      drag: { say: "Or drag <b>{branch}</b> from your fork up to <b>lumen-dev/lumen</b>.", what: "ref:fork:{branch}", onto: "place:original" },
      needs: [...CALM_BRANCH, WORDS], goal: (n) => myPr(n)?.state === "open",
      after: "Your PR is open. While you wait for an answer, other people keep working on the same project.",
    },
    {
      id: "faster", chapter: 0, title: "Jonas was faster",
      before: () => [jonas("Say it works on any laptop", JONAS_1)],
      text: "Jonas changed <code>README.md</code> too, and his change is in the project already. Look at your PR: it says <b>Conflicts</b> now. First, get his commit.",
      command: "git fetch upstream", parts: FETCH, drag: NEWS_DRAG,
      needs: [...SHARED, STILL, WORDS], goal: NEWS.ok,
      after: "You both started from the same dot, and you both changed line 3. Git cannot put these two together alone.",
    },
    {
      id: "rebase", chapter: 1, title: "Move your work on top", stops: true,
      text: "Do what you always do: put your commit on top of the newest version. This time git will stop in the middle. That is fine.",
      command: "git rebase upstream/main",
      parts: [["git rebase", "copy my commits onto a new place"], ["upstream/main", "the newest version of the original"]],
      drag: { say: "Or drag your <b>{branch}</b> label onto <b>upstream/main</b>.", what: CURRENT, onto: "label:upstream/main" },
      needs: [...PROJECT, NO_MERGE, unless("rebase", ATTACHED), unless("rebase", BRANCH), PR_OPEN, NEWS, unless("rebase", TIDY), unless("rebase", KEPT), NPM],
      goal: (n) => doing(n) === "rebase" || onTop(n),
      after: (n) => (doing(n) === "rebase"
        ? "This is a <b>conflict</b>. It is a question, not an error. You and Jonas both changed line 3, and git asks which words you want. Nothing is lost."
        : onTop(n) && own(n).length ? "The rebase is finished already. So the next steps are done too."
          : "You left the rebase, so your commit is not on top yet. You can always do that. Next takes you back into the conflict."),
    },
    {
      id: "where", chapter: 1, title: "Ask git where you are",
      text: "Git stopped in the middle of its work. When you don't know what is going on, ask. This command changes nothing.",
      command: "git status",
      parts: [["git", "the tool that keeps the history"], ["status", "show where I am and which files need me"]],
      needs: IN_REBASE, goal: (n) => didRun(n, /^git status\b/) || doing(n) !== "rebase",
      after: (n) => (didRun(n, /^git status .*-(s|-short)/)
        ? "<code>UU</code> in front of a file means that both sides changed it, and git waits for your answer. This is the short form. <code>git status</code> alone also names the command to go on, and the one to go back."
        : "Read it slowly, it says everything. <b>both modified</b> marks a file with a question. It also names the command to go on, and the one to go back."),
    },
    {
      id: "choose", chapter: 2, title: "Choose the words",
      text: "Look at <code>README.md</code>. Git wrote both answers into it, between three marker lines. The top one is from Jonas. The bottom one is yours, because a rebase puts your commit on top of his. Press a button to keep one, or both.",
      fix: (n) => answer(n, (text) => pickSide(text, "theirs")),
      needs: [...IN_REBASE, WHOLE], goal: answered,
      after: "The marker lines are gone, and the file reads like a normal file again. You decide what is right. Git never does.",
    },
    {
      id: "add", chapter: 2, title: "Tell git it is fixed",
      text: "Git does not read your words. It waits until you say that the file is fixed. You say it with <code>git add</code>.",
      command: "git add README.md", parts: ADD, drag: ADD_DRAG,
      needs: [...IN_REBASE, ANSWERED], goal: taken,
      after: "The file is not in conflict any more. Git has no open questions now.",
    },
    {
      id: "continue", chapter: 2, title: "Go on",
      text: "The rebase is still waiting. Tell it to go on. It saves your commit in its new place.",
      command: "git rebase --continue",
      parts: [["git rebase", "the rebase that stopped"], ["--continue", "go on, my files are fixed"]],
      drag: { say: "Or drag the staged file onto the dashed circle.", what: `staged:${README}`, onto: "next" }, fix: addAgain,
      needs: [...IN_REBASE, ANSWERED], goal: (n) => !doing(n) && onTop(n) && own(n).length > 0,
      after: (n) => `Your commit sits on top of the one from Jonas now, with a new id. ${synced(n) ? "" : "Your fork still has the old copy. It is the dot with the green label <code>origin/{branch}</code>. "}On your own computer, git first shows your message in an editor. Save it and close it.`,
    },
    {
      id: "force", chapter: 2, title: "Update your pull request",
      text: "Your fork still has the old copy, so a plain <code>git push</code> gets refused. This is your own branch. So you may replace it, the careful way.",
      command: "git push --force-with-lease",
      parts: [["git push", "send my commits to GitHub"], ["--force-with-lease", "replace what is there, but only if nobody else changed it"]],
      drag: { say: "Or drag the <b>{branch}</b> label up to your fork.", what: CURRENT, onto: "place:fork" },
      needs: [...SHARED, NO_MERGE, NEWS, KEPT, REBASING, NOT_SAVED, NPM], goal: synced,
      after: "Look at your PR: the <b>Conflicts</b> mark is gone. Mira can merge it now.",
    },
    {
      id: "again", chapter: 3, title: "Jonas again",
      before: () => [jonas("Say how short the command is", JONAS_2)],
      text: "Before Mira could merge, Jonas changed one more line that you changed too. In a busy project this happens a lot. Get the news.",
      command: "git fetch upstream", parts: FETCH, drag: NEWS_DRAG,
      needs: [...SHARED, NO_MERGE, STILL, NPM], goal: NEWS.ok,
      after: "The project is one commit ahead of you again. This time you will not rebase. There is a second way.",
    },
    {
      id: "merge", chapter: 3, title: "Merge this time", stops: true,
      text: "A <b>merge</b> does not copy your commit. It brings both sides together in one new commit. Git will stop with the same kind of question.",
      command: "git merge upstream/main",
      parts: [["git merge", "bring another line of work into my branch"], ["upstream/main", "the newest version of the original"]],
      drag: MERGE_DRAG,
      needs: [...IN_MERGE, CLEAN, NPM], goal: (n) => doing(n) === "merge" || joined(n),
      after: "The same markers, but the sides have changed places. In a merge your words are at the <b>top</b>. You stand on your own branch, and the work of Jonas comes in.",
    },
    {
      id: "abort", chapter: 3, title: "The safe way out",
      text: "Maybe this is a bad moment. You can always walk away from a conflict. <code>--abort</code> puts everything back to how it was.",
      command: "git merge --abort",
      parts: [["git merge", "the merge that stopped"], ["--abort", "forget it, and put everything back"]],
      needs: [...IN_MERGE, NOT_YET, SWEPT], goal: (n) => !doing(n) && synced(n) && tidy(n),
      after: "The markers are gone, and your commit is untouched. <code>git rebase --abort</code> does the same for a rebase. So you can always try, and go back.",
    },
    {
      id: "once-more", chapter: 3, title: "Once more", stops: true,
      text: "Now start the same merge again. This time you will finish it.",
      command: "git merge upstream/main",
      parts: [["git merge", "bring another line of work into my branch"], ["upstream/main", "the newest version of the original"]],
      drag: MERGE_DRAG,
      needs: [...IN_MERGE, CLEAN, NPM], goal: (n) => doing(n) === "merge" || joined(n),
      after: "The same question is back. Now answer it with your own words.",
    },
    {
      id: "write", chapter: 3, title: "Write it yourself",
      text: `You say that it uses npm. Jonas says that the command is short. Both are right. Press <b>Edit</b> above the file. Take out the three marker lines, and write one line that says both, like: <b>${ANSWER}</b>`,
      fix: (n) => answer(n, (text) => pickSide(text, "ours").replace(MINE.install, ANSWER)),
      needs: [...IN_MERGE, MERGING, WHOLE], goal: answered,
      after: "The best answer is often a new line that neither of you wrote. Just leave no marker lines behind, because git does not check that.",
    },
    {
      id: "add-2", chapter: 3, title: "Tell git it is fixed",
      text: "You know this one. Say that the file is ready.",
      command: "git add README.md", parts: ADD, drag: ADD_DRAG,
      needs: [...IN_MERGE, MERGING, ANSWERED], goal: taken,
      after: "No open questions. The merge can be saved now.",
    },
    {
      id: "save", chapter: 3, title: "Save the merge",
      text: "A merge ends with a commit. Git has a message ready for it, so take that one.",
      command: "git commit --no-edit",
      parts: [["git commit", "save the staged changes in the history"], ["--no-edit", "take the message that git has ready"]],
      drag: { say: "Or drag the staged file onto the dashed circle.", what: `staged:${README}`, onto: "next" }, fix: addAgain,
      needs: [...IN_MERGE, MERGING, ANSWERED], goal: (n) => !doing(n) && joined(n) && onTop(n),
      after: "Two lines meet in the new dot: one from you, and one from Jonas. Your own commit still has the same id, because nothing was copied.",
    },
    {
      id: "push", chapter: 3, title: "Push, without force",
      text: "Your fork knows every commit you had before. You only added new ones. So a plain push is enough.",
      command: "git push",
      parts: [["git push", "send my new commits to the place git remembers"]],
      drag: { say: "Or drag the <b>{branch}</b> label up to your fork.", what: CURRENT, onto: "place:fork" },
      needs: [...SHARED, JOINED, NEWS, NOT_SAVED], goal: synced,
      after: "Now you know both ways. A rebase gives a straight line, but new ids and a careful force push. A merge keeps every id, but adds a commit. Ask the project which one they like.",
    },
  ],
};
