import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createWorld, exec } from "@gh-watch/git-sim/start";
import "@gh-watch/git-sim/later";
import { BOOK, PAGES, STARTS, pageOf } from "../src/learn/book.ts";
import { play as begin } from "../src/learn/runner.ts";
import { SCENES } from "../src/learn/scenes.ts";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { tags } from "../scripts/html.mjs";
import { dist, element, read, visibleText } from "./dist.mjs";
import { changed, examples, happening, solved } from "../src/learn/story.ts";
import { play } from "./helpers/examples.mjs";

const DIR = new URL("../src/content/docs/learn/git/", import.meta.url);
const source = (slug) => readFileSync(new URL(`${slug || "index"}.mdx`, DIR), "utf8");
const built = (slug) => read(`learn/git/${slug ? slug + "/" : ""}index.html`);
const url = (slug) => `/gh-watch/learn/git/${slug ? slug + "/" : ""}`;
const menu = (html) => tags(/<nav class="sidebar[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "").filter((t) => t.name === "a").map((t) => t.attrs.href).filter((h) => h.startsWith("/gh-watch/"));
const LESSONS = [FIRST, CONFLICTS];

test("the table and the folder name the same pages", () => {
  assert.deepEqual(readdirSync(DIR).map((f) => f.replace(/\.mdx$/, "")).sort(), PAGES.map((p) => p.slug || "index").sort());
});

test("the book has its own menu, in the order of the table, and the guide has none of it", () => {
  assert.deepEqual(menu(built("")).filter((h) => h.startsWith(url(""))), PAGES.map((p) => url(p.slug)));
  assert.deepEqual(menu(read("guide/index.html")).filter((h) => h.startsWith(url(""))), [url("")]);
});

test("each menu ends with the way to the other parts of the site", () => {
  const others = ["/gh-watch/learn/", "/gh-watch/learn/playground/"];
  assert.deepEqual(menu(built("add")).slice(-3), [...others, "/gh-watch/guide/"]);
  assert.deepEqual(menu(read("guide/index.html")).slice(-3), [...others, url("")]);
});

test("a picture and the terminal above it call your new commit by the same id", () => {
  const html = element(built("branches"), "main"), made = /\[fix-typo ([0-9a-f]{7})\]/.exec(visibleText(html).replace(/\s+/g, " "))?.[1];
  assert.ok(made);
  assert.match(html, new RegExp(`<text[^>]*>${made}</text>`));
});

test("a step of a lesson links to its page of the book", () => {
  const all = Object.fromEntries(/data-read="([^"]+)"/.exec(read("learn/first-contribution/index.html"))[1].split(" ").map((x) => x.split(":")));
  assert.equal(all.branch, "branches");
  for (const slug of Object.values(all)) assert.ok(existsSync(dist(`learn/git/${slug}/index.html`)), slug);
  assert.match(element(read("learn/first-contribution/index.html"), "main"), /<a class="link" href="\.\.\/git\/remotes\/">Read about it<\/a>/);
});

