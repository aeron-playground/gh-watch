import { expect, test, type Locator, type Page } from "@playwright/test";
import { STEPS, enterTo, goTo, nth, onStep, open, out, showMe, title, won, next } from "./page.ts";

const thing = (page: Page, what: string) => page.locator(`[data-drag="${what}"]`);
const menu = (page: Page) => page.getByRole("menu");
function spot(page: Page, onto: string): Locator {
  const [, kind, name] = /^(\w+):?(.*)$/.exec(onto)!;
  if (kind === "place") return page.locator(`#${name}`);
  return kind === "label" ? page.locator(`#laptop .tag[data-name="${name}"]`) : page.locator(`[data-drop="${kind}"]`);
}
const middle = async (l: Locator) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
async function pick(page: Page, what: string, to: Locator): Promise<void> {
  const a = await middle(thing(page, what)), b = await middle(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 12, a.y + 4);
  await page.mouse.move(b.x, b.y, { steps: 4 });
}
const branch = (text: string) => text.replaceAll("{branch}", "fix-typo");

test("lesson 1 by dragging", async ({ page }) => {
  test.slow();
  const errors = await open(page);
  for (const [i, s] of STEPS.entries()) {
    await onStep(page, i);
    if (s.drag) {
      const line = branch(s.command!);
      await pick(page, branch(s.drag.what), spot(page, branch(s.drag.onto)));
      await expect(page.locator(".tip.go")).toHaveText(line); // the command shows before you let go
      await page.mouse.up();
      await expect(won(page)).toBeVisible();
      await expect(out(page).locator(".cmdline").last()).toContainText(line);
    } else await showMe(page);
    if (i < STEPS.length - 1) await next(page);
  }
  await expect(won(page)).toContainText("You did it");
  await expect(page.locator(".carry, .tip, .target")).toHaveCount(0);
  expect(errors).toEqual([]);
});

