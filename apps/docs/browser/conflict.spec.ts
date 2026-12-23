// Conflicts in the files panel. They are made on lesson 1's page, with two local branches.
import { expect, test, type Page } from "@playwright/test";
import { goTo, open, out, pick, spot, type } from "./page.ts";

const file = (page: Page) => page.locator("#laptop .doc");
const keep = (page: Page, what: string) => page.locator(`#laptop [data-keep$=":${what}"]`);
const run = async (page: Page, ...lines: string[]) => { for (const l of lines) await type(page, l); };
const TWO = ["git switch -c theirs", "echo theirs > docs/setup.md", 'git commit -am "Theirs"', "git switch -c mine main", "echo mine > docs/setup.md", 'git commit -am "Mine"'];

async function start(page: Page): Promise<string[]> {
  const errors = await open(page);
  await goTo(page, "branch");
  await run(page, ...TWO);
  return errors;
}

test("Keep mine keeps your line in a rebase and in a merge", async ({ page }) => {
  const errors = await start(page);
  for (const [command, stop] of [["git rebase theirs", "git rebase --abort"], ["git merge theirs", "git merge --abort"]]) {
    await type(page, command);
    await expect(page.locator('#laptop .tabs [aria-pressed="true"]')).toContainText("setup.md conflict");
    await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
    await expect(file(page)).toContainText("<<<<<<< HEAD");
    await keep(page, "mine").click();
    await expect(file(page)).toHaveText("mine");
    await expect(page.locator("#in")).toBeFocused();
    await expect(out(page).locator(".note").last()).toContainText("You edited docs/setup.md");
    await page.click('[data-a="undo"]');
    await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
    await keep(page, "both").click();
    await expect(file(page).locator("[data-line]")).toHaveCount(2);
    await type(page, stop);
  }
  expect(errors).toEqual([]);
});

test("two conflicts are solved one by one with the keyboard", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  const lines = (first: string, last: string) => [`echo ${first} > a.txt`, ...[2, 3, 4, 5, 6, last].map((x) => `echo ${x} >> a.txt`), "git add a.txt"]; // the ends are far enough apart for two conflicts
  await run(page, "git switch -c theirs", ...lines("one", "seven"), 'git commit -m "Theirs"', "git switch -c mine main", ...lines("ONE", "SEVEN"), 'git commit -m "Mine"', "git merge theirs");
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(6);
  await keep(page, "mine").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
  await expect(page.locator('#laptop [data-keep="0:mine"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(0);
  await expect(page.locator("#in")).toBeFocused();
  await expect(file(page)).toContainText("SEVEN");
});

test("a conflict after a stash pop shows its buttons too", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  await run(page, "echo stashed > docs/setup.md", "git stash", "echo now > docs/setup.md", 'git commit -am "Now"', "git stash pop");
  await expect(file(page)).toContainText("From your stash");
  await keep(page, "theirs").click();
  await expect(file(page)).toHaveText("stashed");
});

test("a file with marker lines that is dropped on Staged stays, and the terminal says why", async ({ page }) => {
  await start(page);
  await type(page, "git merge theirs");
  const why = "docs/setup.md still has marker lines. Press a Keep button, or Edit, first.";
  await pick(page, "file:docs/setup.md", spot(page, "changed"));
  await page.mouse.up();
  await expect(out(page)).not.toContainText(why); // only over Staged
  await pick(page, "file:docs/setup.md", spot(page, "staged"));
  await page.mouse.up();
  await expect(out(page)).toContainText(why);
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
});

test("strange text in a conflict shows as typed", async ({ page }) => {
  const errors = await open(page);
  await goTo(page, "branch");
  await run(page, "git switch -c theirs", 'echo "<b>theirs</b>" > docs/setup.md', 'git commit -am "<i>x</i>"', "git switch -c mine main", 'echo "<img src=x>" > docs/setup.md', 'git commit -am "Mine"', "git rebase theirs");
  await expect(file(page)).toContainText("<b>theirs</b>");
  await expect(file(page)).toContainText("<img src=x>");
  await expect(file(page).locator("img, b, i")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a long side keeps its first and last marker line in view", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  const many = (word: string) => ["echo start > a.txt", ...Array.from({ length: 12 }, (_, i) => `echo ${word}${i} >> a.txt`), "git add a.txt"];
  await run(page, "git switch -c theirs", ...many("theirs"), 'git commit -m "Theirs"', "git switch -c mine main", ...many("mine"), 'git commit -m "Mine"', "git merge theirs");
  for (const what of ["mine", "theirs"]) {
    const [button, doc] = await Promise.all([keep(page, what).boundingBox(), file(page).boundingBox()]);
    expect(button!.y).toBeGreaterThanOrEqual(doc!.y - 1);
    expect(button!.y + button!.height).toBeLessThanOrEqual(doc!.y + doc!.height + 1);
  }
});

test("a new conflict comes into view, also under a tall graph", async ({ page }) => {
  await open(page);
  await goTo(page, "fetch");
  await run(page, "git switch -c other main", "echo mine > docs/setup.md", 'git commit -am "Mine"', "git switch fix-typo", "echo theirs > docs/setup.md", 'git commit -am "Theirs"', "git rebase other");
  const [board, button] = await Promise.all([page.locator(".board").boundingBox(), keep(page, "mine").boundingBox()]);
  expect(button!.y + button!.height).toBeLessThanOrEqual(board!.y + board!.height + 1); // scrolling goes by whole pixels
});

for (const [width, height] of [[1532, 748], [1280, 720], [1366, 657], [390, 844]]) {
  test(`both sides of a small conflict show without scrolling at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page);
    await type(page, "git rebase theirs");
    const panel = (await page.locator("#laptop .panel").boundingBox())!, rows = await page.locator("#laptop .clash > *").evaluateAll((all) => all.map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
    expect(rows).toHaveLength(5);
    for (let i = 1; i < 5; i++) expect(rows[i][0]).toBeGreaterThanOrEqual(rows[i - 1][1] - 1); // no row hides another
    expect(rows[4][1]).toBeLessThanOrEqual(Math.round(panel.y + panel.height));
    for (const what of ["mine", "both", "theirs"]) {
      const button = (await keep(page, what).boundingBox())!, doc = (await file(page).boundingBox())!;
      expect(button.x + button.width).toBeLessThanOrEqual(doc.x + doc.width);
    }
  });
}

test("the pull request's card shows its conflicts, and loses them after the fix", async ({ page }) => {
  await open(page);
  await goTo(page, "fetch");
  const mark = page.locator("#original .pr .st.torn");
  await expect(page.locator("#original .pr")).toBeVisible();
  await expect(mark).toHaveCount(0);
  await run(page, "git switch fix-typo", 'echo "# Mine" > docs/setup.md', "echo all new > README.md", 'git commit -am "Rewrite"', "git push");
  await expect(mark).toHaveText("Conflicts");
  await run(page, "git reset --hard HEAD~1", "git push --force-with-lease");
  await expect(mark).toHaveCount(0);
});