test("next and previous never lead out of the book or out of the guide", () => {
  const links = (html) => tags(/<div class="pagination-links[\s\S]*?<\/div>/.exec(html)?.[0] ?? "").filter((t) => t.name === "a").map((t) => t.attrs.href);
  PAGES.forEach((p, i) => assert.deepEqual(links(built(p.slug)), [PAGES[i - 1], PAGES[i + 1]].filter(Boolean).map((x) => url(x.slug)), p.slug));
  assert.deepEqual(links(read("guide/good-to-know/index.html")).filter((h) => !h.startsWith("/gh-watch/guide/")), []);
});

test("every step of both lessons has a page that explains it, and the page links back", () => {
  for (const lesson of LESSONS) assert.deepEqual(lesson.steps.map((s) => s.id).filter((id) => !pageOf(lesson.id, id)), []);
  for (const lesson of LESSONS) for (const step of lesson.steps) {
    const p = pageOf(lesson.id, step.id);
    assert.ok(tags(element(built(p.slug), "main")).some((t) => t.name === "a" && t.attrs.href === `/gh-watch/learn/${lesson.id}/`), `${p.slug} does not link to ${lesson.id}`);
  }
});

test("the table names only real steps", () => {
  for (const p of PAGES) for (const [id, step] of p.steps ?? []) assert.ok(LESSONS.find((l) => l.id === id)?.steps.some((s) => s.id === step), `${p.slug}: ${id} ${step}`);
});

test("every page says something, and says in one sentence what it is about", () => {
  for (const p of PAGES) {
    assert.ok(existsSync(dist(`learn/git/${p.slug ? p.slug + "/" : ""}index.html`)), p.slug);
    assert.ok(visibleText(element(built(p.slug), "main")).split(" ").length > 120, `${p.slug || "index"} is nearly empty`);
    assert.match(source(p.slug), /^description: .{30,160}$/m, p.slug);
  }
});

test("a line of a page is a command, a change, a solved conflict or a teammate's push", () => {
  assert.deepEqual(happening("git edit x"), { kind: "run", line: "git edit x" });
  assert.deepEqual(happening("edit a.md|one|two"), { kind: "edit", path: "a.md", from: "one", to: "two" });
  assert.deepEqual(happening("mira you/lumen:fix docs/a.md|one|two|Say two"), { kind: "push", by: "mira", repo: "you/lumen", branch: "fix", path: "docs/a.md", from: "one", to: "two", message: "Say two" });
  for (const bad of ["edit a.md|one", "solve a.md", "jonas a.md|one|two"]) assert.throws(() => happening(bad), /cannot read/, bad);
  assert.equal(solved("a\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> main\nd\n", { path: "x", text: "both $& ways" }), "a\nboth $& ways\nd\n");
  assert.throws(() => solved("a\n", { path: "x", text: "b" }), /no conflict/);
  assert.throws(() => changed("a\n", { path: "x", from: "z", to: "b" }), /has no "z"/);
});

test("a block that is not run says why", () => {
  for (const p of PAGES) for (const e of examples(source(p.slug))) if (e.skip !== undefined) assert.ok(e.skip.length > 8, `${p.slug}: ${e.runs[0]?.line}`);
});

const fences = (mdx) => [...mdx.matchAll(/^ *```(?:console|sh)\b.*\n([\s\S]*?)^ *```$/gm)].map((m) => m[1]);

test("every git command that the book uses is in the table of commands", () => {
  const table = source("commands"), used = new Set(PAGES.flatMap((p) => fences(source(p.slug))).flatMap((b) => [...b.matchAll(/^ *(?:\$ )?git ([a-z][a-z-]+)/gm)].map((m) => m[1])));
  assert.ok(used.size > 35);
  assert.deepEqual([...used].filter((c) => c !== "tree" && !new RegExp(`^\\| .*\`git ${c}[ \`]`, "m").test(table)), []); // git tree is a made-up short name
});

const NEW = /does not have (\\"git [\w-]+\\"|interactive rebase) yet|is not a git command/; // what the simulator says about a command it does not know
test("the simulator never says that a command of the book does not exist", () => {
  const names = new Set([...source("commands").matchAll(/^\| \[`git ([a-z][a-z-]+)/gm)].map((m) => m[1]));
  assert.ok(names.size > 30, `only ${names.size} commands found`);
  const unknown = [...names].filter((n) => exec(createWorld(STARTS.cloned), `git ${n}`).err === "git.unknown-command");
  assert.deepEqual(unknown, ["lfs"]); // an extra program: without it, real git says the same
});

test("a page leads to the playground only when the simulator knows one of its commands", () => {
  const commands = [...source("commands").matchAll(/^\| \[`(.+?)`\]\(\.\.\/([\w-]+)\/.*?\)/gm)].map(([, line, slug]) => ({ slug, known: !NEW.test(JSON.stringify(exec(createWorld(STARTS.cloned), line).lines.map((l) => l.spans.map((s) => s.text).join("")))) }));
  const leads = PAGES.filter((p) => /<aside class="practise(?:(?!<\/aside>)[\s\S])*learn\/playground\/[?"]/.test(built(p.slug))).map((p) => p.slug), pages = new Set(commands.map((c) => c.slug));
  assert.deepEqual([...pages].filter((slug) => leads.includes(slug) !== commands.some((c) => c.slug === slug && c.known)), []);
  for (const slug of ["install", "name-and-login", "hooks"]) assert.ok(!leads.includes(slug), slug); // not in the table of commands
});

// What a reader wants to try after a page, and words that git answers only when the start fits.
const OWN = ["git log --oneline origin/main..HEAD", /Say that you need no account/]; // a commit that nobody else has
const PICK = ["git switch main && git cherry-pick better-readme", /1 file changed/];
const TRY = {
  head: OWN, diff: OWN, history: OWN, switch: OWN, undo: OWN, amend: OWN, reset: OWN, revert: OWN, rescue: OWN, secret: OWN, "wrong-branch": PICK, "cherry-pick": PICK,
  merge: ["git switch main && git merge better-readme", /Fast-forward/],
  rebase: ["git fetch upstream && git rebase upstream/main", /Successfully rebased/],
  "merge-or-rebase": ["git fetch upstream && git merge upstream/main", /THANKS\.md/],
  conflicts: ["git status", /both modified: +README\.md/],
  "fetch-and-pull": ["git fetch upstream", /main +-> upstream\/main/],
  push: ["git push -u origin better-readme", /\[new branch\]/],
  rejected: ['git commit --amend -m "Say it better" && git push', /rejected\] +better-readme/],
  "pull-requests": ["git push -u origin better-readme && gh pr create --fill", /\/pull\/\d/],
  review: ["gh pr view", /Say that you need no account/],
  "keep-up": ["git switch main && git pull upstream main", /THANKS\.md/],
  "whole-way": ["gh repo fork lumen-dev/lumen", /Created fork/],
};
test("a page opens the playground at a start that fits it, and Just cloned would not fit", () => {
  assert.deepEqual(PAGES.filter((p) => p.scene).map((p) => p.slug).sort(), Object.keys(TRY).sort());
  const says = (scene, line) => exec(begin(scene).world, line).lines.map((l) => l.spans.map((s) => s.text).join("")).join("\n");
  for (const { slug, scene: id } of PAGES.filter((p) => p.scene)) {
    const scene = SCENES.find((s) => s.scene === id), [line, words] = TRY[slug];
    assert.match(says(scene, line), words, slug);
    assert.doesNotMatch(says(SCENES[1], line), words, slug);
    const box = /<aside class="practise[\s\S]*?<\/aside>/.exec(built(slug))[0];
    assert.ok(box.includes(`href="/gh-watch/learn/playground/?scene=${id}"`), slug);
    assert.ok(visibleText(box).replace(/\s+/g, " ").includes(scene.steps[0].text), slug);
  }
});

test("every error that the book shows is explained on the page of errors", () => {
  const known = [...source("errors").matchAll(/^#+ `(.+)`$/gm)].map((m) => new RegExp("^" + m[1].split("…").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")));
  const shown = new Set(PAGES.flatMap((p) => examples(source(p.slug))).flatMap((e) => e.runs.flatMap((r) => r.out)).filter((l) => /^(error|fatal|CONFLICT)\b/.test(l)));
  assert.ok(known.length > 20 && shown.size > 5);
  assert.deepEqual([...shown].filter((l) => !known.some((k) => k.test(l.replace(/^(error|fatal): /, "")))), []);
});

const version = execFileSync("git", ["--version"], { encoding: "utf8" }).trim(), same = /^git version 2\.56(\.|$)/.test(version);
for (const { title, pages } of BOOK) for (const p of pages) {
  const count = examples(source(p.slug)).filter((e) => e.skip === undefined).length;
  if (count) test(`${title}, ${p.slug}: real git prints what the page shows, and made every commit in its pictures`, { skip: !same && `${version} is not git 2.56` }, () => {
    const { said, ids } = play(source(p.slug), { scenario: STARTS[p.start ?? "alone"], before: p.before });
    assert.equal(said.filter((r) => r.page !== r.git).map((r) => `$ ${r.line}\n--- page\n${r.page}\n--- git\n${r.git}`).join("\n\n"), "");
    const drawn = [...built(p.slug).matchAll(/<text[^>]*>([0-9a-f]{7})<\/text>/g)].map((m) => m[1]);
    assert.deepEqual(drawn.filter((id) => !ids.some((full) => full.startsWith(id))), []);
  });
}
