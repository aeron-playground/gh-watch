// The lessons on a small screen: the bar at the top, the terminal at the bottom, and the board between them.
import { expect, test, type Page } from "@playwright/test";
import type { Lesson } from "../src/learn/lesson.ts";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { tapThing } from "../src/learn/html.ts";
import { named } from "../src/learn/runner.ts";
import { PLACES } from "../tests/helpers/places.ts";
import { goTo, next, onStep, open, out, ready, showMe, thing, title, type, walker, won } from "./page.ts";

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
    expect(term.height).toBeLessThanOrEqual(size[1] < 480 ? 60 : 124);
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

for (const size of [[932, 430], [956, 370], [1040, 480]] as const) test(`a large phone on its side, ${size.join("x")}, shows where to type`, async ({ page }) => {
  await small(page, size);
  await open(page);
  await expect(page.locator("#in")).toBeInViewport({ ratio: 1 });
  await showMe(page);
  await expect(page.locator("#in")).toBeInViewport({ ratio: 1 });
});

test("a tablet keeps its layout when the keyboard makes the window low", async ({ page }) => { // Android does that
  await small(page, [1180, 820]);
  await open(page);
  const fixed = () => page.evaluate(() => getComputedStyle(document.querySelector(".term")!).position);
  expect(await fixed()).toBe("static");
  await small(page, [1180, 440]);
  expect(await fixed()).toBe("static");
});

test("a small tablet loses nothing when its keyboard opens and closes", async ({ page }) => {
  await small(page, [1024, 600]);
  await open(page);
  await goTo(page, "stage");
  await page.fill("#in", "git add READ");
  await small(page, [1024, 300]);
  await expect(page.locator("#in")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#in")).toHaveValue("git add READ");
  await type(page, "git add README.md");
  await small(page, [1024, 600]);
  await expect(won(page)).toBeVisible();
  await expect(page.locator(".away")).toHaveCount(0);
  await expect(page.locator('[data-a="next"]')).toBeInViewport({ ratio: 1 });
});

test("a wide window has no sheet", async ({ page }) => {
  await open(page);
  await type(page, "git status");
  expect(await isTall(page)).toBe(false);
  await expect(page.locator('[data-a="sheet"]')).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".term")!).position)).toBe("static");
  await expect(page.locator(".modes")).toHaveText(/Guided lesson/);
});

/* The page moves to what changed */

// The free part of the screen: under the bar, and above the terminal and the docked words.
const room = (page: Page) => page.evaluate(() => {
  const tops = [".term", ".away .news"].flatMap((s) => document.querySelector(s)?.getBoundingClientRect().top ?? []);
  return { top: document.querySelector("header")!.getBoundingClientRect().bottom, bottom: Math.min(...tops) };
});
const still = async (page: Page) => { // the page has stopped moving
  let was = -1;
  await expect.poll(async () => { const now = await page.evaluate(() => scrollY), same = now === was; was = now; return same; }).toBe(true);
};
// How much of something is in the free part, and how much could be.
async function shown(page: Page, sel: string): Promise<{ px: number; of: number }> {
  const { top, bottom } = await room(page), b = await box(page, sel);
  return { px: Math.round(Math.min(b.y + b.height, bottom) - Math.max(b.y, top)), of: Math.round(Math.min(b.height, bottom - top)) };
}
// Presses a button where it is now, without any help from the test's own scrolling.
async function press(page: Page, sel: string): Promise<void> {
  const b = await box(page, sel), x = b.x + b.width / 2, y = b.y + b.height / 2;
  const hit = await page.evaluate(([x, y, sel]) => !!document.elementFromPoint(x as number, y as number)?.closest(sel as string), [x, y, sel] as const);
  expect(hit, `${sel} can be pressed at ${Math.round(x)}, ${Math.round(y)}`).toBe(true);
  await page.mouse.click(x, y);
}
const done = (lesson: Lesson, i: number) => i === lesson.steps.length - 1;

