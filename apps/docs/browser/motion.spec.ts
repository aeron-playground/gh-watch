import { expect, test, type Page } from "@playwright/test";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { SCENES } from "../src/learn/scenes.ts";
import { STEPS, goTo, next, onStep, open, out, showMe, type, walker, won } from "./page.ts";

test.use({ contextOptions: { reducedMotion: "no-preference" } });
const label = (page: Page) => page.locator(".line label");

test("commands typed during an animation all run at once and in order", async ({ page }) => {
  const errors = await open(page);
  const lines = ["gh repo fork lumen-dev/lumen", "git clone https://github.com/you/lumen.git", "cd lumen", "git switch -c fix-typo", "git status"];
  for (const line of lines) await type(page, line);
  await expect(out(page).locator(".cmdline")).toHaveText(lines.map((l) => new RegExp(`\\$ ${l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`)));
  await expect(label(page)).toHaveText("~/lumen (fix-typo) $");
  expect(errors).toEqual([]);
});

test("the true state is there at once, before the motion ends", async ({ page }) => {
  await open(page);
  const now = await page.evaluate(() => { // one task: no frame can pass in between
    const input = document.querySelector<HTMLInputElement>("#in")!;
    input.value = "gh repo fork lumen-dev/lumen";
    input.form!.requestSubmit();
    return { commits: document.querySelectorAll("#fork .commit").length, won: !!document.querySelector(".cbody .won"), moving: document.getAnimations().length };
  });
  expect(now.commits).toBe(3);
  expect(now.won).toBe(true);
  expect(now.moving).toBeGreaterThan(0);
});

test("Enter twice runs a command once, and does not skip what happened", async ({ page }) => {
  await open(page);
  await page.fill("#in", "gh repo fork lumen-dev/lumen");
  await page.evaluate(() => { const f = document.querySelector<HTMLInputElement>("#in")!.form!; f.requestSubmit(); f.requestSubmit(); });
  await expect(won(page)).toBeVisible();
  await expect(out(page).locator(".cmdline")).toHaveCount(1);
  await onStep(page, 0);
});

test("Enter twice does not skip what happened on a slow computer either", async ({ page }) => {
  await open(page);
  await page.fill("#in", "gh repo fork lumen-dev/lumen");
  const slow = await page.evaluate(() => {
    const html = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML")!, f = document.querySelector<HTMLInputElement>("#in")!.form!;
    let waited = 0;
    Object.defineProperty(Element.prototype, "innerHTML", { ...html, set(this: Element, text: string) {
      if (!waited && this.closest(".coach")) for (const from = performance.now(); waited < 600;) waited = performance.now() - from; // drawing the card takes long
      html.set!.call(this, text);
    } });
    f.requestSubmit();
    f.requestSubmit();
    Object.defineProperty(Element.prototype, "innerHTML", html);
    return waited;
  });
  expect(slow).toBeGreaterThanOrEqual(600);
  await expect(won(page)).toBeVisible();
  await onStep(page, 0);
});

// Presses Show me, and another button as soon as the first letter is there. In the page, so it is never too late.
const whileTyping = (page: Page, press: string) => page.evaluate(async (press) => {
  const button = (sel: string) => document.querySelector<HTMLElement>(sel)!, input = document.querySelector<HTMLInputElement>("#in")!;
  button('[data-a="show"]').click();
  while (!input.value) await new Promise(requestAnimationFrame);
  button(press).click();
}, press);

test("typing while Show me types keeps your text, and the command still runs once", async ({ page }) => {
  await open(page);
  await page.click('[data-a="show"]');
  await page.keyboard.type("ls");
  await expect(won(page)).toBeVisible();
  await expect(page.locator("#in")).toHaveValue("ls");
  await expect(out(page).locator(".cmdline")).toHaveCount(1);
});

