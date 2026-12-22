// The lessons on a small screen: the bar at the top, the terminal at the bottom, and the board between them.
import { expect, test, type Page } from "@playwright/test";
import { goTo, next, open, ready, showMe, title, type } from "./page.ts";

const SIZES = [[390, 664], [320, 568], [844, 390]] as const;
const small = (page: Page, [width, height]: readonly [number, number]) => page.setViewportSize({ width, height });
const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;
const inside = async (page: Page, sel: string) => { const b = await box(page, sel); return b.y >= 0 && b.y + b.height <= page.viewportSize()!.height && b.x >= 0 && b.x + b.width <= page.viewportSize()!.width; };
const isTall = (page: Page) => page.evaluate(() => document.querySelector(".term")!.matches(".tall"));

for (const size of SIZES) {
  test(`at ${size.join("x")} the terminal is at the bottom, and the switch is at the top`, async ({ page }) => {
    await small(page, size);
    await open(page);
    for (const sel of ["#in", ".modes", ".over", ".crumb", '[data-a="sheet"]']) expect(await inside(page, sel), sel).toBe(true);
    const term = await box(page, ".term");
    expect(Math.round(term.y + term.height)).toBe(size[1]);
    expect(term.height).toBeLessThanOrEqual(size[1] < 480 ? 60 : 120);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    expect(await inside(page, "header")).toBe(true); // the bar stays when the page scrolls
    const end = await box(page, "#laptop"), sheet = await box(page, ".term");
    expect(end.y + end.height).toBeLessThanOrEqual(sheet.y); // the last thing on the page is not under the sheet
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    for (const el of await page.locator(".modes > *, .over, .crumb").all()) expect((await el.boundingBox())!.height, await el.innerText()).toBeLessThan(40); // each on one line
  });
}

for (const width of [320, 390, 620]) {
  test(`at ${width} px the name of each place is on one line`, async ({ page }) => {
    await small(page, [width, 700]);
    await page.goto("/gh-watch/learn/conflicts/"); // here both remotes have a name on the laptop
    await ready(page);
    for (const who of await page.locator(".who").all()) expect((await who.boundingBox())!.height, await who.innerText()).toBeLessThan(44);
    expect(await page.locator(".who").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0);
  });
}

test("the sheet grows when you type or tap it, and shrinks when you go back to the page", async ({ page }) => {
  await small(page, SIZES[0]);
  await open(page);
  expect(await isTall(page)).toBe(false);
  await page.keyboard.type("gi");
  expect(await isTall(page)).toBe(true);
  const height = (await box(page, ".term")).height;
  expect(height).toBeGreaterThan(350);
  expect(height).toBeLessThan(420);
  await page.keyboard.press("Escape");
  expect(await isTall(page)).toBe(false);
  await page.click(".log");
  expect(await isTall(page)).toBe(true);
  await page.click(".cbody h1");
  expect(await isTall(page)).toBe(false);
});

test("a button opens and closes the sheet, also by keyboard", async ({ page }) => {
  await small(page, SIZES[0]);
  await open(page);
  const button = page.locator('[data-a="sheet"]');
  await expect(button).toHaveText("Show more");
  await button.click();
  await expect(button).toHaveText("Show less");
  expect(await isTall(page)).toBe(true);
  await button.click();
  expect(await isTall(page)).toBe(false);
  await button.press("Enter");
  expect(await isTall(page)).toBe(true);
  await page.locator('[data-a="show"]').focus(); // the focus leaves the sheet
  expect(await isTall(page)).toBe(false);
});

test("the newest line is what the low sheet shows", async ({ page }) => {
  await small(page, SIZES[0]);
  await open(page);
  await showMe(page);
  await page.keyboard.press("Escape");
  const last = await box(page, ".log > :last-child"), log = await box(page, ".log");
  expect(last.y + last.height).toBeLessThanOrEqual(log.y + log.height + 1);
  expect(last.y + last.height).toBeGreaterThan(log.y + log.height - 16);
});

test("a stopped merge shows its way out in the low sheet", async ({ page }) => {
  await small(page, SIZES[0]);
  await page.goto("/gh-watch/learn/playground/");
  await ready(page);
  await page.click('[data-scene="conflict"]');
  await expect(page.locator(".banner")).toBeVisible();
  expect(await isTall(page)).toBe(false);
  expect(await inside(page, '.banner [data-run="git merge --abort"]')).toBe(true);
  expect(await inside(page, "#in")).toBe(true);
});

test("a button with the focus is never behind the bar or the sheet", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Tab skips buttons in Safari");
  await small(page, SIZES[0]);
  await open(page);
  await goTo(page, "commit");
  await page.locator(".prog button").first().focus();
  const hidden: string[] = [];
  for (let i = 0; i < 45; i++) {
    const bad = await page.evaluate(() => {
      const el = document.activeElement!;
      if (el === document.body || el.closest("header, .term")) return null;
      const r = el.getBoundingClientRect(), top = document.querySelector("header")!.getBoundingClientRect().bottom, bottom = document.querySelector(".term")!.getBoundingClientRect().top;
      return r.bottom > top + 8 && r.top < bottom - 8 ? null : `${el.className || el.textContent} at ${Math.round(r.top)}..${Math.round(r.bottom)}, free ${top}..${bottom}`;
    });
    if (bad) hidden.push(bad);
    await page.keyboard.press("Tab");
  }
  expect(hidden).toEqual([]);
});

test("the input stays above an open keyboard, and comes back down", async ({ page }) => {
  await small(page, SIZES[0]);
  await page.addInitScript(() => { // a stand-in for the part of the page that a phone really shows
    const seen = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { value: seen });
    (window as any).keyboard = (px: number) => { seen.height = innerHeight - px; seen.dispatchEvent(new Event("resize")); };
  });
  await open(page);
  await page.click(".log");
  await page.evaluate(() => (window as any).keyboard(330));
  await expect.poll(async () => { const b = await box(page, ".term"); return Math.round(b.y + b.height); }).toBe(664 - 330);
  const line = await box(page, "form.line"), log = await box(page, ".log");
  expect(line.y + line.height).toBeLessThanOrEqual(664 - 330);
  expect(log.height).toBeGreaterThan(40); // at least two lines of output
  await page.evaluate(() => (window as any).keyboard(0));
  await expect.poll(async () => { const b = await box(page, ".term"); return Math.round(b.y + b.height); }).toBe(664);
});

test("turning the phone in the middle of a step keeps everything", async ({ page }) => {
  await small(page, [390, 844]);
  await open(page);
  await showMe(page);
  await next(page);
  await page.locator("#in").fill("git clo");
  const before = [await title(page).innerText(), await page.locator(".log").innerText()];
  for (const size of [[844, 390], [390, 844], [1532, 748], [390, 844]] as const) {
    await small(page, size);
    expect([await title(page).innerText(), await page.locator(".log").innerText()]).toEqual(before);
    await expect(page.locator("#in")).toHaveValue("git clo");
    expect(await inside(page, "#in"), size.join("x")).toBe(true);
  }
});

test("a wide window has no sheet", async ({ page }) => {
  await open(page);
  await type(page, "git status");
  expect(await isTall(page)).toBe(false);
  await expect(page.locator('[data-a="sheet"]')).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".term")!).position)).toBe("static");
  await expect(page.locator(".modes")).toHaveText(/Guided lesson/);
});
