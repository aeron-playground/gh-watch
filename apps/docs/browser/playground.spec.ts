// The playground: scenes, other people, and the way between it and a lesson.
import { expect, test, type Page } from "@playwright/test";
import { SCENES } from "../src/learn/scenes.ts";
import { goTo, nth, open as openLesson, onStep, out, ready, tabTo, thing, title, type, URL as LESSON, walker } from "./page.ts";

const { URL, open } = walker(SCENES[1]);
const chip = (page: Page, name: string) => page.locator(".cbody").getByRole("button", { name, exact: true });
const chosen = (page: Page) => page.locator('[data-scene][aria-pressed="true"]');
const commits = (page: Page, place: string) => page.locator(`#${place} .commit:not(.next)`);
const work = (page: Page) => page.evaluate(() => (JSON.parse(localStorage["gh-watch:learn"]).lessons as Record<string, unknown>)["first-contribution"]);
// A commit of your own on a branch, sent, with a pull request.
const ownPr = async (page: Page) => { await chip(page, "An open PR").click(); await expect(page.locator("#original .pr .st")).toHaveText("Open"); };

test("every scene opens, and the board shows what its name says", async ({ page }) => {
  const errors = await open(page), laptop = page.locator("#laptop");
  await expect(title(page)).toHaveText("Try anything");
  await expect(chosen(page)).toHaveText("Just cloned");
  const looks: Record<string, () => Promise<void>> = {
    "Nothing yet": async () => { await expect(laptop).toContainText("Nothing cloned yet"); await expect(page.locator("#fork")).toContainText("Your fork goes here"); },
    "Just cloned": () => expect(commits(page, "laptop")).toHaveCount(3),
    "A branch": () => expect(commits(page, "laptop")).toHaveCount(5),
    "Behind": async () => { await expect(commits(page, "original")).toHaveCount(5); await expect(commits(page, "fork")).toHaveCount(5); },
    "An open PR": () => expect(page.locator("#original .pr .st")).toHaveText("Open"),
    "A conflict": async () => { await expect(laptop.locator("[data-keep]")).toHaveCount(3); await expect(page.locator(".banner")).toBeVisible(); },
  };
  expect(SCENES.map((s) => s.title)).toEqual(Object.keys(looks));
  for (const [name, look] of Object.entries(looks)) {
    await chip(page, name).click();
    await expect(chosen(page)).toHaveText(name);
    await look();
    await expect(out(page)).toContainText(`A new start: ${name}.`);
  }
  expect(errors).toEqual([]);
});

test("the card says how to be the maintainer in the terminal, and it works", async ({ page }) => {
  await open(page);
  await ownPr(page);
  await chip(page, "Merge").hover();
  await expect(page.locator("#tt")).toContainText("gh pr merge with its number and --merge does the same.");
  await type(page, "gh pr merge 1 --merge");
  await expect(page.locator("#original .pr .st")).toHaveText("Merged");
});

test("each button of the other people does what it says, and the board shows it", async ({ page }) => {
  const errors = await open(page), word = page.locator("#original .pr");
  await chip(page, "Push a commit").click();
  await expect(commits(page, "original")).toHaveCount(4);
  await expect(out(page)).toContainText("Jonas pushed a commit to the original project. git fetch upstream gets it.");
  await ownPr(page);
  await chip(page, "Comment").click();
  await expect(word).toContainText("Nice work! I will read it today.");
  await expect(out(page)).toContainText("Mira wrote: Nice work! I will read it today.");
  await chip(page, "Ask for a change").click();
  await expect(word).toContainText("Can you add a line to the docs about this?");
  for (const [name, commit] of [["Merge", 6], ["Squash", 4], ["Rebase", 5]] as const) {
    await ownPr(page);
    await chip(page, name).click();
    await expect(word.locator(".st"), name).toHaveText("Merged");
    await expect(commits(page, "original"), name).toHaveCount(commit);
  }
  await ownPr(page);
  await chip(page, "Close").click();
  await expect(word.locator(".st")).toHaveText("Closed");
  expect(errors).toEqual([]);
});