for (const lesson of [FIRST, CONFLICTS]) for (const size of [[390, 664], [412, 839]] as const) {
  test(`${lesson.id} at ${size.join("x")}: each step shows what changed, why, and the way on`, async ({ page }) => {
    test.slow();
    const w = walker(lesson), wrong: string[] = [];
    await small(page, size);
    await w.open(page);
    for (const [i, s] of lesson.steps.entries()) {
      await w.onStep(page, i);
      await still(page);
      await press(page, '[data-a="show"]');
      await expect(won(page)).toBeVisible();
      await still(page);
      if (done(lesson, i)) break;
      const place = PLACES[lesson.id][s.id];
      if (place) {
        const [name, under] = place.split(" "), see = await shown(page, under ? `#${name} .side` : `#${name}`);
        if (see.px < Math.min(120, see.of - 1)) wrong.push(`${s.id}: ${see.px} px of ${place}, ${see.of} would fit`);
        expect(await inside(page, ".won p"), `${s.id}: the reason`).toBe(true);
      } else if (await isTall(page)) await press(page, '[data-a="sheet"]'); // the output was shown. Now the card again
      await press(page, '[data-a="next"]');
    }
    expect(wrong).toEqual([]);
    await expect(page.locator(".known")).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(0); // the end of the lesson is at the top
  });
}

for (const hasTouch of [false, true]) for (const width of [320, 390, 844, 1180]) test(`nothing on the board is cut off at ${width} px${hasTouch ? ", with a finger" : ""}`, async ({ browser }) => {
  const page = await browser.newPage({ hasTouch, viewport: { width, height: { 844: 390, 1180: 820 }[width] ?? 664 }, reducedMotion: "reduce" }), two = walker(CONFLICTS);
  const cut = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".lane, .panel, .side, .files, .zone")].filter((e) => e.checkVisibility() && e.scrollHeight > e.clientHeight + 1).map((e) => `${e.closest(".lane")!.id} ${e.className} ${e.clientHeight} of ${e.scrollHeight}`));
  await open(page);
  await goTo(page, "commit");
  expect(await cut(), "a staged file").toEqual([]);
  await goTo(page, "push-again");
  expect(await cut(), "a pull request").toEqual([]);
  await two.open(page);
  await two.goTo(page, "choose");
  expect(await cut(), "a conflict").toEqual([]);
  await page.close();
});

test("Next brings the next card, at the top of the page", async ({ page }) => {
  await small(page, SIZES[0]);
  await open(page);
  await showMe(page);
  await still(page);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(24);
  await press(page, '[data-a="next"]');
  await onStep(page, 1);
  await still(page);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await page.evaluate(() => document.body.matches(".away"))).toBe(false);
});

test("the docked words go back into the card when you scroll up", async ({ page }) => {
  await small(page, SIZES[0]);
  await open(page);
  await showMe(page);
  await still(page);
  await expect(page.locator(".away .news .won")).toBeVisible();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator(".away")).toHaveCount(0);
  const won = await box(page, ".won"), card = await box(page, ".coach");
  expect(won.y).toBeGreaterThan(card.y);
  expect(won.y + won.height).toBeLessThan(card.y + card.height);
  expect(height).toBeGreaterThan(600);
});

test("a command that only prints opens the sheet, as far as its lines need", async ({ page }) => {
  await small(page, [390, 844]);
  await open(page);
  await goTo(page, "look");
  await showMe(page);
  expect(await isTall(page)).toBe(true);
  expect((await box(page, ".term")).height).toBeLessThan(844 * 0.6);
  const cmd = await box(page, ".log .cmdline:last-of-type, .log .cmdline >> nth=-1"), log = await box(page, ".log");
  expect(cmd.y).toBeGreaterThanOrEqual(log.y); // from the command to its last line
  await type(page, "git switch -c other");
  expect(await isTall(page)).toBe(false);
});