test("pressing Show me twice runs the step once", async ({ page }) => {
  await open(page);
  await page.dblclick('[data-a="show"]');
  await expect(won(page)).toBeVisible();
  await page.waitForTimeout(900);
  await expect(out(page).locator(".cmdline")).toHaveCount(1);
  await next(page);
  await whileTyping(page, '[data-a="show"]');
  await expect(won(page)).toBeVisible();
  await page.waitForTimeout(900);
  await expect(out(page).locator(".cmdline")).toHaveCount(2);
});

test("a double click on Next goes on by one step, and does not press anything there", async ({ page }) => {
  await open(page);
  for (let i = 0; i < 4; i++) {
    await onStep(page, i);
    await showMe(page);
    await page.dblclick('[data-a="next"]');
  }
  await page.waitForTimeout(900);
  await onStep(page, 4);
  await expect(out(page).locator(".cmdline")).toHaveCount(4);
});

for (const [name, press] of [["a chapter button", '[data-ch="2"]'], ["Restart this step", '.cbody [data-a="restart"]']]) {
  test(`${name} stops a Show me that still types`, async ({ page }) => {
    await open(page);
    await whileTyping(page, press);
    await page.waitForTimeout(1200);
    await expect(out(page).locator(".cmdline")).toHaveCount(0);
    await expect(page.locator("#in")).toHaveValue("");
    await expect(won(page)).toHaveCount(0);
  });
}

test("a rebase glides: the copies start at the old commits", async ({ page }) => {
  await open(page);
  await goTo(page, "rebase");
  const moved = await page.evaluate(() => { // one task: no frame can pass in between
    const at = (el: Element) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; };
    const mine = [...document.querySelectorAll<HTMLElement>("#laptop .commit.you")], ids = mine.map((el) => el.dataset.id), old = mine.map(at);
    const input = document.querySelector<HTMLInputElement>("#in")!;
    input.value = "git rebase upstream/main";
    input.form!.requestSubmit();
    const fresh = () => [...document.querySelectorAll<HTMLElement>("#laptop .commit.you")].filter((el) => !ids.includes(el.dataset.id));
    return { ids, old, start: fresh().map(at) };
  });
  expect(moved.start).toHaveLength(2);
  for (const i of [0, 1]) {
    expect(Math.abs(moved.start[i][0] - moved.old[i][0])).toBeLessThan(3);
    const copy = page.locator("#laptop .commit.you").nth(2 + i);
    await expect.poll(async () => Math.round((await copy.boundingBox())!.x)).toBeGreaterThan(moved.start[i][0] + 100);
  }
});

test("a commit that flies to another place lands on its own dot", async ({ page }) => {
  await open(page);
  await expect(page.locator(".arrow")).toBeAttached(); // the shows are here
  const off = await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>("#in")!;
    input.value = "gh repo fork lumen-dev/lumen";
    input.form!.requestSubmit();
    const middle = (el: Element) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const flying = [...document.querySelectorAll(".fly")];
    for (const el of [...flying, ...document.querySelectorAll("#fork, #fork .commit")]) for (const a of el.getAnimations()) { a.pause(); a.currentTime = Number(a.effect!.getComputedTiming().endTime); }
    const dots = [...document.querySelectorAll("#fork .commit")].map(middle);
    return flying.map(middle).map(([x, y], i) => Math.round(Math.hypot(x - dots[i][0], y - dots[i][1])));
  });
  expect(off).toEqual([0, 0, 0]);
});

test("a whole lesson with motion leaves nothing behind and then sleeps", async ({ page }) => {
  test.slow();
  await page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    (window as any).asked = 0;
    window.requestAnimationFrame = (f) => { (window as any).asked++; return ask(f); };
  });
  const errors = await open(page);
  for (let i = 0; i < STEPS.length; i++) {
    await onStep(page, i);
    await showMe(page);
    if (i < STEPS.length - 1) await next(page);
  }
  await expect(won(page)).toContainText("You did it");
  await page.waitForTimeout(3000);
  await expect(page.locator(".fly, .ripple, .bit, .flash")).toHaveCount(0);
  const before = await page.evaluate(() => (window as any).asked);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as any).asked)).toBe(before);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
  expect(errors).toEqual([]);
});