// Presses Tab until the wanted element has the focus.
async function tabTo(page: Page, sel: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (await page.evaluate((s) => !!document.activeElement?.matches(s), sel)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${sel}`);
}

test("lesson 1 by keyboard only", async ({ page }) => {
  test.slow();
  const errors = await open(page);
  const MENU: Record<string, [string, string]> = { stage: ["file:README.md", "Put it in Staged"], fetch: ["repo:original", "Get the news"], cleanup: ["ref:laptop:fix-typo", "Delete this label"] };
  for (const [i, s] of STEPS.entries()) {
    await onStep(page, i);
    if (s.edit) { await tabTo(page, '[data-a="fix"]'); await page.keyboard.press("Enter"); }
    if (MENU[s.id]) {
      const [what, say] = MENU[s.id], sel = `[data-drag="${what}"]`;
      if (what.startsWith("ref:")) {
        await tabTo(page, "#laptop .ginner button");
        await page.keyboard.press("Home");
        for (let k = 0; k < 20 && !(await page.evaluate((q) => document.activeElement?.matches(q), sel)); k++) await page.keyboard.press("ArrowRight");
      } else await tabTo(page, sel);
      await page.keyboard.press("Enter");
      await expect(menu(page)).toBeVisible();
      for (let k = 0; k < 8 && !(await page.evaluate((t) => document.activeElement?.textContent?.startsWith(t), say)); k++) await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
    } else if (s.command) { await page.locator("#in").focus(); await page.keyboard.type(branch(s.command)); await page.keyboard.press("Enter"); }
    await expect(won(page)).toBeVisible();
    await expect(page.locator("#in")).toBeFocused();
    if (i < STEPS.length - 1) await enterTo(page, i + 1);
  }
  await expect(won(page)).toContainText("You did it");
  expect(errors).toEqual([]);
});

test("only places that make sense light up, and a drop on nothing changes nothing", async ({ page }) => {
  await open(page);
  await goTo(page, "push");
  const before = await page.locator(".board").innerText(), lines = await out(page).locator("> div").count();
  await pick(page, "ref:laptop:fix-typo", page.locator(".coach h1"));
  await expect(page.locator("#fork")).toHaveClass(/target/);
  await expect(page.locator("#original")).not.toHaveClass(/target/);
  await expect(page.locator(".tip.go")).toHaveCount(0);
  await expect(page.locator(".carry")).toHaveText("HEADfix-typo");
  await page.mouse.up();
  await expect(page.locator(".carry, .target")).toHaveCount(0);
  await pick(page, "ref:laptop:fix-typo", page.locator("#original .panel"));
  await page.mouse.up();
  await pick(page, "ref:laptop:fix-typo", spot(page, "place:fork"));
  await page.keyboard.press("Escape"); // lets go of it
  await page.mouse.up();
  await expect(menu(page)).toHaveCount(0);
  expect(await page.locator(".board").innerText()).toBe(before);
  expect(await out(page).locator("> div").count()).toBe(lines);
});

test("a drop close to a commit counts", async ({ page }) => {
  await open(page);
  await goTo(page, "rebase");
  const to = await middle(spot(page, "label:upstream/main"));
  await pick(page, "ref:laptop:fix-typo", page.locator(".coach h1"));
  await expect(page.locator(".best")).toHaveAttribute("data-name", "upstream/main"); // the step's own target
  await page.mouse.move(to.x - 60, to.y - 16, { steps: 3 }); // between two commits
  await expect(page.locator(".tip.go")).toHaveText("git rebase upstream/main");
  await page.mouse.up();
  await expect(won(page)).toBeVisible();
});

test("a click opens a menu, Escape closes it, and the focus comes back", async ({ page }) => {
  await open(page);
  await goTo(page, "rebase");
  const label = thing(page, "ref:laptop:fix-typo");
  await label.click();
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole("menuitem").first()).toBeFocused();
  await expect(menu(page)).toContainText("git log --oneline");
  await page.keyboard.press("End");
  await expect(menu(page).getByRole("menuitem").last()).toBeFocused();
  await page.keyboard.press("ArrowDown"); // goes around
  await expect(menu(page).getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(label).toBeFocused();
  await label.click();
  await title(page).click();
  await expect(menu(page)).toHaveCount(0);
  await page.locator('#laptop [data-drag^="commit:"]').first().click();
  await menu(page).getByText("Start a new branch here").click();
  await expect(page.locator("#in")).toHaveValue(/^git switch -c my-idea \w{7}$/); // yours to finish
  await expect(page.locator("#in")).toBeFocused();
});

test("a menu stays inside the window", async ({ page }) => {
  await open(page);
  await goTo(page, "commit");
  await thing(page, "staged:README.md").click();
  const box = (await menu(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1532);
  expect(box.y + box.height).toBeLessThanOrEqual(748);
});

test("a tooltip names the commit and where it is, and its twins light up", async ({ page }) => {
  await open(page);
  await goTo(page, "push");
  const tip = page.locator(".tt");
  const first = page.locator("#laptop .commit").first(), id = await first.getAttribute("data-id");
  await first.hover();
  await expect(tip).toContainText("Start the project");
  await expect(tip).toContainText("your laptop, your fork and the original");
  await expect(page.locator(`#original .commit[data-id="${id}"]`)).toHaveClass(/twin/);
  await expect(page.locator(`#fork .commit[data-id="${id}"]`)).toHaveClass(/twin/);
  await page.locator("#laptop .commit.you").hover();
  await expect(tip).toContainText("Only on your laptop");
  await title(page).hover();
  await expect(tip).toBeHidden();
  await expect(page.locator(".twin")).toHaveCount(0);
  await tabTo(page, ".cmd code span"); // by keyboard too
  await expect(tip).toContainText("send my commits to GitHub");
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();
});

test("arrow keys walk a graph from left to right, and Tab leaves it", async ({ page }) => {
  await open(page);
  await goTo(page, "rebase");
  await expect(page.locator('#laptop .ginner [tabindex="0"]')).toHaveCount(1);
  await page.locator('#laptop .ginner [tabindex="0"]').focus();
  await page.keyboard.press("Home");
  await expect(page.locator("#laptop .commit").first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#laptop .commit").nth(1)).toBeFocused();
  await expect(page.locator('#laptop .ginner [tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(page.locator("#laptop .ginner :focus")).toHaveCount(0);
  expect(nth("rebase")).toBeGreaterThan(0);
});