test("a wrong command far down the page brings the advice to you", async ({ page }) => {
  await small(page, SIZES[0]);
  await open(page);
  await goTo(page, "stage");
  await page.locator("#laptop .zone.staged").scrollIntoViewIfNeeded();
  await type(page, "git switch main");
  await still(page);
  await expect(page.locator(".away .news .off")).toBeVisible();
  await press(page, '.off [data-a="restart"]');
  await still(page);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

for (const size of [[390, 664], [320, 568]] as const) for (const [first, then] of [["git stash", "git psuh"], ["git switch main", "git log"], ["cd ..", "git status"]] as const)
  test(`off the path at ${size.join("x")}, the advice stands on the answer to ${then}`, async ({ page }) => {
    await small(page, size);
    await open(page);
    await goTo(page, "commit");
    await type(page, first);
    await still(page);
    await type(page, then);
    await still(page);
    expect(await isTall(page), "the answer is shown").toBe(true);
    const words = await box(page, ".off p"), bar = await box(page, "header"), term = await box(page, ".term");
    expect(words.y, "under the bar").toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(words.y + words.height, "above the terminal").toBeLessThanOrEqual(term.y);
    await press(page, '.off [data-a="restart"]');
    await expect(page.locator(".off")).toHaveCount(0);
  });

for (const size of [[390, 664], [320, 568]] as const) test(`Next stands on a long answer at ${size.join("x")}, and goes back into the card with it`, async ({ page }) => {
  await small(page, size);
  await open(page);
  await goTo(page, "look");
  await showMe(page);
  await still(page);
  expect(await isTall(page), "the answer is shown").toBe(true);
  const term = await box(page, ".term"), button = await box(page, '[data-a="next"]');
  expect(button.y + button.height).toBeLessThanOrEqual(term.y);
  await press(page, '[data-a="sheet"]');
  await expect(page.locator(".away")).toHaveCount(0);
  await press(page, '[data-a="sheet"]');
  await press(page, '[data-a="next"]');
  await onStep(page, 7);
});

test("with too little room for both, the answer wins and the advice comes back after it", async ({ page }) => {
  await small(page, [844, 390]);
  await open(page);
  await goTo(page, "commit");
  await type(page, "git switch main");
  await still(page);
  await type(page, "git log");
  await still(page);
  const log = await box(page, ".log"), hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".term"), [log.x + 100, log.y + 10]);
  expect(hit, "nothing lies on the answer").toBe(true);
  await press(page, '[data-a="sheet"]');
  await press(page, '.off [data-a="restart"]');
});

test("twenty pushes by Jonas do not move the page", async ({ page }) => {
  await small(page, SIZES[0]);
  await page.goto("/gh-watch/learn/playground/");
  await ready(page);
  await page.evaluate(() => scrollTo(0, 60));
  for (let i = 0; i < 20; i++) await press(page, '[data-deed="push"]');
  await still(page);
  expect(await page.evaluate(() => scrollY)).toBe(60);
  expect(await isTall(page)).toBe(false);
});

test("in the playground a command shows its place too", async ({ page }) => {
  await small(page, SIZES[0]);
  await page.goto("/gh-watch/learn/playground/");
  await ready(page);
  await page.click('[data-scene="branch"]');
  await type(page, "git push -u origin better-readme");
  await still(page);
  expect((await shown(page, "#fork")).px).toBeGreaterThan(120);
});

test("on a wide window the page never moves by itself", async ({ page }) => {
  await open(page);
  await showMe(page);
  expect(await page.evaluate(() => [scrollY, document.body.matches(".away")])).toEqual([0, false]);
});