test("a remote label lights up the real branch, and says how far it went on", async ({ page }) => {
  await open(page);
  await chip(page, "Behind").click();
  const tip = page.locator(".tt"), label = (name: string) => page.locator(`#laptop .tag[data-name="${name}"]`), real = (place: string) => page.locator(`#${place} .tag[data-name="main"]`);
  await label("upstream/main").hover();
  await expect(tip).toContainText("The original has 2 newer commits.");
  await expect(real("original")).toHaveClass(/twin/);
  await expect(page.locator(".twin")).toHaveCount(1);
  await title(page).hover();
  await expect(page.locator(".twin")).toHaveCount(0);
  await tabTo(page, "#laptop .ginner button"); // by keyboard too
  for (let i = 0; i < 12 && !(await label("origin/main").evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("ArrowRight");
  await expect(tip).toContainText("Your fork has nothing newer.");
  await expect(real("fork")).toHaveClass(/twin/);
  await type(page, "git fetch upstream");
  await label("upstream/main").hover();
  await expect(tip).toContainText("The original has nothing newer.");
});

test("the stash is a chip next to the changed files, and a press on it writes the command that brings it back", async ({ page }) => {
  const errors = await open(page), stash = page.locator("#laptop .shelf");
  await expect(stash).toHaveCount(0);
  await type(page, 'echo "one" >> README.md && git stash');
  await expect(stash).toHaveText("Stash (1)");
  await type(page, 'echo "two" >> README.md && git stash');
  await expect(stash).toHaveText("Stash (2)");
  for (const left of [1, 0]) {
    await expect(page.locator(".tt"), "no old words stay on the screen").toBeHidden();
    await page.mouse.move(5, 5);
    await stash.hover();
    await expect(page.locator(".tt")).toBeVisible();
    await expect(page.locator(".tt")).toHaveText(left ? "Changes you put aside 2 times. git stash pop brings back the newest." : "Changes you put aside. git stash pop brings them back.");
    await stash.click();
    await expect(page.locator("#in")).toHaveValue("git stash pop");
    await expect(page.locator("#in")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(stash).toHaveText(left ? ["Stash (1)"] : []);
    if (left) await type(page, "git restore .");
  }
  expect(errors).toEqual([]);
});

test("a button that cannot work now looks so, and says what to do first", async ({ page }) => {
  await open(page);
  for (const [name, why] of [["Change your line", "Change a line and commit it first. Then Jonas can change the same line."], ["Merge", "Open a pull request first."]]) {
    await expect(chip(page, name)).toHaveAttribute("aria-disabled", "true");
    await chip(page, name).click({ force: true });
    await expect(out(page)).toContainText(why);
  }
  await ownPr(page);
  for (const name of ["Change your line", "Merge"]) await expect(chip(page, name)).toHaveAttribute("aria-disabled", "false");
});

test("Jonas changes your line, and you solve the conflict", async ({ page }) => {
  await open(page);
  await chip(page, "A branch").click();
  await chip(page, "Change your line").click();
  await expect(out(page)).toContainText("Jonas changed README.md at the same place as you.");
  await type(page, "git fetch upstream");
  await type(page, "git merge upstream/main");
  await page.click('#laptop [data-keep="0:both"]');
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(0);
  await type(page, "git add . && git commit --no-edit");
  await expect(page.locator("#laptop .commit.merge")).toHaveCount(1);
  await expect(page.locator(".banner")).toBeHidden();
});

test("the last row puts a command in the terminal, and the row under it says what it would do", async ({ page }) => {
  await open(page);
  await chip(page, "A branch").click();
  await page.locator(".cbody [data-cmd]", { hasText: "git push" }).click();
  await expect(page.locator("#in")).toHaveValue("git push");
  await expect(page.locator("#in")).toBeFocused();
  await expect(page.locator("#tells")).toContainText("Git would stop");
  await page.locator(".cbody [data-cmd]", { hasText: "git commit" }).click();
  await page.keyboard.type("My words"); // the cursor waits between the quotes
  await expect(page.locator("#in")).toHaveValue('git commit -am "My words"');
});

test("a tall window has all eight commands, and a low one has six", async ({ page }) => {
  await open(page);
  await expect(page.locator(".cbody [data-cmd]:visible")).toHaveCount(6);
  await page.setViewportSize({ width: 1904, height: 1000 });
  await expect(page.locator(".cbody [data-cmd]:visible")).toHaveCount(8);
});

test("from a lesson to the playground and back: the lesson is as it was", async ({ page }) => {
  test.slow();
  const errors = await openLesson(page);
  await goTo(page, "push");
  const before = await work(page), branch = page.locator("#laptop .tag.head");
  await expect(branch).toContainText("fix-typo");
  await page.getByRole("link", { name: "Playground" }).click();
  await ready(page);
  await expect(page).toHaveURL(/\/learn\/playground\/\?from=first-contribution$/);
  await expect(chosen(page)).toHaveText("Your lesson");
  await expect(branch).toContainText("fix-typo");
  await expect(out(page)).toContainText("This is a copy of your lesson. Nothing you do here changes the lesson.");
  await type(page, "git switch main && git branch -D fix-typo && git push origin main");
  await expect(branch).toContainText("main");
  await page.getByRole("link", { name: "Guided lesson" }).click();
  await ready(page);
  await expect(page).toHaveURL(new RegExp(`${LESSON}$`));
  await onStep(page, nth("push"));
  await expect(branch).toContainText("fix-typo");
  expect(await work(page)).toEqual(before);
  // A later visit opens what was left. The button copies the lesson again.
  await page.getByRole("link", { name: "Playground" }).click();
  await ready(page);
  await expect(branch).toContainText("main");
  await chip(page, "Your lesson").click();
  await expect(branch).toContainText("fix-typo");
  expect(errors).toEqual([]);
});

test("a page of the book opens the start that fits it, and never takes the place of your work", async ({ page }) => {
  test.slow();
  const errors: string[] = [], head = page.locator("#laptop .tag.head");
  page.on("pageerror", (e) => errors.push(e.message));
  const from = async (slug: string) => {
    await page.goto(`/gh-watch/learn/git/${slug}/`);
    await page.getByRole("link", { name: "Open the playground" }).click();
    await ready(page);
    await expect(page).toHaveURL(new RegExp(`${URL}$`)); // so a reload does not ask for the start again
  };
  await from("conflicts");
  await expect(chosen(page)).toHaveText("A conflict");
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
  await from("rebase"); // nothing was done yet, so the next page may change the start
  await expect(chosen(page)).toHaveText("Behind");
  await type(page, "git switch -c mine");
  await page.reload();
  await ready(page);
  await expect(head).toContainText("mine");
  await from("conflicts");
  await expect(head).toContainText("mine");
  await expect(chosen(page)).toHaveText("Behind");
  await expect(out(page)).toContainText("Your work is kept.");
  await chip(page, "A conflict").click();
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("a made-up lesson in the address opens Just cloned", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const from of ["nonsense", "__proto__", "playground", "../../..", "%3Cscript%3E"]) {
    await page.goto(`${URL}?from=${from}`);
    await ready(page);
    await expect(chosen(page)).toHaveText("Just cloned");
    await expect(page.locator('[data-scene="yours"]')).toBeHidden();
    await expect(page.getByRole("link", { name: "Guided lesson" })).toHaveAttribute("href", "/gh-watch/learn/");
  }
  expect(errors).toEqual([]);
});

test("a reload keeps the scene, the world and the terminal", async ({ page }) => {
  await open(page);
  await chip(page, "Behind").click();
  await type(page, "git switch -c again");
  await page.reload();
  await ready(page);
  await expect(chosen(page)).toHaveText("Behind");
  await expect(page.locator("#laptop .tag.head")).toContainText("again");
  await expect(out(page)).toContainText("git switch -c again");
});

test("Undo and Start over: nothing is ever lost without a way back", async ({ page }) => {
  await open(page);
  const undo = page.locator('[data-a="undo"]'), head = page.locator("#laptop .tag.head");
  await type(page, "git switch -c mine");
  await chip(page, "A conflict").click();
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
  await undo.click();
  await expect(head).toContainText("mine");
  await expect(chosen(page)).toHaveText("Just cloned");
  await page.click('[data-a="over"]');
  await expect(head).toContainText("main");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await undo.click();
  await expect(head).toContainText("mine");
  await chip(page, "Push a commit").click();
  await undo.click();
  await expect(out(page)).toContainText("Undo: took back Jonas's push");
  await expect(commits(page, "original")).toHaveCount(3);
  await type(page, "clear");
  await chip(page, "A branch").click();
  await undo.click();
  await expect(head).toContainText("mine");
});

test("mistakes bring no words about Show me, because there is none", async ({ page }) => {
  await open(page);
  for (const line of ["git pusj", "git merge nothing", "git switch nowhere"]) await type(page, line);
  await expect(out(page)).toContainText("nowhere");
  await expect(out(page)).not.toContainText("Show me");
  await expect(page.locator('[data-a="show"]')).toHaveCount(0);
});

test("when the browser cannot save, the switch opens a new tab, so nothing is lost", async ({ page, context }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); });
  await openLesson(page);
  await type(page, "gh repo fork lumen-dev/lumen");
  await expect(out(page)).toContainText("could not save");
  const link = page.getByRole("link", { name: "Playground" });
  await expect(link).toHaveAttribute("target", "_blank");
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await ready(tab);
  await expect(page.locator(".meta")).toContainText("Step");
  await expect(page.locator("#fork .commit").first()).toBeVisible();
});

