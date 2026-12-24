// The guide, the book and the changelog in the look of the site.
import { expect, test, type Page } from "@playwright/test";
import { faint } from "./access.ts";
import { NAMES } from "../src/lib/look-names.ts";

const GUIDE = "/gh-watch/guide/", MERGE = "/gh-watch/learn/git/merge/";
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const scheme of ["light", "dark"] as const) test(`a chosen theme wins over a ${scheme} system, also in the code boxes`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto(MERGE);
  await expect(page.locator(".look")).toHaveText(scheme === "light" ? "Theme: Flexoki Light" : "Theme: Tokyo Night");
  expect(await theme(page)).toBe(scheme);
  for (const { id, name, light } of [...NAMES.slice(scheme === "light" ? 2 : 1), ...NAMES.slice(0, 2)]) {
    await page.locator(".look").click();
    await expect(page.locator(".look")).toHaveText(`Theme: ${name}`);
    expect(await theme(page), id).toBe(light ? "light" : "dark");
    await page.reload();
    expect(await theme(page), `${id} after a reload`).toBe(light ? "light" : "dark");
  }
});

for (const path of ["guide/", "guide/messages/", "learn/git/merge/", "learn/git/three-places/", "learn/git/errors/", "learn/git/diff/", "changelog/"]) {
  test(`${path} can be read in every theme`, async ({ page }) => {
    await page.goto("/gh-watch/" + path);
    for (const { id, light } of NAMES) {
      await page.evaluate(([look, theme]) => { Object.assign(document.documentElement.dataset, { look, theme }); }, [id, light ? "light" : "dark"]);
      expect(await faint(page), id).toEqual([]);
    }
  });
}

test("the bar marks the part of the site, and leads to the others", async ({ page }) => {
  await page.goto(MERGE);
  const nav = page.locator(".bar nav");
  await expect(nav.locator("[aria-current]")).toHaveText("3git book");
  await expect(nav.locator("[aria-current]")).toHaveAttribute("aria-current", "true"); // the book, but not its first page
  await nav.getByText("guide").click();
  await page.waitForURL("**" + GUIDE);
  await expect(nav.locator('[aria-current="page"]')).toHaveText("4guide");
});

test("the list of this page is not cut off", async ({ page }) => {
  await page.goto(MERGE);
  const cut = await page.locator(".right-sidebar a").evaluateAll((all) => all.filter((a) => a.getBoundingClientRect().right > a.closest(".right-sidebar")!.getBoundingClientRect().right - 8).map((a) => a.textContent));
  expect(cut).toEqual([]);
});

test("on a phone the menu leads to every page and to the other parts", async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 664 });
    await page.goto(MERGE);
    expect(await wide(page), String(width)).toBe(0);
    const boxes = await page.locator(".bar a:visible, .bar button:visible, .sl-menu-button").evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]).sort((a, b) => a[0] - b[0]));
    boxes.slice(1).forEach(([left], i) => expect(left, `button ${i + 1} at ${width}`).toBeGreaterThanOrEqual(boxes[i][1] - 1));
    expect(boxes.at(-1)![1]).toBeLessThanOrEqual(width);
  }
  await page.locator(".sl-menu-button").click();
  const menu = page.locator(".sidebar-pane");
  await expect(menu.getByRole("link", { name: "Rebase", exact: false }).first()).toBeVisible();
  await menu.getByRole("link", { name: "gh-watch guide" }).click();
  await page.waitForURL("**" + GUIDE);
});

test("the side list shows the page you are on, and stays where you left it", async ({ page }) => {
  const seen = () => page.locator('.sidebar-pane [aria-current="page"]').evaluate((a) => { const r = a.getBoundingClientRect(), pane = a.closest(".sidebar-pane")!.getBoundingClientRect(); return r.top >= pane.top && r.bottom <= pane.bottom; });
  for (const path of ["learn/git/rebase/", "learn/git/errors/", "learn/git/"]) {
    await page.goto("/gh-watch/" + path);
    expect(await seen(), path).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto("/gh-watch/learn/git/rebase/");
  await page.locator(".sl-menu-button").click();
  await expect.poll(seen, "the menu on a phone").toBe(true);
  await page.setViewportSize({ width: 1532, height: 748 });
  await page.goto("/gh-watch/learn/git/rebase/");
  const top = () => page.locator(".sidebar-pane").evaluate((e) => Math.round(e.scrollTop));
  await page.locator(".sidebar-pane").getByRole("link", { name: "Merge or rebase?" }).scrollIntoViewIfNeeded();
  const before = await top();
  await page.locator(".sidebar-pane").getByRole("link", { name: "Merge or rebase?" }).click();
  await page.waitForURL("**/merge-or-rebase/");
  expect(Math.abs(await top() - before)).toBeLessThan(3);
});
