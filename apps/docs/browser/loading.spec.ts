import { expect, test, type Page } from "@playwright/test";
import { STEPS, URL, goTo, nth, onStep, open, out, ready, showMe, title, type, won } from "./page.ts";

const APP = /\/start\.[^/]+\.js$/, MORE = /\/more\.[^/]+\.js$/; // the first and the second download
const FORK = "gh repo fork lumen-dev/lumen";
const TWO = "/gh-watch/learn/conflicts/"; // the laptop has files from the start
const cmdlines = (page: Page) => out(page).locator(".cmdline");

const EARLY = { waitUntil: "domcontentloaded" } as const; // Firefox can count a held file as a part of the page

// Holds a download back until the test calls the function it gets. That fails when there was nothing to hold.
async function hold(page: Page, what: RegExp): Promise<() => Promise<void>> {
  let go = () => {}, held = 0;
  const wait = new Promise<void>((done) => { go = done; });
  await page.route(what, async (route) => { held++; await wait; await route.continue(); });
  return async () => {
    await expect.poll(() => held, `no download is named ${what}`).toBeGreaterThan(0);
    go();
  };
}

test.describe("before the app is here", () => {
  test("a click on Show me happens once", async ({ page }) => {
    const go = await hold(page, APP);
    await page.goto(URL, EARLY);
    await page.click('[data-a="show"]');
    await page.click('[data-a="show"]');
    await expect(out(page)).toContainText("still loading");
    await go();
    await expect(won(page)).toBeVisible();
    await expect(cmdlines(page)).toHaveCount(1);
    await expect(out(page)).not.toContainText("still loading");
    await onStep(page, 0);
  });

  test("lines you type run once, and in order", async ({ page }) => {
    const go = await hold(page, APP);
    await page.goto(URL, EARLY);
    await type(page, "pwd");
    await type(page, FORK);
    await expect(cmdlines(page)).toHaveCount(2); // they are on the screen at once
    await page.fill("#in", "git clo"); // not sent yet, so it must stay
    await go();
    await expect(won(page)).toBeVisible();
    await expect(cmdlines(page)).toHaveText([/\$ pwd$/, /\$ gh repo fork lumen-dev\/lumen$/]);
    await expect(page.locator("#in")).toHaveValue("git clo");
  });

  test("a line and then Show me do the step only once", async ({ page }) => {
    const go = await hold(page, APP);
    await page.goto(URL, EARLY);
    await type(page, FORK);
    await page.click('[data-a="show"]');
    await go();
    await expect(won(page)).toBeVisible();
    await page.waitForTimeout(400);
    await expect(cmdlines(page)).toHaveCount(1);
  });

  test("with saved progress, a click on the old first step does nothing, and a typed line waits in the input", async ({ page: first, browser }) => {
    await open(first);
    await goTo(first, "typo");
    const saved = await first.evaluate(() => localStorage["gh-watch:learn"] as string);
    const context = await browser.newContext(), page = await context.newPage(); // after a reload WebKit has the app in memory
    await page.addInitScript((s) => { localStorage["gh-watch:learn"] = s; }, saved);
    const go = await hold(page, APP);
    await page.goto(URL, EARLY);
    await page.click('[data-a="show"]');
    await expect(page.locator("#learn")).not.toHaveAttribute("data-ready");
    await type(page, "git status");
    await go();
    await ready(page);
    await onStep(page, nth("typo"));
    await page.waitForTimeout(400);
    await expect(won(page)).toHaveCount(0);
    await expect(page.locator("#in")).toHaveValue("git status");
    await context.close();
  });
});

for (const [name, sel, seen] of [["Edit", "#laptop .pen", "dialog.edit[open]"], ["a file", '#laptop .tabs button:has-text("setup.md")', '#laptop .tabs [aria-pressed="true"]:has-text("setup.md")'], ["a place", "#original .who", ".menu"]] as const) {
  test(`an early press on ${name} counts when the page is ready`, async ({ page }) => {
    const go = await hold(page, APP);
    await page.goto(TWO, EARLY);
    await page.click(sel);
    await expect(out(page)).toContainText("still loading");
    await go();
    await expect(page.locator(seen)).toBeVisible();
  });
}

test("Enter before any script is here keeps what you typed", async ({ page }) => {
  const go = await hold(page, /\.js$/);
  await page.goto(URL, { waitUntil: "commit" });
  await page.fill("#in", FORK);
  await page.press("#in", "Enter");
  await go();
  await ready(page);
  expect(page.url()).not.toContain("?");
  await expect(page.locator("#in")).toHaveValue(FORK);
});

test("a wrong command on a slow connection does not hold up the next one", async ({ page }) => {
  const go = await hold(page, MORE);
  await open(page, EARLY);
  await type(page, "git status");
  await type(page, FORK);
  await expect(won(page)).toBeVisible();
  await expect(cmdlines(page)).toHaveCount(2);
  await go();
});

test("a command that waits for the second download says so", async ({ page }) => {
  const go = await hold(page, MORE);
  await open(page, EARLY);
  await type(page, "git stauts"); // only the whole list of commands can tell that this is wrong
  await expect(out(page)).toContainText("still loading");
  await go();
  await expect(out(page)).toContainText("status");
  await expect(out(page)).not.toContainText("still loading");
});

test("a command works in Safari before 17.4, which has no checkVisibility", async ({ page }) => {
  await page.addInitScript(() => { delete (Element.prototype as Partial<Element>).checkVisibility; });
  const errors = await open(page);
  await type(page, FORK);
  await expect(won(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test("a browser that cannot save says so", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); });
  await open(page);
  await showMe(page);
  await expect(out(page)).toContainText("could not save");
});

