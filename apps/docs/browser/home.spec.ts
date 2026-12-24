// The home page and the learn page: the bar, the windows, and the panel that hangs from the bar.
import { expect, test, type Page } from "@playwright/test";
import { faint, sameNames } from "./access.ts";
import { LOOKS } from "../src/lib/looks.ts";

const HOME = "/gh-watch/", LEARN = "/gh-watch/learn/", SIZES = [[1532, 748], [1280, 720], [1904, 1000]] as const;
const icon = (page: Page) => page.locator(".bar .barIcon"), panel = (page: Page) => page.locator("#panel");
const row = (page: Page, key: string) => page.locator(`.trow[data-key="${key}"]`);

async function open(page: Page, url = HOME): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  if (url === HOME) await expect(panel(page)).toHaveAttribute("data-ready", "");
  return errors;
}
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("the icon opens and closes the panel, and so does Escape", async ({ page }) => {
  const errors = await open(page);
  await expect(panel(page)).toBeVisible();
  await icon(page).click();
  await expect(panel(page)).toBeHidden();
  await expect(icon(page)).toHaveAttribute("aria-expanded", "false");
  const tall = (await page.locator(".w.shell").boundingBox())!.height; // the terminal takes the free place
  await icon(page).click();
  await expect(panel(page)).toBeVisible();
  expect((await page.locator(".w.shell").boundingBox())!.height).toBeLessThan(tall / 2);
  await row(page, "nimbus/cli").locator(".tri").focus();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(icon(page)).toBeFocused();
  expect(errors).toEqual([]);
});

test("the panel does what the plugin's does", async ({ page }) => {
  const errors = await open(page);
  await row(page, "nimbus/cli").locator(".tri").click();
  await expect(row(page, "nimbus/cli").locator(".items")).toContainText("feat: add a --json flag to status");
  await page.getByRole("button", { name: "7d", exact: true }).click();
  await expect(row(page, "lumen-dev/lumen").locator(".n").first()).toHaveText(/^3[89]$/);
  await page.getByRole("button", { name: "Mark seen" }).click();
  await expect(icon(page)).toHaveAttribute("aria-label", "GitHub watch");
  await page.getByLabel("Add a repo or person").fill("@mira in lumen-dev/lumen");
  await page.keyboard.press("Enter");
  await expect(row(page, "@mira in lumen-dev/lumen")).toBeVisible();
  await page.getByLabel("Add a repo or person").fill("nope");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("Use owner/repo, @user or @user in owner/repo.");
  await row(page, "lumen-dev/lumen").locator(".item").first().click();
  await expect(page.getByRole("status")).toContainText("In the real plugin, this opens #");
  expect(errors).toEqual([]);
});

test("the theme button goes through all themes, and the next page keeps the choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page);
  const button = page.locator(".look"), back = () => page.evaluate(() => getComputedStyle(document.querySelector(".bar")!).backgroundColor), seen = new Set([await back()]);
  await expect(button).toHaveText("Theme: Tokyo Night");
  for (const { name } of [...LOOKS.slice(1), LOOKS[0], LOOKS[1]]) {
    await button.click();
    await expect(button).toHaveText(`Theme: ${name}`);
    seen.add(await back());
  }
  expect(seen.size).toBe(LOOKS.length);
  await page.goto(LEARN);
  await expect(button).toHaveText(`Theme: ${LOOKS[1].name}`);
});

test("a visitor with a light system gets a light page", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);
  await expect(page.locator(".look")).toHaveText("Theme: Flexoki Light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(229, 226, 216)");
});

test("the number keys change the workspace, but not while you type", async ({ page }) => {
  await open(page);
  await page.getByLabel("Add a repo or person").focus();
  await page.keyboard.type("2");
  await expect(page.getByLabel("Add a repo or person")).toHaveValue("2");
  expect(page.url()).toMatch(/gh-watch\/$/);
  await page.getByRole("button", { name: "24h", exact: true }).click();
  await page.keyboard.press("2");
  await page.waitForURL("**/learn/");
  await page.keyboard.press("1");
  await page.waitForURL("**/gh-watch/");
});

test("Copy says that it worked", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test read the clipboard");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("omarchy plugin add https://github.com/aeron-playground/omarchy-github-watch --enable");
});

for (const [width, height] of SIZES) test(`the first screen holds the four windows at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await open(page);
  for (const part of ["h1", ".cmd", "#panel", "#panel .made", ".w.git .go", ".w.shell .go"]) {
    const box = (await page.locator(part).boundingBox())!;
    expect(box.y + box.height, part).toBeLessThanOrEqual(height);
  }
  // Nothing is cut off, and the panel shows all its rows without scrolling.
  expect(await page.locator(".w, .in, .grid, .items:not(.shut)").evaluateAll((all) => all.filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.className))).toEqual([]);
  expect(await wide(page)).toBe(0);
});

for (const url of [HOME, LEARN]) test(`${url} fits a phone, and nothing goes sideways`, async ({ page }) => {
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 664 });
    await open(page, url);
    expect(await wide(page), String(width)).toBe(0);
    for (const link of await page.locator(".bar a, .bar button").all()) if (await link.isVisible()) expect((await link.boundingBox())!.x + (await link.boundingBox())!.width).toBeLessThanOrEqual(width);
  }
});

test("on a phone the numbers of the terminal stay in their columns", async ({ page }) => {
  for (const width of [560, 390, 320]) {
    await page.setViewportSize({ width, height: 664 });
    await open(page);
    const pre = page.locator(".shell pre");
    expect(await pre.evaluate((e) => Math.round(e.clientHeight / parseFloat(getComputedStyle(e).lineHeight))), String(width)).toBe(8); // 8 lines, none broken in two
    const { text, room } = await pre.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return { text: r.getBoundingClientRect().width, room: e.clientWidth }; });
    expect(text + 46 / 2, String(width)).toBeLessThanOrEqual(room); // some computers round each of the 46 letters up to a whole pixel
  }
});

test("the install command never breaks inside --enable", async ({ page }) => {
  for (const width of [1532, 1280, 1100, 700, 390, 320]) {
    await page.setViewportSize({ width, height: 748 });
    await open(page);
    expect(await page.locator(".cmd .nb").evaluate((e) => e.getClientRects().length), String(width)).toBe(1);
  }
});

test("on a phone the icon goes to the panel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await open(page);
  await icon(page).click();
  await expect(panel(page)).toBeInViewport({ ratio: 0.5 });
  await expect(panel(page)).toBeVisible();
});

test("the icon on another page leads to the panel", async ({ page }) => {
  await open(page, LEARN);
  await icon(page).click();
  await page.waitForURL("**/#panel");
  await expect(panel(page)).toBeInViewport({ ratio: 0.9 });
});

for (const url of [HOME, LEARN]) test(`${url} can be read in every theme, and each control has its own name`, async ({ page }) => {
  await open(page, url);
  for (const { id } of LOOKS) {
    await page.evaluate((look) => { document.documentElement.dataset.look = look; }, id);
    expect(await faint(page), id).toEqual([]);
  }
  expect(await sameNames(page)).toEqual([]);
});

test("without scripts everything can be read", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(HOME);
  await expect(panel(page)).toBeVisible();
  await expect(page.locator(".look")).toBeHidden();
  await page.close();
});
