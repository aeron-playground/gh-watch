import { expect, test, type Page } from "@playwright/test";
import { goTo, next, open, showMe, type } from "./page.ts";

const FORK = "gh repo fork lumen-dev/lumen";
const tells = (page: Page) => page.locator("#tells");
// The line is typed, and the sentence has had its time to come.
async function write(page: Page, line: string): Promise<void> {
  await page.fill("#in", line);
  await page.waitForTimeout(160);
}

test("a command says what it will do before you press Enter, and only then", async ({ page }) => {
  const errors = await open(page);
  await write(page, FORK);
  await expect(tells(page)).toHaveText("Makes your fork you/lumen on GitHub.");
  await expect(page.locator("#in")).toHaveAccessibleDescription("Makes your fork you/lumen on GitHub.");
  for (const line of ["gh repo fo", "git reb", "git nonsense", "hello", ""]) {
    await write(page, line);
    await expect(tells(page), `for "${line}"`).toHaveText("");
  }
  await type(page, FORK);
  await expect(tells(page)).toHaveText("");
  await page.press("#in", "ArrowUp"); // the last line again, in a world that has the fork now
  await expect(tells(page)).toHaveText("Changes nothing here.");
  expect(errors).toEqual([]);
});

test("a forced push says that it replaces the branch", async ({ page }) => {
  await open(page);
  await goTo(page, "lease");
  await write(page, "git push");
  await expect(tells(page)).toHaveText(/^GitHub would refuse this push: /);
  await write(page, "git push --force-with-lease");
  await expect(tells(page)).toHaveText("Replaces fix-typo on you/lumen with your version.");
});

test("the row is empty while Show me types", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" }); // with less motion, Show me does not type
  await open(page);
  await write(page, "git status");
  await page.fill("#in", "");
  await page.evaluate(() => {
    const seen: string[] = [];
    new MutationObserver(() => { const t = document.querySelector("#tells")!.textContent; if (t) seen.push(t); }).observe(document.querySelector("#tells")!, { childList: true, characterData: true, subtree: true });
    Object.assign(window, { seen });
  });
  await showMe(page);
  await next(page);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
});

test("a sentence never moves anything, and a long one stays on its line", async ({ page }) => {
  await open(page);
  await goTo(page, "lease");
  const boxes = () => page.evaluate(() => [".log", ".line", "#in", ".term", ".coach"].map((s) => { const b = document.querySelector(s)!.getBoundingClientRect(); return [s, b.x, b.y, b.width, b.height]; }));
  const before = await boxes();
  for (const line of ["git status", "git push --force-with-lease", "git fetch upstream && git switch main && git merge upstream/main && git switch -c a-very-long-name", "git switch nothing-has-this-name"]) {
    await write(page, line);
    await expect(tells(page)).not.toHaveText("");
    expect(await boxes(), line).toEqual(before);
    const row = await tells(page).evaluate((e: HTMLElement) => ({ inside: e.getBoundingClientRect().bottom <= document.querySelector(".term")!.getBoundingClientRect().bottom, full: e.title === e.textContent }));
    expect(row, line).toEqual({ inside: true, full: true });
  }
});

test("typing stays fast, also with a huge line", async ({ page }) => {
  await open(page);
  test.skip(!(await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes("longtask"))), "this browser does not report long tasks");
  await page.evaluate(() => { const long: number[] = []; new PerformanceObserver((l) => long.push(...l.getEntries().map((e) => e.duration))).observe({ entryTypes: ["longtask"] }); Object.assign(window, { long }); });
  const longest = async (work: () => Promise<void>) => {
    await page.evaluate(() => { (window as unknown as { long: number[] }).long.length = 0; });
    await work();
    await page.waitForTimeout(250);
    return page.evaluate(() => Math.max(0, ...(window as unknown as { long: number[] }).long));
  };
  const works: Record<string, () => Promise<void>> = {
    "10,000 letters": () => page.fill("#in", "x".repeat(10000)),
    "a line of many commands": () => page.fill("#in", "git status; ".repeat(160)),
    "fast typing": async () => { await page.fill("#in", ""); await page.locator("#in").pressSequentially("git clone https://github.com/you/lumen.git && cd lumen && git status", { delay: 15 }); },
  };
  for (const [name, work] of Object.entries(works)) { // a busy machine can spoil a round, slow code spoils all of them
    await expect(async () => { expect(await longest(work), name).toBeLessThan(100); }).toPass({ timeout: 15000 });
  }
});
