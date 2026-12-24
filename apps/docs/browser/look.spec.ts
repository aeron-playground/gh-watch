// The lessons and the playground in the themes of the site.
import { expect, test } from "@playwright/test";
import { faint } from "./access.ts";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { NAMES } from "../src/lib/look-names.ts";
import { walker } from "./page.ts";

test("the theme button changes the lesson, and the whole site keeps the choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/gh-watch/learn/first-contribution/");
  const back = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor), look = () => page.evaluate(() => document.documentElement.dataset.look);
  expect(await back()).toBe("rgb(229, 226, 216)"); // Flexoki Light, as the system asks
  for (const { id } of [...NAMES.slice(2), ...NAMES.slice(0, 2)]) {
    await page.getByRole("button", { name: "Next theme" }).click();
    expect(await look()).toBe(id);
  }
  await page.getByRole("button", { name: "Next theme" }).click();
  await page.getByRole("link", { name: "gh-watch" }).click();
  await expect(page.locator(".look .name")).toHaveText(NAMES[2].name);
  await page.goto("/gh-watch/learn/playground/");
  expect(await look()).toBe(NAMES[2].id);
});

for (const [name, path, step] of [["the first step", "learn/first-contribution/"], ["the playground", "learn/playground/"], ["a conflict", "learn/conflicts/", "choose"]]) {
  test(`${name} can be read in every theme`, async ({ page }) => {
    const w = walker(CONFLICTS);
    if (step) { await w.open(page); await w.goTo(page, step); } else await page.goto("/gh-watch/" + path);
    await page.locator("#in").fill("git st");
    for (const { id } of NAMES) {
      await page.evaluate((look) => { document.documentElement.dataset.look = look; }, id);
      expect(await faint(page), id).toEqual([]);
    }
  });
}

test("the first words of the terminal fit on one line, on every screen", async ({ page }) => {
  for (const [width, height] of [[1532, 748], [1280, 720], [390, 664], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/gh-watch/learn/first-contribution/");
    for (const sel of [".log .note", ".th h2", ".th span:not(:empty)"]) for (const el of await page.locator(sel).all()) {
      if (await el.isVisible()) expect((await el.boundingBox())!.height, `${sel} at ${width}`).toBeLessThan(26);
    }
  }
});