test("a refused push shakes the fork, and the commits fall back", async ({ page }) => {
  await open(page);
  await goTo(page, "rejected");
  await page.fill("#in", "git push");
  await page.press("#in", "Enter");
  await expect(page.locator(".fly").first()).toBeAttached();
  await expect(page.locator(".fly")).toHaveCount(0);
});

test("a solved conflict closes, and nothing stays behind", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  for (const line of ["git switch -c theirs", "echo theirs > docs/setup.md", 'git commit -am "Theirs"', "git switch -c mine main", "echo mine > docs/setup.md", 'git commit -am "Mine"', "git merge theirs"]) await type(page, line);
  await page.locator('#laptop [data-keep="0:mine"]').click();
  await expect(page.locator(".shut")).toBeAttached();
  await expect(page.locator("#laptop .doc")).toHaveText("mine"); // the result is there at once
  await expect(page.locator(".shut")).toHaveCount(0);
});

test("an arrow shows where to drag, and goes away when you start", async ({ page }) => {
  await open(page);
  const arrow = page.locator(".arrow");
  await expect(arrow).toBeVisible();
  await showMe(page);
  await expect(arrow).toBeHidden();
});

test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("nothing moves", async ({ page }) => {
    await open(page);
    await goTo(page, "rebase");
    const moving = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>("#in")!;
      input.value = "git rebase upstream/main";
      input.form!.requestSubmit();
      return document.getAnimations().length;
    });
    expect(moving).toBe(0);
    expect(await page.locator(".fly, .ripple").count()).toBe(0);
  });
});

// Does the same clicks up to three times, and names the ones that were slow in every round. A busy computer makes single clicks slow by chance.
async function slowIn3(round: (time: (name: string, act: () => Promise<void>) => Promise<void>) => Promise<void>, page: Page): Promise<Record<string, number>> {
  const best: Record<string, number> = {}, slow = () => Object.fromEntries(Object.entries(best).filter(([, ms]) => ms > 100));
  await page.addInitScript(() => { (window as any).slow = []; new PerformanceObserver((l) => (window as any).slow.push(...l.getEntries().map((e) => e.duration))).observe({ type: "longtask" }); });
  for (let k = 0; k < 3 && (!k || Object.keys(slow()).length); k++) await round(async (name, act) => {
    await page.evaluate(() => { (window as any).slow = []; });
    await act();
    best[name] = Math.min(best[name] ?? Infinity, await page.evaluate(() => Math.max(0, ...(window as any).slow)));
  });
  return slow();
}
test.describe("no click makes the page hang: each task stays under 100 ms", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "only Chromium reports long tasks");
  for (const lesson of [FIRST, CONFLICTS]) test(lesson.id, async ({ page }) => {
    test.slow();
    const { STEPS, open, onStep } = walker(lesson);
    expect(await slowIn3(async (time) => {
      await open(page);
      for (const [i, s] of STEPS.entries()) {
        if (s.chapter !== STEPS[i - 1]?.chapter) await page.click(`[data-ch="${s.chapter}"]`);
        await onStep(page, i);
        await time(s.id, () => showMe(page));
        if (STEPS[i + 1]?.chapter === s.chapter) await next(page);
      }
    }, page)).toEqual({});
  });
  test("the starts of the playground", async ({ page }) => {
    const { open } = walker(SCENES[1]);
    expect(await slowIn3(async (time) => {
      await open(page);
      for (const { scene } of [...SCENES.slice(2), ...SCENES.slice(0, 2)]) { // the open one comes last
        await time(scene!, async () => {
          await page.click(`[data-scene="${scene}"]`);
          await expect(page.locator(`[data-scene="${scene}"]`)).toHaveAttribute("aria-pressed", "true");
          await page.waitForTimeout(600); // the graphs glide for 420 ms
        });
      }
    }, page)).toEqual({});
  });
});
