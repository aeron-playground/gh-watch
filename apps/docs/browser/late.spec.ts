import { expect, test } from "@playwright/test";
import { open, type, URL, ready } from "./page.ts";

const MORE = /\/more\.[^/]+\.js$/; // the second download

test("a click before the second download opens its menu when that is here", async ({ page }) => {
  let go = () => {};
  const wait = new Promise<void>((done) => { go = done; });
  await page.route(MORE, async (route) => { await wait; await route.continue(); });
  const errors = await open(page);
  await page.click('[data-drag="repo:original"]');
  await expect(page.locator(".menu")).toHaveCount(0);
  go();
  await expect(page.locator(".menu")).toBeVisible();
  expect(errors).toEqual([]);
});

test("after a second download that failed, the next try brings the menus", async ({ page }) => {
  let tries = 0;
  await page.route(MORE, (route) => (++tries === 1 ? route.abort() : route.continue()));
  await page.goto(URL);
  await ready(page);
  await expect.poll(() => tries).toBe(1);
  await type(page, "git log --graph"); // a command of the second download
  await expect.poll(() => tries).toBeGreaterThan(1);
  await page.click('[data-drag="repo:original"]');
  await expect(page.locator(".menu")).toBeVisible();
});
