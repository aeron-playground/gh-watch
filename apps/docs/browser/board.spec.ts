import { expect, test, type Page } from "@playwright/test";
import { goTo, open, out, showMe, type } from "./page.ts";

const doc = (page: Page) => page.locator("#laptop .doc");
const tab = (page: Page, path: string) => page.locator(`#laptop [data-file="${path}"]`);
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("a click opens a file, and the step that needs a file opens it by itself", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  await expect(tab(page, "README.md")).toHaveAttribute("aria-pressed", "true");
  await tab(page, "src/server.js").click();
  await expect(doc(page)).toContainText("port = 8080");
  await expect(tab(page, "src/server.js")).toBeFocused();
  await showMe(page);
  await expect(doc(page)).toContainText("port = 8080"); // a command does not close it
  await page.click('[data-a="next"]');
  await expect(doc(page).locator('[data-a="fix"]')).toBeVisible();
  await tab(page, "src/server.js").click();
  await expect(doc(page)).toContainText("port = 8080");
  await tab(page, "README.md").click();
  await doc(page).locator('[data-a="fix"]').click();
  await expect(doc(page).locator(".fresh")).toHaveText("Lumen is the small web server.");
  await expect(tab(page, "README.md")).toContainText("changed");
});

test("a line added at the end of a file scrolls into view", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  await type(page, 'echo "one more line" >> README.md');
  await expect(doc(page).locator(".fresh")).toHaveText("one more line");
  await expect(doc(page).locator(".fresh")).toBeInViewport({ ratio: 0.9 });
});

test("the status line follows a commit and a push", async ({ page }) => {
  await open(page);
  await goTo(page, "push");
  const status = page.locator(".status");
  await expect(status).toHaveText("fix-typo, not linked to a branch on GitHub, nothing changed");
  await showMe(page);
  await expect(status).toHaveText("fix-typo, up to date with origin/fix-typo, nothing changed");
  await type(page, "touch notes.txt");
  await expect(status).toContainText("1 file changed");
  await type(page, "git add notes.txt");
  await expect(status).toContainText("1 file staged");
  await type(page, 'git commit -m "Add notes"');
  await expect(status).toHaveText("fix-typo, 1 ahead of origin/fix-typo, nothing changed");
});

test("a rebase that stops shows the file, the banner, and a button that takes it all back", async ({ page }) => {
  await open(page);
  await goTo(page, "stage");
  await type(page, 'git commit -am "Mine"');
  await type(page, "git switch -c other main");
  await type(page, 'echo "Something else" > README.md');
  await type(page, 'git commit -am "Theirs"');
  await tab(page, "src/server.js").click();
  await type(page, "git rebase fix-typo");
  const banner = page.locator(".banner");
  await expect(banner).toContainText("The rebase is not finished.");
  await expect(tab(page, "README.md")).toContainText("conflict");
  await expect(doc(page)).toContainText("<<<<<<<");
  await banner.getByText("git rebase --abort").click();
  await expect(page.locator("#in")).toBeFocused(); // the button is gone, so the terminal takes over
  await expect(banner).toBeHidden();
  await expect(page.locator(".line label")).toHaveText("~/lumen (other) $");
});

test("on a commit without a branch, the banner shows the way back", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  await type(page, "git switch --detach HEAD~1");
  const banner = page.locator(".banner");
  await expect(banner).toContainText("You are on a commit, not on a branch.");
  await expect(page.locator("#laptop .tag.det")).toHaveText("HEAD");
  await banner.getByText("git switch main").click();
  await expect(banner).toBeHidden();
});

test("very long and strange texts leave the page whole", async ({ page }) => {
  await open(page);
  await goTo(page, "commit");
  const long = "word ".repeat(60).trim(); // 299 characters
  await type(page, `git commit -m "${long}"`);
  await expect(out(page)).toContainText(long);
  await page.click('[data-a="next"]');
  await showMe(page);
  await page.click('[data-a="next"]');
  await type(page, `gh pr create --title "<b>hi</b> ${long}" --body ""`);
  const title = page.locator("#original .pr .top b");
  await expect(title).toHaveText(`<b>hi</b> ${long}`);
  await expect(title.locator("b")).toHaveCount(0);
  const box = (await page.locator("#original .pr").boundingBox())!;
  expect(box.width).toBeLessThan(900);
  expect(box.height).toBeLessThan(80);
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await type(page, `git switch -c ${"a-long-name-".repeat(9)}x`);
  await expect(page.locator("#laptop .tag.head")).toBeVisible();
  expect((await page.locator("#laptop .tag.head").boundingBox())!.width).toBeLessThanOrEqual(231);
  expect(await wide(page)).toBeLessThanOrEqual(0);
});