test("a press before the app is here waits for it", async ({ page }) => {
  let open = () => {};
  const gate = new Promise<void>((done) => { open = done; });
  await page.route("**/_astro/app*.js", async (route) => { await gate; await route.continue(); });
  await page.goto(URL, { waitUntil: "domcontentloaded" }); // Firefox counts the held file as a part of the page
  await chip(page, "An open PR").click();
  open();
  await ready(page);
  await expect(chosen(page)).toHaveText("An open PR");
  await expect(page.locator("#original .pr .st")).toHaveText("Open");
});

test("the whole playground works with the keyboard", async ({ page }) => {
  await open(page);
  await tabTo(page, '[data-scene="branch"]', "Shift+Tab"); // back from the terminal, because Firefox leaves the page at its end
  await page.keyboard.press("Enter");
  await expect(chosen(page)).toHaveText("A branch");
  await expect(chip(page, "A branch")).toBeFocused(); // the next button is one Tab away
  await tabTo(page, '[data-deed="same-line"]');
  await page.keyboard.press("Space");
  await expect(out(page)).toContainText("Jonas changed README.md");
  await expect(chip(page, "Change your line")).toBeFocused();
  await tabTo(page, "#in");
  await page.keyboard.type("git fetch upstream");
  await page.keyboard.press("Enter");
  await expect(page.locator("#laptop .tag.r-upstream")).toBeVisible();
  await expect(thing(page, "ref:laptop:better-readme")).toBeVisible();
});

