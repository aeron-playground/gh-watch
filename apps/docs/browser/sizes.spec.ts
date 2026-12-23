import { expect, test, type Page } from "@playwright/test";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { next, open, ready, showMe, type, walker, won } from "./page.ts";

// What does not fit, in pixels: the board, a graph, the coach and the page. below: hidden end of the terminal's output.
const tooBig = (page: Page) => page.evaluate(() => {
  const over = (sel: string) => Math.max(0, ...[...document.querySelectorAll(sel)].map((el) => el.scrollHeight - el.clientHeight));
  const below = () => { const log = document.querySelector(".log")!, px = log.scrollHeight - log.clientHeight - log.scrollTop; return px > 2 ? Math.round(px) : 0; };
  return { board: over(".board"), graph: over(".gscroll"), side: over(".side"), coach: over(".coach"), page: document.documentElement.scrollWidth - innerWidth, below: below() };
});

for (const lesson of [FIRST, CONFLICTS]) for (const [width, height] of [[1532, 748], [1280, 720], [1904, 1000]]) {
  test(`every step of ${lesson.id} fits at ${width}x${height}`, async ({ page }) => {
    test.slow();
    const { STEPS, onStep, open } = walker(lesson);
    await page.setViewportSize({ width, height });
    await open(page);
    const bad: string[] = [];
    const look = async (when: string) => {
      const over = await tooBig(page);
      if (Object.values(over).some((x) => x > 0)) bad.push(`${when}: ${JSON.stringify(over)}`);
    };
    for (let i = 0; i < STEPS.length; i++) {
      await onStep(page, i);
      await look(STEPS[i].id);
      await showMe(page);
      await look(`${STEPS[i].id}, won`);
      if (i < STEPS.length - 1) await next(page);
    }
    expect(bad).toEqual([]);
  });
}

test("in a low window you see at once where to type", async ({ page }) => { // a 1920x1080 screen at 150% zoom
  await page.setViewportSize({ width: 1280, height: 600 });
  await open(page);
  await expect(page.locator("form.line")).toBeInViewport({ ratio: 1 });
});

// What a person on a small screen cannot see or read.
const missed = (page: Page) => page.evaluate(() => {
  const all: string[] = [], input = document.querySelector("#in")!.getBoundingClientRect(), log = document.querySelector(".log")!, l = log.getBoundingClientRect(), text = document.createRange();
  text.selectNodeContents(log.lastElementChild!);
  const last = [...text.getClientRects()].at(-1); // the text's own last line, without the empty space around it
  if (document.documentElement.scrollWidth > innerWidth) all.push(`the page is ${document.documentElement.scrollWidth} px wide`);
  if (input.top < 0 || input.bottom > innerHeight || input.width < 80) all.push("the input");
  if (last && l.height && Math.min(last.bottom, l.bottom) - Math.max(last.top, l.top) < last.height - 1) all.push("the newest line");
  return all;
});

test.describe("on a small screen", () => {
  test.use({ hasTouch: true });
  for (const [width, height] of [[320, 568], [360, 640], [390, 664], [412, 839], [768, 1024], [844, 390], [956, 440]]) {
    for (const lesson of [FIRST, CONFLICTS]) test(`every step of ${lesson.id} works at ${width}x${height}`, async ({ page }) => {
      test.slow();
      const { STEPS, onStep, open } = walker(lesson), bad: string[] = [];
      await page.setViewportSize({ width, height });
      const errors = await open(page);
      const look = async (when: string) => { for (const what of await missed(page)) bad.push(`${when}: ${what}`); };
      for (let i = 0; i < STEPS.length; i++) {
        await onStep(page, i);
        await look(STEPS[i].id);
        await page.locator('[data-a="show"]').tap();
        await expect(won(page)).toBeVisible();
        await look(`${STEPS[i].id}, won`);
        const less = page.locator('.term.tall [data-a="sheet"]');
        if (height < 480 && await less.count()) await less.tap(); // on its side the output covers the card
        if (i < STEPS.length - 1) await page.locator('[data-a="next"]').tap();
      }
      expect(bad).toEqual([]);
      expect(errors).toEqual([]);
    });

    test(`every scene of the playground works at ${width}x${height}`, async ({ page }) => {
      const errors: string[] = [], bad: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.setViewportSize({ width, height });
      await page.goto("/gh-watch/learn/playground/");
      await ready(page);
      const scenes = page.locator("[data-scene]:visible"), count = await scenes.count();
      expect(count).toBe(6);
      for (let i = 0; i < count; i++) {
        await scenes.nth(i).tap();
        await expect(scenes.nth(i)).toHaveAttribute("aria-pressed", "true");
        for (const line of ["", "git status", "git log --oneline --graph --all"]) {
          if (line) await type(page, line);
          for (const what of await missed(page)) bad.push(`${await scenes.nth(i).textContent()}, ${line}: ${what}`);
        }
      }
      expect(bad).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true });
  for (const lesson of [FIRST, CONFLICTS]) test(`${lesson.id} can be finished with taps and Show me`, async ({ page }) => {
    test.slow();
    const { STEPS, onStep, open } = walker(lesson);
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await open(page), wide: string[] = [];
    expect((await page.locator(".crumb").boundingBox())!.height).toBeLessThan(40); // the way back is one line
    for (let i = 0; i < STEPS.length; i++) {
      await onStep(page, i);
      await page.locator('[data-a="show"]').tap();
      await expect(won(page)).toBeVisible();
      if ((await tooBig(page)).page > 0) wide.push(STEPS[i].id);
      if (i < STEPS.length - 1) await page.locator('[data-a="next"]').tap();
    }
    await expect(won(page)).toContainText("You did it");
    expect(wide).toEqual([]);
    expect(errors).toEqual([]);
  });
});
