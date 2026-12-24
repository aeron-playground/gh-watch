import { expect, test } from "@playwright/test";
import { PAGES } from "../src/learn/book.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { title, walker } from "./page.ts";

for (const [width, height] of [[320, 568], [390, 664], [1532, 748]] as const) test(`every page of the book fits at ${width}x${height}`, async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width, height });
  const bad: string[] = [];
  for (const { slug } of PAGES) {
    await page.goto(`/gh-watch/learn/git/${slug && slug + "/"}`);
    bad.push(...await page.evaluate((slug) => {
      const out: string[] = [], root = document.documentElement;
      if (root.scrollWidth > root.clientWidth) out.push(`${slug}: ${root.scrollWidth - root.clientWidth} px too wide`);
      for (const box of document.querySelectorAll(".place")) {
        const b = box.getBoundingClientRect();
        for (const el of box.children) { const r = el.getBoundingClientRect(); if (r.top < b.top || r.bottom > b.bottom || r.left < b.left || r.right > b.right) out.push(`${slug}: "${el.textContent}" hangs out of its box`); }
      }
      for (const box of document.querySelectorAll("figure.commits > div")) { // the newest commit is what the picture is about
        const b = box.getBoundingClientRect(), last = Math.max(...[...box.querySelectorAll(".dot circle")].map((el) => el.getBoundingClientRect().right));
        if (last > b.right || last < b.left + 60) out.push(`${slug}: the newest commit of "${box.getAttribute("aria-label")}" is out of view`);
      }
      return out;
    }, slug));
  }
  expect(bad).toEqual([]);
});

test("a step leads to its page of the book, and back to the same step", async ({ page }) => {
  const w = walker(FIRST);
  await w.open(page);
  await w.goTo(page, "branch");
  await page.getByRole("link", { name: "Read about it" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What a branch is");
  await page.locator(".practise").getByRole("link", { name: /^Lesson 1/ }).click();
  await expect(title(page)).toHaveText("Start a branch");
});

test("the search finds a page of the book", async ({ page }) => {
  await page.goto("/gh-watch/learn/git/");
  await page.getByRole("button", { name: /search/i }).first().click();
  await page.getByRole("searchbox").or(page.getByPlaceholder(/search/i)).first().fill("detached");
  await expect(page.getByRole("dialog").getByRole("link", { name: /HEAD: where you are/ }).first()).toBeVisible();
});
