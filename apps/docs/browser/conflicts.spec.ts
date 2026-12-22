// Lesson 2 from the first step to the last, in every way a learner can do it.
import { expect, test, type Page } from "@playwright/test";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { next, out, pick, showMe, spot, tabTo, title, type, walker, won } from "./page.ts";

const { STEPS, enterTo, goTo, nth, onStep, open } = walker(CONFLICTS);
const mine = (text: string) => text.replaceAll("{branch}", "quick-start");
const file = (page: Page) => page.locator("#laptop .doc");
const LINE = "Install it with npm, in one short command.";
// Takes the marker lines out by hand, and writes one line for both.
const solved = (text: string) => text.replace(/^<{7}[^]*^>{7}.*$/m, LINE);

async function finished(page: Page, errors: string[]): Promise<void> {
  await expect(won(page)).toContainText("You did it");
  await expect(page.locator("#original .pr .st.torn")).toHaveCount(0);
  await expect(file(page)).toContainText(LINE);
  await expect(page.locator(".known li")).not.toHaveCount(0);
  expect(errors).toEqual([]);
}

test("lesson 2 by typing", async ({ page }) => {
  test.slow();
  const errors = await open(page);
  for (const [i, s] of STEPS.entries()) {
    await onStep(page, i);
    await expect(title(page)).toHaveText(s.title);
    if (s.id === "choose") await page.click('#laptop [data-keep="0:mine"]');
    else if (s.id === "write") {
      await page.click("#laptop [data-edit]");
      const area = page.locator("dialog.edit textarea");
      await area.fill(solved(await area.inputValue()));
      await page.click('dialog.edit [value="save"]');
    } else await type(page, mine(s.command!));
    await expect(won(page)).toBeVisible();
    if (i < STEPS.length - 1) await enterTo(page, i + 1);
  }
  await finished(page, errors);
});

test("lesson 2 by dragging", async ({ page }) => {
  test.slow();
  const errors = await open(page);
  for (const [i, s] of STEPS.entries()) {
    await onStep(page, i);
    if (s.drag) {
      await pick(page, mine(s.drag.what), spot(page, mine(s.drag.onto)));
      await expect(page.locator(".tip.go")).toHaveText(mine(s.command!));
      await page.mouse.up();
      await expect(won(page)).toBeVisible();
    } else await showMe(page);
    if (i < STEPS.length - 1) await next(page);
  }
  await finished(page, errors);
});

test("lesson 2 by keyboard only", async ({ page }) => {
  test.slow();
  const errors = await open(page);
  for (const [i, s] of STEPS.entries()) {
    await onStep(page, i);
    if (s.id === "choose") { await tabTo(page, '[data-keep="0:mine"]'); await page.keyboard.press("Enter"); }
    else if (s.id === "write") {
      await tabTo(page, "[data-edit]");
      await page.keyboard.press("Enter");
      const area = page.locator("dialog.edit textarea");
      await expect(area).toBeFocused(); // the cursor is at the first marker line
      for (let k = 0; k < 5; k++) await page.keyboard.press("Shift+ArrowDown");
      await page.keyboard.type(`${LINE}\n`);
      await page.keyboard.press("Control+Enter");
    } else { await expect(page.locator("#in")).toBeFocused(); await page.keyboard.type(mine(s.command!)); await page.keyboard.press("Enter"); }
    await expect(won(page)).toBeVisible();
    await expect(page.locator("#in")).toBeFocused();
    if (i < STEPS.length - 1) await enterTo(page, i + 1);
  }
  await finished(page, errors);
});

test("Show me alone finishes lesson 2", async ({ page }) => {
  test.slow();
  const errors = await open(page);
  for (let i = 0; i < STEPS.length; i++) {
    await onStep(page, i);
    await showMe(page);
    if (i < STEPS.length - 1) await next(page);
  }
  await finished(page, errors);
});

test("a reload in the middle of the conflict comes back with its buttons", async ({ page }) => {
  await open(page);
  await goTo(page, "choose");
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
  await page.reload();
  await onStep(page, nth("choose"));
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
  await expect(page.locator("#original .pr .st.torn")).toBeVisible();
  await page.click('#laptop [data-keep="0:both"]');
  await expect(won(page)).toBeVisible();
});

for (const [width, height] of [[1532, 748], [1280, 720]]) {
  test(`every step leaves room for the terminal at ${width}x${height}`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height });
    await open(page);
    const low: string[] = [], log = out(page);
    for (const [i, s] of STEPS.entries()) {
      await onStep(page, i);
      const look = async (when: string, lines: number) => { const px = await log.evaluate((el) => el.clientHeight); if (px < lines * 21) low.push(`${when}: ${px} px`); };
      await look(s.id, 4);
      await showMe(page);
      await look(`${s.id}, won`, s.stops ? 5 : 2); // after a stop, the whole hint and more
      if (s.stops) await expect(page.locator(".banner button")).toHaveText(/^git (rebase|merge) --abort$/);
      if (i < STEPS.length - 1) await next(page);
    }
    expect(low).toEqual([]);
  });
}

test("each lesson keeps its own place", async ({ page }) => {
  await open(page);
  await showMe(page);
  await next(page);
  await onStep(page, 1);
  await page.goto("/gh-watch/learn/first-contribution/");
  await expect(page.locator(".meta")).toContainText("Step 1 of 21");
  await page.goto("/gh-watch/learn/conflicts/");
  await onStep(page, 1);
});