test("after a press with the mouse, a command can follow at once", async ({ page }) => {
  await open(page);
  for (const name of ["A branch", "Push a commit"]) {
    await chip(page, name).click();
    await expect(page.locator("#in")).toBeFocused();
  }
});

test("two scrolls in one moment: the last one wins, in every graph", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const press = (sel: string) => document.querySelector<HTMLElement>(sel)!.click();
    for (let k = 0; k < 12; k++) press('[data-deed="push"]'); // scrolls to the new commits
    press('[data-a="undo"]'); // and back to your own
  });
  await page.evaluate(() => new Promise((done) => { let k = 0; const next = () => (++k > 10 ? done(null) : requestAnimationFrame(next)); next(); }));
  const at = await page.evaluate(() => [...document.querySelectorAll(".gscroll")].map((el) => { const dot = el.parentElement!.querySelectorAll(".commit:not(.next)")[2].getBoundingClientRect(), box = el.getBoundingClientRect(); return dot.left >= box.left && dot.right <= box.right; }));
  expect(at).toEqual([true, true, true]); // the third commit is the one you stand on
});

test("a scroll by hand moves all three graphs", async ({ page }) => {
  await open(page);
  for (let k = 0; k < 12; k++) await chip(page, "Push a commit").click();
  const lefts = () => page.evaluate(() => [...document.querySelectorAll(".gscroll")].map((el) => Math.round(el.scrollLeft)));
  await expect.poll(async () => new Set(await lefts()).size).toBe(1);
  const [before] = await lefts();
  await page.locator("#fork .gscroll").hover();
  await page.mouse.wheel(-150, 0);
  await expect.poll(async () => (await lefts())[1]).toBeLessThan(before);
  await expect.poll(async () => new Set(await lefts()).size).toBe(1);
});

