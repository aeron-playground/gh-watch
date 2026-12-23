// The lessons for people who see little, who use only a keyboard, or who listen to the page.
import { expect, test, type Page } from "@playwright/test";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { cutOff, faint, sameNames } from "./access.ts";
import { next, ready, showMe, type, walker } from "./page.ts";

const SCENES = 6; // one more, "yours", shows only after a lesson
async function playground(page: Page): Promise<void> {
  await page.goto("/gh-watch/learn/playground/");
  await ready(page);
}

for (const lesson of [FIRST, CONFLICTS]) test(`${lesson.id}: all text is dark enough, and each button has its own name`, async ({ page }) => {
  test.slow();
  const w = walker(lesson), pale = new Set<string>(), names = new Set<string>();
  const look = async (when: string) => { for (const s of await faint(page)) pale.add(s); for (const s of await sameNames(page)) names.add(`${when}: ${s}`); };
  await w.open(page);
  for (const [i, s] of lesson.steps.entries()) {
    await w.onStep(page, i);
    await look(s.id);
    await showMe(page);
    await look(`${s.id}, won`);
    if (i < lesson.steps.length - 1) await next(page);
  }
  expect.soft([...pale], "pale text").toEqual([]);
  expect([...names], "the same name").toEqual([]);
});

test("the playground: all text is dark enough, and each button has its own name", async ({ page }) => {
  await playground(page);
  const pale = new Set<string>(), names = new Set<string>(), scenes = page.locator("[data-scene]:visible");
  await expect(scenes).toHaveCount(SCENES);
  for (let i = 0; i < SCENES; i++) {
    await scenes.nth(i).click();
    await type(page, "git status");
    for (const s of await faint(page)) pale.add(s);
    for (const s of await sameNames(page)) names.add(`${await scenes.nth(i).textContent()}: ${s}`);
  }
  expect.soft([...pale], "pale text").toEqual([]);
  expect([...names], "the same name").toEqual([]);
});

for (const path of ["", "learn/", "guide/"]) test(`/${path}: all text is dark enough`, async ({ page }) => {
  const answer = await page.goto(`/gh-watch/${path}`);
  expect(answer!.ok()).toBe(true);
  expect(await faint(page)).toEqual([]);
});

// 1280x748 and a phone, both at 200 % zoom. And a learner who set a font twice as large.
for (const [width, height, font] of [[640, 374, 16], [195, 332, 16], [390, 664, 32], [1532, 748, 32]] as const) {
  test(`nothing is cut off or out of reach at ${width}x${height}, font ${font}`, async ({ page }) => {
    const wide = () => page.setViewportSize({ width: 1532, height: 748 }), small = () => page.setViewportSize({ width, height });
    const bad: Record<string, string[]> = {}, two = walker(CONFLICTS), one = walker(FIRST);
    const look = async () => {
      await small();
      await page.addStyleTag({ content: `html { font-size: ${font}px; }` });
      await expect(page.locator("body")).toBeVisible();
      const all = await cutOff(page);
      await wide();
      return all;
    };
    await wide();
    await one.open(page);
    bad.start = await look();
    await one.goTo(page, "commit");
    bad.staged = await look();
    await two.open(page);
    await two.goTo(page, "choose");
    bad.conflict = await look();
    await playground(page);
    bad.playground = await look();
    expect(Object.fromEntries(Object.entries(bad).filter(([, list]) => list.length))).toEqual({});
  });
}

test("the Keep buttons fit at every width", async ({ page }) => {
  await page.setViewportSize({ width: 1532, height: 748 });
  const w = walker(CONFLICTS), bad: string[] = [];
  await w.open(page);
  await w.goTo(page, "choose");
  for (const width of [320, 390, 520, 620, 621, 640, 700, 768, 844, 920, 921, 1024, 1180, 1280]) {
    await page.setViewportSize({ width, height: 748 });
    bad.push(...await page.evaluate((at) => [...document.querySelectorAll(".clash")].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => `${at}: ${el.clientWidth} of ${el.scrollWidth} px`), width));
  }
  expect(bad).toEqual([]);
});

test("a screen reader can jump to each place and to the terminal", async ({ page }) => {
  const w = walker(FIRST), headings = () => page.getByRole("heading", { level: 2 }).allTextContents();
  await w.open(page);
  const all = ["Git simulator", "The original project: lumen-dev/lumen", "Your fork: you/lumen", "Your laptop"];
  expect(await headings()).toEqual(all);
  await w.goTo(page, "commit");
  expect(await headings()).toEqual(all);
});

test("with high-contrast colours, the focus, HEAD and the chosen scene can be seen", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium can act as if they are on");
  await page.emulateMedia({ forcedColors: "active" });
  await playground(page);
  await page.click('[data-scene="branch"]');
  const look = (sel: string) => page.locator(sel).first().evaluate((el) => { const s = getComputedStyle(el); return [s.color, s.backgroundColor, s.borderTopColor, s.borderTopWidth, s.borderTopStyle].join(" "); });
  expect(await look('[data-scene][aria-pressed="true"]')).not.toBe(await look('[data-scene][aria-pressed="false"]'));
  expect(await look("#laptop .tag.head")).not.toBe(await look("#laptop .tag:not(.head)"));
  const ground = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await ground("#laptop .commit"), "a commit can be seen").not.toBe(await ground("#laptop .panel"));
  for (const sel of ["[data-scene]", ".pen", '[data-a="over"]', ".term"]) expect(await page.locator(sel).first().evaluate((el) => getComputedStyle(el).outlineStyle), `${sel} has an edge`).toBe("solid");
  await page.locator('[data-scene="branch"]').focus();
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement!); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
  expect(ring.style).not.toBe("none");
  expect(ring.width).toBeGreaterThanOrEqual(2);
});

test("the chosen line of a menu has the same ring as other buttons", async ({ page }) => {
  await playground(page);
  await page.click('[data-scene="branch"]');
  await page.locator("#laptop .tag").first().click();
  await page.keyboard.press("ArrowDown");
  const ring = (sel: string) => page.locator(sel).first().evaluate((el) => { (el as HTMLElement).focus(); const s = getComputedStyle(el); return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`; });
  const menu = await ring(".menu button:focus");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  expect(menu).toBe(await ring('[data-scene="branch"]'));
});