test.describe("with motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("a finger on the page stops the glide", async ({ page }) => {
    await small(page, SIZES[0]);
    await open(page);
    await page.fill("#in", "gh repo fork lumen-dev/lumen");
    const [at, later] = await page.evaluate(async () => {
      document.querySelector<HTMLFormElement>("form.line")!.requestSubmit();
      while (scrollY < 5) await new Promise(requestAnimationFrame);
      document.querySelector(".board")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      const at = scrollY;
      await new Promise((ok) => setTimeout(ok, 1000));
      return [at, scrollY];
    });
    expect(Math.abs(later - at)).toBeLessThan(3);
    expect(at).toBeLessThan(100); // it was still far from its end
  });

  test("a slow moment does not make the page skip a part of the way", async ({ page }) => {
    await small(page, SIZES[0]);
    await open(page);
    await page.fill("#in", "gh repo fork lumen-dev/lumen");
    const [at, end] = await page.evaluate(async () => {
      document.querySelector<HTMLFormElement>("form.line")!.requestSubmit();
      for (const t = performance.now(); performance.now() - t < 300;); // the browser is busy
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      const at = scrollY;
      await new Promise((ok) => setTimeout(ok, 1500));
      return [at, scrollY];
    });
    expect(at).toBeLessThan(100);
    expect(end).toBeGreaterThan(300);
  });

  test("the flying dots land where the new commits are, also while the page moves", async ({ page }) => {
    await small(page, SIZES[0]);
    await open(page);
    await page.fill("#in", "gh repo fork lumen-dev/lumen");
    const miss = await page.evaluate(async () => {
      document.querySelector<HTMLFormElement>("form.line")!.requestSubmit();
      await new Promise((ok) => setTimeout(ok, 40));
      const flies = [...document.querySelectorAll<HTMLElement>(".fly")], anims = flies.map((f) => f.getAnimations()[0]);
      await new Promise((ok) => setTimeout(ok, 350)); // the page is on its way now
      for (const a of anims) { a.pause(); a.currentTime = Number(a.effect!.getComputedTiming().endTime) - 1; }
      const middle = (e: Element) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      const dots = [...document.querySelectorAll("#fork .commit")].map(middle);
      return { moved: scrollY, flies: flies.length, far: flies.map((f) => { const [x, y] = middle(f); return Math.round(Math.min(...dots.map(([a, b]) => Math.hypot(a - x, b - y)))); }) };
    });
    expect(miss.flies).toBeGreaterThan(1);
    expect(miss.moved).toBeGreaterThan(24);
    expect(Math.max(...miss.far)).toBeLessThan(4);
  });
});

/* Fingers */

const center = (page: Page, sel: string) => page.locator(sel).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })); // away from the bar and the terminal

// The controls that are hard to hit with a finger, and how wide and high each is for one.
const hard = (page: Page, within = "body") => page.evaluate((within) => {
  const all: string[] = [];
  for (const el of document.querySelector(within)!.querySelectorAll<HTMLElement>("button:not(:disabled), a, [role=button]")) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest(".nojs")) continue;
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const own = (dx: number, dy: number) => { const hit = document.elementFromPoint(x + dx, y + dy); return !!hit && el.contains(hit); };
    const far = (dx: number, dy: number) => { let n = 0; while (n < 44 && own(dx * (n + 1), dy * (n + 1))) n++; return n; };
    const wide = far(-1, 0) + far(1, 0), high = far(0, -1) + far(0, 1), least = el.closest(".log") ? 24 : el.matches(".tag, .commit") ? 28 : 44;
    if (!own(0, 0) || wide < (el.closest(".prog") ? 34 : least - 2) || high < least - 2) all.push(`${el.className || el.dataset.a || el.tagName} "${el.textContent!.trim().slice(0, 18)}" ${own(0, 0) ? `${wide}x${high}` : "covered"}`);
  }
  scrollTo({ top: 0, behavior: "instant" });
  return [...new Set(all)];
}, within);