test("when the app does not load, the page says so, and Reload brings it", async ({ page }) => {
  await page.route(APP, (route) => route.abort());
  await page.goto(URL);
  await expect(page.locator(".cbody")).toContainText("The lesson did not load");
  await page.unroute(APP);
  await page.getByRole("button", { name: "Reload the page" }).click();
  await ready(page);
  await expect(page.locator(".cbody")).not.toContainText("did not load");
});

test("a click before the second download opens its menu when that is here", async ({ page }) => {
  const go = await hold(page, MORE), errors = await open(page, EARLY);
  await page.click('[data-drag="repo:original"]');
  await expect(page.locator(".menu")).toHaveCount(0);
  await go();
  await expect(page.locator(".menu")).toBeVisible();
  expect(errors).toEqual([]);
});

test("when the second download fails, a note says what to do, and a reload helps", async ({ page }) => {
  await page.route(MORE, (route) => route.abort());
  await page.goto(URL);
  await ready(page);
  await type(page, "git log --graph");
  await expect(out(page)).toContainText("reload the page");
  await page.unroute(MORE);
  await page.reload();
  await ready(page);
  await page.click('[data-drag="repo:original"]');
  await page.click(".menu button");
  await expect(won(page)).toBeVisible();
});

test("when the second download fails, Edit and a place say so, and the next press tries again", async ({ page, browserName }) => {
  await page.route(MORE, (route) => route.abort());
  await page.goto(TWO);
  await ready(page);
  for (const sel of ["#laptop .pen", "#original .who"]) {
    const notes = out(page).locator(".note", { hasText: "did not load" }), before = await notes.count();
    await page.click(sel);
    await expect(notes).toHaveCount(before + 1);
  }
  if (browserName !== "chromium") return; // other browsers may remember a failed download until the page is loaded again
  await page.unroute(MORE);
  await page.click("#laptop .pen");
  await expect(page.locator("dialog.edit[open]")).toBeVisible();
});

test("after a second download that failed, typing the line again works", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "other browsers may remember a failed download until the page is loaded again");
  await page.route(MORE, (route) => route.abort());
  await page.goto(URL);
  await ready(page);
  await type(page, "git stash list");
  await expect(out(page)).toContainText("did not load");
  await page.unroute(MORE);
  await type(page, "git stash list");
  await expect(out(page)).toContainText("not a git repository");
  await page.click('[data-drag="repo:original"]');
  await expect(page.locator(".menu")).toBeVisible();
});

test("a reload in the middle comes back to the same step, with its lines", async ({ page }) => {
  await open(page);
  await goTo(page, STEPS[8].id);
  await type(page, "git log --oneline");
  await expect(out(page)).toContainText("git log --oneline");
  const before = await out(page).innerText();
  await page.reload();
  await ready(page);
  await onStep(page, 8);
  expect(await out(page).innerText()).toBe(before);
  await showMe(page); // and the lesson goes on from there
});

test("Start over asks first: No keeps everything, Yes begins at step 1", async ({ page }) => {
  await open(page);
  await goTo(page, "typo");
  const ask = page.getByRole("dialog"), over = page.getByRole("button", { name: "Start over", exact: true });
  await over.click();
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: /^No/ }).click();
  await expect(ask).toBeHidden();
  await over.click();
  await page.keyboard.press("Escape");
  await expect(ask).toBeHidden();
  await onStep(page, nth("typo"));
  await over.click();
  await ask.getByRole("button", { name: /^Yes/ }).click();
  await expect(ask).toBeHidden();
  await onStep(page, 0);
  await expect(title(page)).toHaveText(STEPS[0].title);
  await expect(cmdlines(page)).toHaveCount(0);
  await page.reload();
  await ready(page);
  await onStep(page, 0);
});

// Changes the saved lesson in the browser's storage.
const spoil = (page: Page, part: object) => page.evaluate((x) => {
  const key = "gh-watch:learn", all = JSON.parse(localStorage[key]);
  for (const l of Object.values<object>(all.lessons)) Object.assign(l, x);
  localStorage[key] = JSON.stringify(all);
}, part);

for (const [name, part] of Object.entries({ rows: { rows: [null] }, commands: { ran: [null] }, world: { world: "{" } })) {
  test(`saved ${name} that are broken never lock the lesson`, async ({ page }) => {
    const errors = await open(page);
    await goTo(page, "typo");
    await spoil(page, part);
    await page.reload();
    await ready(page);
    await onStep(page, 0);
    await showMe(page);
    expect(errors).toEqual([]);
  });
}

test("saved text never turns into HTML", async ({ page }) => {
  await open(page);
  await goTo(page, "look");
  await page.evaluate(() => {
    const key = "gh-watch:learn";
    localStorage[key] = localStorage[key].replaceAll("fix-typo", "<img src=x onerror=window.bad=1>");
  });
  await page.reload();
  await ready(page);
  await type(page, "git switch main");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => [document.querySelectorAll(".coach img, .board img, .term img").length, (window as any).bad])).toEqual([0, undefined]);
});

test("when the app cannot start at all, Start over drops the saved lesson", async ({ page }) => {
  await open(page);
  await goTo(page, "typo");
  await page.addInitScript(() => { if (localStorage["gh-watch:learn"]?.includes('"step":')) window.matchMedia = () => { throw new Error("broken"); }; });
  await page.reload();
  await expect(page.locator(".cbody")).toContainText("could not start");
  await page.locator(".cbody").getByRole("button", { name: "Start over" }).click();
  await ready(page);
  await onStep(page, 0);
});