for (const [width, height] of [[1532, 748], [1280, 720], [390, 844]]) {
  test(`the commit that just came is always in the picture at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const inside = (place: string) => page.evaluate((place) => {
      const box = document.querySelector(`#${place} .gscroll`)!.getBoundingClientRect(), dots = [...document.querySelectorAll(`#${place} .commit:not(.next)`)].map((el) => el.getBoundingClientRect());
      const last = dots.reduce((a, b) => (b.left > a.left ? b : a));
      return last.left >= box.left - 1 && last.right <= box.right + 1;
    }, place);
    for (let k = 0; k < 15; k++) await chip(page, "Push a commit").click();
    await expect(commits(page, "original")).toHaveCount(18);
    await expect.poll(() => inside("original")).toBe(true);
    await type(page, "git status"); // nothing moved, so back to the commit you stand on
    await expect.poll(() => inside("laptop")).toBe(true);
    for (const line of ["git fetch upstream", "git merge upstream/main", "git push"]) {
      await type(page, line);
      await expect.poll(() => inside(line === "git push" ? "fork" : "laptop"), line).toBe(true);
    }
  });
}

for (const [width, height] of [[1532, 748], [1280, 720], [1904, 1000]]) {
  test(`every scene fits at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const bad: string[] = [];
    for (const { title: name } of SCENES) {
      await chip(page, name).click();
      await expect(chosen(page)).toHaveText(name);
      const over = await page.evaluate(() => {
        const over = (sel: string) => Math.max(0, ...[...document.querySelectorAll(sel)].map((el) => el.scrollHeight - el.clientHeight));
        const log = document.querySelector(".log")!;
        return { board: over(".board"), graph: over(".gscroll"), side: over(".side"), coach: over(".coach"), page: document.documentElement.scrollWidth - innerWidth, lines: Math.min(0, Math.floor(log.clientHeight / 21) - 3) };
      });
      if (Object.values(over).some((x) => x !== 0)) bad.push(`${name}: ${JSON.stringify(over)}`);
    }
    expect(bad).toEqual([]);
  });
}

// Commands, buttons and Undo in any order, as from someone who presses everything.
const LINES = ["git status", "git fetch upstream", "git merge upstream/main", "git rebase upstream/main", "git rebase --abort", "git merge --abort", "git add .", 'git commit -m "More"', "git push", "git push -f", "git push -u origin HEAD",
  "git switch main", "git switch better-readme", "git switch -c two", "git stash", "git stash pop", "git reset --hard HEAD~1", "git cherry-pick main", "gh pr create --fill", "gh pr merge 1 --squash", "gh repo fork lumen-dev/lumen --clone", "cd ..", "cd lumen",
  "rm README.md", "git log --oneline", "git restore .", "clear", "git nonsense", "git pull", "git branch -D better-readme", "git rebase --continue"];
for (const seed of [1, 2, 3]) {
  test(`60 random things in a row break nothing, seed ${seed}`, async ({ page }) => {
    test.slow();
    const errors = await open(page), buttons = await page.locator(".cbody [data-a]:visible").count(), done: string[] = [];
    let x = seed * 7919;
    const roll = (n: number) => { x = (x * 48271) % 2147483647; return x % n; };
    for (let i = 0; i < 60; i++) {
      const kind = roll(10);
      if (kind < 6) { const line = LINES[roll(LINES.length)]; done.push(line); await type(page, line); }
      else if (kind < 9) { const b = page.locator(".cbody [data-a]:visible").nth(roll(buttons)); done.push(`[${await b.textContent()}]`); await b.click({ force: true }); }
      else if (await page.locator('[data-a="undo"]').isEnabled()) { done.push("[Undo]"); await page.click('[data-a="undo"]'); }
    }
    await chip(page, "Just cloned").click();
    await type(page, "git switch -c still-here");
    await expect(page.locator("#laptop .tag.head"), done.join("\n")).toContainText("still-here");
    expect(errors, done.join("\n")).toEqual([]);
  });
}

test.describe("on a phone", () => {
  test.use({ hasTouch: true });
  test("the playground works with taps", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await open(page);
    for (const { title: name } of SCENES) {
      await chip(page, name).tap();
      await expect(chosen(page)).toHaveText(name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    }
    await chip(page, "Push a commit").tap();
    await expect(out(page)).toContainText("Jonas pushed a commit");
    expect(errors).toEqual([]);
  });
});