test.describe("with a finger", () => {
  test.use({ hasTouch: true });

  for (const lesson of [FIRST, CONFLICTS]) test(`${lesson.id} can be taken by tapping the board`, async ({ page }) => {
    test.slow();
    const w = walker(lesson);
    await small(page, SIZES[0]);
    await w.open(page);
    for (const [i, s] of lesson.steps.entries()) {
      await w.onStep(page, i);
      if (s.drag) {
        const branch = await page.evaluate(() => document.querySelector(".tag.here span, .tag.head span, .tag:has(i) span")?.textContent ?? "");
        await expect(page.locator(".drag .mouse")).toBeHidden();
        await expect(page.locator(".drag .touch"), s.id).toContainText("Or tap ");
        await thing(page, tapThing(s.drag, branch)).tap();
        await page.locator(".menu button").filter({ has: page.locator("small", { hasText: new RegExp(`^${named(s.command!, branch).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }) }).tap();
      } else await page.locator('[data-a="show"]').tap();
      await expect(won(page), s.id).toBeVisible();
      if (i < lesson.steps.length - 1) await page.locator('[data-a="next"]').tap();
    }
  });

  for (const size of [[390, 664], [932, 430], [1180, 820]] as const) test(`an iPhone does not zoom into a text field at ${size.join("x")}`, async ({ page }) => {
    await small(page, size);
    await open(page);
    await goTo(page, "stage");
    await page.locator("[data-edit]").tap();
    const tiny = await page.evaluate(() => [...document.querySelectorAll("input, textarea")].filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).map((el) => `${el.tagName} ${getComputedStyle(el).fontSize}`));
    expect(tiny, "it zooms into fields with letters under 16 px").toEqual([]);
  });

  for (const size of [[390, 664], [320, 568], [844, 390]] as const) test(`the file opens at its first conflict at ${size.join("x")}, also when long lines wrap`, async ({ page }) => {
    await small(page, size);
    const two = walker(CONFLICTS);
    await two.open(page);
    await two.goTo(page, "choose");
    await page.locator("[data-edit]").tap();
    const line = await page.evaluate(() => { // a copy of the field shows where the line really is
      const area = document.querySelector("textarea")!, css = getComputedStyle(area), copy = document.createElement("div"), at = area.value.indexOf("<<<<<<<");
      for (const k of ["font", "padding", "letterSpacing", "overflowWrap", "wordBreak", "tabSize"] as const) copy.style[k] = css[k];
      copy.style.cssText += `;position:fixed;top:0;left:0;box-sizing:border-box;white-space:pre-wrap;width:${area.clientWidth}px`;
      copy.textContent = area.value;
      area.parentElement!.append(copy);
      const range = document.createRange();
      range.setStart(copy.firstChild!, at);
      range.setEnd(copy.firstChild!, at + 7);
      const r = range.getBoundingClientRect(), end = area.scrollHeight - area.clientHeight;
      copy.remove();
      return { top: r.top - area.scrollTop, bottom: r.bottom - area.scrollTop, box: area.clientHeight, atEnd: area.scrollTop >= end - 1 };
    });
    expect(line.top, "not cut at the top").toBeGreaterThanOrEqual(0);
    if (!line.atEnd) expect(line.top, "the first line that you see").toBeLessThan(30);
    expect(line.bottom).toBeLessThanOrEqual(line.box);
  });

  for (const size of [[320, 568], [390, 664], [844, 390], [956, 440], [1180, 820]] as const) test(`every control is large enough for a finger at ${size.join("x")}`, async ({ page }) => {
    await small(page, size);
    await open(page);
    const bad: Record<string, string[]> = { start: await hard(page) };
    await goTo(page, "commit");
    bad.staged = await hard(page);
    await thing(page, "staged:README.md").tap();
    bad.menu = await hard(page, ".menu");
    await page.keyboard.press("Escape");
    await showMe(page);
    bad.docked = await hard(page, ".coach");
    await page.locator('[data-a="over"]').tap();
    bad.dialog = await hard(page, ".ask");
    const two = walker(CONFLICTS);
    await two.open(page);
    await two.goTo(page, "choose");
    bad.conflict = await hard(page);
    await page.locator("[data-edit]").tap();
    bad.edit = await hard(page, ".edit");
    await page.goto("/gh-watch/learn/playground/");
    await ready(page);
    bad.playground = await hard(page);
    expect(Object.fromEntries(Object.entries(bad).filter(([, list]) => list.length))).toEqual({});
  });

  // Real fingers, from the browser's own input. Only Chromium lets a test do this.
  async function fingers(page: Page): Promise<(kind: "Start" | "Move" | "End", ...at: [number, number][]) => Promise<void>> {
    const cdp = await page.context().newCDPSession(page);
    return async (kind, ...at) => { await cdp.send("Input.dispatchTouchEvent", { type: `touch${kind}`, touchPoints: at.map(([x, y], id) => ({ x, y, id })) }); };
  }
  test("a second finger ends a drag, and nothing stays behind", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    await small(page, SIZES[0]);
    await open(page);
    await goTo(page, "stage");
    await center(page, "#laptop .side");
    const chip = await box(page, '.chip[data-drag="file:README.md"]'), zone = await box(page, ".zone.staged"), touch = await fingers(page);
    const a: [number, number] = [chip.x + 20, chip.y + 10], b: [number, number] = [zone.x + 40, zone.y + 30], lines = await out(page).locator(".cmdline").count();
    await touch("Start", a);
    await expect(page.locator(".carry"), "after a short wait").toHaveCount(1);
    await touch("Move", b);
    await touch("Start", b, [60, 200]);
    await expect(page.locator(".carry, .tip:visible, .target")).toHaveCount(0);
    await touch("End");
    await expect(page.locator(".menu")).toHaveCount(0);
    expect(await out(page).locator(".cmdline").count()).toBe(lines);
    const from = await page.evaluate(() => scrollY);
    await touch("Start", a); // the same with one finger still works
    await expect(page.locator(".carry")).toHaveCount(1);
    for (const part of [0.3, 0.6, 1]) await touch("Move", [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part]);
    await expect(page.locator(".zone.staged")).toHaveClass(/aim/);
    expect(await page.evaluate(() => scrollY), "the page stands still").toBe(from);
    await touch("End");
    await expect(won(page)).toBeVisible();
  });

  for (const [scene, sel] of [["branch", '[data-drag="ref:laptop:main"]'], ["branch", '[data-drag="ref:laptop:better-readme"]'], ["branch", ".commit:nth-child(2)"], ["conflict", ".chip"]] as const)
    test(`a swipe that starts on ${sel} scrolls the page and runs nothing`, async ({ page, browserName }) => {
      test.skip(browserName !== "chromium");
      await playground(page, SIZES[0], scene);
      const thing = `#laptop ${sel}`, touch = await fingers(page), lines = await out(page).locator(".cmdline").count();
      for (const way of [-1, 1]) {
        await center(page, thing);
        const b = await box(page, thing), x = b.x + b.width / 2, y = b.y + b.height / 2;
        const [from, end] = await page.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight]);
        await touch("Start", [x, y]);
        for (const d of [20, 60, 100, 140]) await touch("Move", [x, y + way * d]);
        await expect(page.locator(".carry")).toHaveCount(0);
        await touch("End");
        await expect.poll(() => page.evaluate(() => scrollY).then((now) => (from - now) * way)).toBeGreaterThanOrEqual(Math.min(60, way < 0 ? end - from - 1 : from));
      }
      await expect(page.locator(".menu")).toHaveCount(0);
      expect(await out(page).locator(".cmdline").count()).toBe(lines);
    });

  test("a sideways swipe on a label moves the graph", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    await playground(page, SIZES[0], "branch");
    const label = '#laptop [data-drag="ref:laptop:better-readme"]', left = () => page.evaluate(() => document.querySelector("#laptop .gscroll")!.scrollLeft);
    await center(page, label);
    const b = await box(page, label), touch = await fingers(page), from = await left(), lines = await out(page).locator(".cmdline").count();
    expect(from, "the graph is wider than the phone").toBeGreaterThan(40);
    await touch("Start", [b.x + b.width / 2, b.y + b.height / 2]);
    for (const d of [20, 50, 80, 110]) await touch("Move", [b.x + b.width / 2 + d, b.y + b.height / 2]);
    await touch("End");
    await expect.poll(left).toBeLessThan(from - 30);
    expect(await out(page).locator(".cmdline").count()).toBe(lines);
  });

  test("a finger that waits and goes away again runs nothing", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    await playground(page, SIZES[0], "branch");
    const label = '#laptop [data-drag="ref:laptop:main"]';
    await center(page, label);
    const b = await box(page, label), touch = await fingers(page), lines = await out(page).locator(".cmdline").count();
    await touch("Start", [b.x + b.width / 2, b.y + b.height / 2]);
    await expect(page.locator(".carry")).toHaveCount(1);
    await touch("Move", [b.x + b.width / 2 + 3, b.y + b.height / 2]); // origin/main is less than 46 px away
    await touch("End");
    await expect(page.locator(".carry, .tip:visible, .target")).toHaveCount(0);
    expect(await out(page).locator(".cmdline").count()).toBe(lines);
  });

  test("a scroll that starts on a block opens no menu", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    await small(page, SIZES[0]);
    await open(page);
    await goTo(page, "upstream");
    await center(page, "#original");
    const who = await box(page, "#original .who"), touch = await fingers(page), from = await page.evaluate(() => scrollY);
    await touch("Start", [who.x + 40, who.y + 10]);
    for (const dy of [20, 60, 100, 140]) await touch("Move", [who.x + 40, who.y + 10 - dy]);
    await touch("End");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(from + 60);
    await expect(page.locator(".menu")).toHaveCount(0);
  });

  test("the arrow is only drawn for a drag that a finger can do, with both ends on the screen", async ({ page }) => {
    await small(page, SIZES[0]);
    await open(page);
    const arrow = page.locator(".arrow"), shows = async () => { await page.waitForTimeout(1300); return arrow.isVisible(); };
    await center(page, "#original");
    expect(await shows(), "a finger on a block scrolls the page").toBe(false);
    await goTo(page, "stage");
    expect(await shows(), "the files are under the screen").toBe(false);
    await center(page, "#laptop .side");
    expect(await shows(), "both are in view").toBe(true);
  });
});

/* Reading, typing and scrolling */

const top = (page: Page) => page.evaluate(() => Math.round(document.querySelector(".log")!.scrollTop));
const scrollLog = (page: Page, to: number) => page.evaluate((to) => { document.querySelector(".log")!.scrollTop = to; }, to);
async function playground(page: Page, size: readonly [number, number], scene?: string): Promise<void> {
  await small(page, size);
  await page.goto("/gh-watch/learn/playground/");
  await ready(page);
  if (scene) await page.click(`[data-scene="${scene}"]`);
}

for (const size of [[1532, 748], [390, 664]] as const) test(`output that you scrolled back to stays where it is at ${size.join("x")}`, async ({ page }) => {
  await playground(page, size);
  for (let i = 0; i < 4; i++) await type(page, "git log");
  if (size[0] < 920) await page.click('[data-a="sheet"]').then(async () => { if (!(await isTall(page))) await page.click('[data-a="sheet"]'); });
  await scrollLog(page, 40);
  await page.locator(".log").click({ position: { x: 60, y: 60 } });
  expect(await top(page), "a click in the output").toBe(40);
  await page.keyboard.type("g");
  expect(await top(page), "a letter").toBe(40);
  if (size[0] < 920) return;
  await page.locator("#original .commit").first().click();
  expect(await top(page), "a click on the board").toBe(40);
});

// Android makes the page shorter for its keyboard, an iPhone only the part that you see.
for (const how of ["Android", "an iPhone"]) for (const [size, keys] of [[[390, 664], 330], [[320, 568], 260], [[360, 640], 300], [[844, 390], 200]] as const) {
  test(`with the keyboard of ${how} open, the output can be read at ${size.join("x")}`, async ({ page }) => {
    await page.addInitScript(() => {
      const seen = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
      (window as any).keyboard = (px: number) => { seen.height = innerHeight - px; seen.dispatchEvent(new Event("resize")); };
      Object.defineProperty(window, "visualViewport", { value: seen });
    });
    for (const scene of ["branch", "conflict"]) {
      await playground(page, size, scene);
      await page.click("#in");
      if (how === "Android") await small(page, [size[0], size[1] - keys]);
      await page.evaluate((px) => (window as any).keyboard(px), how === "Android" ? 0 : keys);
      await page.keyboard.type("git st");
      const free = size[1] - keys;
      const got = () => page.evaluate(() => {
        const log = document.querySelector(".log")!, l = log.getBoundingClientRect(), text = document.createRange();
        text.selectNodeContents(log.lastElementChild!);
        const last = [...text.getClientRects()].at(-1)!, tells = document.querySelector("#tells")!.getBoundingClientRect();
        return { rows: Math.floor(l.height / 21), last: last.top >= l.top && last.bottom <= l.bottom, line: Math.round(tells.bottom), top: Math.round(document.querySelector(".term")!.getBoundingClientRect().top) };
      });
      await expect.poll(async () => { const g = await got(); return g.rows >= 3 && g.last && g.line <= free && g.top >= 0; }, { message: `${scene}: ${JSON.stringify(await got())}`, timeout: 2000 }).toBe(true);
    }
  });
}

test("on a phone on its side, a short answer and the way out of a stopped merge can be seen", async ({ page }) => {
  await playground(page, [844, 390], "branch");
  for (const line of ["pwd", "git branch --show-current", "git merge main"]) {
    await type(page, line);
    expect(await page.locator(".log > :last-child").isVisible(), line).toBe(true);
    expect(await inside(page, ".log > :last-child"), line).toBe(true);
    await page.click('[data-a="sheet"]');
  }
  await page.click('[data-scene="conflict"]');
  expect(await isTall(page)).toBe(false);
  expect(await inside(page, '.banner [data-run="git merge --abort"]')).toBe(true);
  expect((await box(page, "#in")).width).toBeGreaterThan(120);
});

for (const size of [[844, 390], [667, 331], [568, 320]] as const) test(`on its side at ${size.join("x")}, a stopped rebase leaves room to type, also with a wide font`, async ({ page }) => {
  const two = walker(CONFLICTS);
  await small(page, size);
  await two.open(page);
  await page.addStyleTag({ content: ".term * { letter-spacing: 0.4px; }" });
  await two.goTo(page, "continue");
  expect(await isTall(page)).toBe(false);
  expect((await box(page, "#in")).width).toBeGreaterThan(80);
  expect(await inside(page, "#in")).toBe(true);
  expect(await inside(page, '.banner [data-run="git rebase --abort"]')).toBe(true);
});

for (const size of [[390, 664], [766, 374]] as const) test(`a button with the focus is never behind the docked words at ${size.join("x")}`, async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Tab skips buttons in Safari");
  await small(page, size);
  await open(page);
  await goTo(page, "push");
  await showMe(page);
  await page.locator('[data-a="next"]').focus();
  const hidden: string[] = [];
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    const bad = await page.evaluate(() => {
      const el = document.activeElement!;
      if (el === document.body || el.closest("header, .term, .news")) return null;
      const r = el.getBoundingClientRect(), top = document.querySelector("header")!.getBoundingClientRect().bottom, bottom = Math.min(...[".term", ".away .news"].flatMap((s) => document.querySelector(s)?.getBoundingClientRect().top ?? []));
      return r.bottom > top + 8 && r.top < bottom - 8 ? null : `${el.className || el.textContent} at ${Math.round(r.top)}..${Math.round(r.bottom)}, free ${Math.round(top)}..${Math.round(bottom)}`;
    });
    if (bad) hidden.push(bad);
  }
  expect(hidden).toEqual([]);
});

