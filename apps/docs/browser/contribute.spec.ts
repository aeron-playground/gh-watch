// The two pages for contributors, as a visitor uses them.
import { expect, test, type Page } from "@playwright/test";
import { cutOff, faint, sameNames } from "./access.ts";
import { GIT } from "../src/contribute/git.ts";
import { LINUX } from "../src/contribute/linux.ts";
import { NAMES } from "../src/lib/look-names.ts";

const PAGES = [["git", GIT], ["linux", LINUX]] as const;
const open = async (page: Page, name: string, at = "") => { await page.goto(`/gh-watch/learn/contribute/${name}/${at}`); await page.locator(".guide[data-ready]").waitFor(); };
const tell = (page: Page) => page.locator(".tell:visible"), next = (page: Page) => page.locator(".step .next");

for (const [name, pictures] of PAGES) {
  const parts = pictures.flatMap((p) => p.parts.map((part) => `${p.id}-${part.id}`));

  for (const [width, height] of [[1532, 748], [1280, 720]] as const) test(`${name}: Next leads through every part, and all of it fits at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, name);
    await page.evaluate(() => document.fonts.ready);
    const { seen, tall } = await page.evaluate((count) => { // inside the page, because 90 clicks from outside are slow
      const seen: string[] = [], tall: string[] = [], show = document.querySelector(".show")!;
      for (let i = 0; i < count; i++) {
        if (i) document.querySelector<HTMLElement>(".step .next")!.click();
        const open = [...document.querySelectorAll(".pic:not([hidden]) .tell:not([hidden])")].map((el) => el.id).join();
        seen.push(open);
        const { bottom } = show.getBoundingClientRect(); // the footer may stand below the screen
        if (bottom > innerHeight) tall.push(`${open} ends at ${Math.round(bottom)}`);
      }
      return { seen, tall };
    }, parts.length);
    expect(seen).toEqual(parts);
    expect(tall, "taller than the screen").toEqual([]);
    await next(page).click();
    await page.waitForURL(name === "git" ? "**/learn/contribute/linux/" : "**/learn/");
  });

  test(`${name}: on a phone nothing is cut off or too wide`, async ({ page }) => {
    test.slow();
    for (const [width, height] of [[390, 664], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await open(page, name);
      for (const { id } of pictures) {
        await page.locator(`.side a[href="#${id}"]`).click();
        const cut = (await cutOff(page)).filter((s) => !/ is 1 of |^who "/.test(s)); // words for screen readers, and the small words of a lane without room
        expect(cut, `${id} at ${width}`).toEqual([]);
      }
    }
  });

  test(`${name}: every picture can be read in every theme, and each link has its own name`, async ({ page }) => {
    test.slow();
    await open(page, name);
    for (const { id } of pictures) {
      await page.locator(`.side a[href="#${id}"]`).click();
      for (const look of NAMES) {
        await page.evaluate((l) => { document.documentElement.dataset.look = l; }, look.id);
        expect(await faint(page), `${id} in ${look.name}`).toEqual([]);
      }
      if (id !== "task" && id !== "people") expect(await sameNames(page), id).toEqual([]);
    }
  });

  test(`${name}: without scripts every part can be read`, async ({ browser }) => {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.goto(`/gh-watch/learn/contribute/${name}/`);
    for (const id of parts) await expect(page.locator(`#${id}`)).toBeVisible();
    await expect(page.locator(".step")).toBeHidden();
    await page.close();
  });
}

test("a press on a part of the picture shows its words and marks it", async ({ page }) => {
  await open(page, "git");
  await page.locator('.stage a[href="#road-next"]').click();
  await expect(tell(page).locator("h3")).toHaveText("The branch next");
  await expect(page.locator('.stage a[href="#road-next"]')).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".stage a[aria-current]:visible")).toHaveCount(1);
  await expect(page.locator(".count")).toHaveText("Picture 1 of 13, part 4 of 6");
  expect(new URL(page.url()).hash).toBe("#road-next");
});

test("the arrow keys go on and back, and Back in the browser goes one picture back", async ({ page }) => {
  await open(page, "git", "#road-release");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("h2:visible")).toHaveText(GIT[1].ask);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await expect(tell(page)).toHaveAttribute("id", "words-patch");
  await page.goBack();
  await expect(tell(page)).toHaveAttribute("id", "road-release");
});

test("a link to a part opens it, and the page does not jump", async ({ page }) => {
  await open(page, "linux", "#calendar-rc7");
  await expect(tell(page).locator("h3")).toHaveText("rc7");
  await expect(page.locator('.side a[aria-current="true"]')).toHaveText(/Merge window, rc1 to rc7/);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("on a phone the chosen part and its words are on the screen together", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  for (const [name, pictures] of PAGES) {
    await open(page, name);
    const lost = await page.evaluate(async (count) => {
      const lost: string[] = [], see = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find((el) => el.checkVisibility())!.getBoundingClientRect();
      for (let i = 1; i < count; i++) {
        document.querySelector<HTMLElement>(".step .next")!.click();
        await new Promise(requestAnimationFrame);
        const mark = see(".pic:not([hidden]) .stage a[aria-current]"), words = see(".pic:not([hidden]) .tells"), bar = see(".step");
        if (words.bottom > bar.top + 1 || mark.bottom < 60 || mark.top > words.top - 16) lost.push(`${location.hash}: part ${Math.round(mark.top)} to ${Math.round(mark.bottom)}, words from ${Math.round(words.top)}`);
      }
      return lost;
    }, pictures.flatMap((p) => p.parts).length - 1); // the picture of all links has nothing to press
    expect(lost, name).toEqual([]);
  }
});

test("on a phone a link to a part shows the part and its words", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await open(page, "git", "#people-old");
  await expect(tell(page).locator("h3")).toHaveText("78 people came back");
  await expect.poll(() => page.evaluate(() => {
    const at = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
    return at("#people .tells").top - at('.stage a[href="#people-old"]').bottom;
  }), "the part ends above its words").toBeGreaterThan(0);
});

test("the strip above Next grows with every part of a picture", async ({ page }) => {
  await open(page, "git", "#road-next");
  const share = () => page.locator(".step").evaluate((el) => [el.style.getPropertyValue("--part"), el.style.getPropertyValue("--parts")].join(" of "));
  expect(await share()).toBe("4 of 6");
  await page.keyboard.press("ArrowRight");
  expect(await share()).toBe("5 of 6");
});