for (const lesson of [FIRST, CONFLICTS]) for (const size of [[320, 568], [750, 340], [667, 331]] as const) test(`${lesson.id} at ${size.join("x")}: Next can be read in the docked words`, async ({ page }) => {
  test.slow();
  const w = walker(lesson), cut: string[] = [];
  await small(page, size);
  await w.open(page);
  for (const [i, s] of lesson.steps.slice(0, -1).entries()) {
    await w.onStep(page, i);
    await showMe(page);
    if (await isTall(page)) await page.click('[data-a="sheet"]'); // the output was shown. Now the card again
    const seen = await page.evaluate(() => {
      const panel = document.querySelector(".away .news");
      if (!panel) return null;
      const b = panel.querySelector('[data-a="next"]')!, words = document.createRange();
      words.selectNodeContents(b);
      return [...words.getClientRects()].every((r) => [r.top + 1, r.bottom - 1].every((y) => [r.left + 1, r.right - 1].every((x) => b.contains(document.elementFromPoint(x, y)))));
    });
    if (seen === false) cut.push(s.id);
    await next(page);
  }
  expect(cut).toEqual([]);
});

test.describe("a finger that is on the page already", () => {
  test.use({ hasTouch: true, contextOptions: { reducedMotion: "no-preference" } });
  test("keeps the page: no glide begins", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    await small(page, SIZES[0]);
    await open(page);
    const cdp = await page.context().newCDPSession(page), touch = (kind: string, ...at: number[]) => cdp.send("Input.dispatchTouchEvent", { type: `touch${kind}` as "touchStart", touchPoints: at.map((y) => ({ x: 300, y })) });
    await page.fill("#in", "gh repo fork lumen-dev/lumen");
    await touch("Start", 400);
    for (const y of [390, 380, 370]) await touch("Move", y);
    await page.evaluate(() => document.querySelector<HTMLFormElement>("form.line")!.requestSubmit());
    for (let i = 0; i < 12; i++) { await touch("Move", 370 - (i % 2)); await page.waitForTimeout(60); }
    expect(await page.evaluate(() => scrollY)).toBeLessThan(60);
    await touch("End");
    await expect(page.locator(".cbody .won")).toHaveCount(1);
  });
});
