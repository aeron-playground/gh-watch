// The lessons for people who see little, who use only a keyboard, or who listen to the page.
import { expect, test, type Page } from "@playwright/test";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { named } from "../src/learn/runner.ts";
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

for (const path of ["", "learn/", "guide/", "learn/git/", "learn/git/branches/", "learn/git/three-places/", "learn/git/add/"]) test(`/${path}: all text is dark enough`, async ({ page }) => {
  const answer = await page.goto(`/gh-watch/${path}`);
  expect(answer!.ok()).toBe(true);
  expect(await faint(page)).toEqual([]);
});

// Waits until no label moved for ten frames.
const still = (page: Page): Promise<void> => page.evaluate(async () => {
  for (let same = 0, was = ""; same < 10;) {
    await new Promise(requestAnimationFrame);
    const is = [...document.querySelectorAll(".tag")].map((el) => { const r = el.getBoundingClientRect(); return `${r.x} ${r.y} ${r.width}`; }).join();
    same = is === was ? same + 1 : 0;
    was = is;
  }
});

// 1280x748 and a phone, both at 200 % zoom. And a phone where only the text is larger, as its font setting does it.
for (const [width, height, text] of [[640, 374, 1], [956, 440, 1], [195, 332, 1], [390, 664, 1.3], [390, 664, 1.5]] as const) {
  test(`nothing is cut off or out of reach at ${width}x${height}, text x${text}`, async ({ page }) => {
    const wide = () => page.setViewportSize({ width: 1532, height: 748 }), small = () => page.setViewportSize({ width, height });
    const bad: Record<string, string[]> = {}, two = walker(CONFLICTS), one = walker(FIRST);
    const look = async () => {
      await small();
      await page.evaluate((times) => {
        const all = [...document.querySelectorAll<HTMLElement>("body *")].map((el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const);
        if (times > 1) for (const [el, size] of all) el.style.fontSize = `${size * times}px`; // every text here is in px, so a larger root font would change nothing
        for (const el of document.querySelectorAll<HTMLElement>(".commit span")) el.style.lineHeight = "1.35"; // some computers have a font with taller lines
      }, text);
      await still(page); // the page measures its labels again
      const all = await cutOff(page);
      await page.evaluate(() => { for (const el of document.querySelectorAll<HTMLElement>("body *")) el.style.fontSize = el.style.lineHeight = ""; });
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

for (const [width, height] of [[195, 332], [180, 320], [206, 366], [240, 480], [568, 320]] as const) test(`Next can be read and pressed after a step at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  for (const lesson of [FIRST, CONFLICTS]) {
    const w = walker(lesson);
    await w.open(page);
    await type(page, named(lesson.steps[0].command!, "quick-start"));
    await expect(page.locator(".away .news .won")).toBeVisible();
    await page.waitForTimeout(500); // it slides in
    const cut = await page.locator(".news [data-a=next]").evaluate((el) => {
      const r = el.getBoundingClientRect(), box = el.closest(".news")!.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { left: r.left < 0, right: r.right > innerWidth, above: r.top < box.top, words: el.scrollWidth > el.clientWidth + 1, covered: !el.contains(top) };
    });
    expect(cut, lesson.id).toEqual({ left: false, right: false, above: false, words: false, covered: false });
    const words = await page.locator(".news .won p").evaluate((el) => el.getBoundingClientRect().width);
    expect(words, "the words are not squeezed").toBeGreaterThan(Math.min(150, width * 0.65));
    await page.click(".news [data-a=next]");
    await w.onStep(page, 1);
  }
});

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

// Presses every button that is on the page, once, with Enter. Gives the presses after which the focus was nowhere.
async function pressAll(page: Page, most: number): Promise<{ lost: string[]; pressed: number }> {
  const lost: string[] = [], done = new Set<string>();
  while (done.size < most) {
    const key = await page.evaluate((seen) => {
      const name = (el: HTMLElement) => `${Object.entries(el.dataset).filter(([k]) => /^(a|ch|cmd|run|file|keep|edit|drag|scene|who|act|people)$/.test(k)).join()} ${(el.getAttribute("aria-label") ?? el.textContent!).trim().slice(0, 40)}`;
      const el = [...document.querySelectorAll<HTMLElement>("main button:not(:disabled, [aria-disabled=true]), main [role=button]")].find((x) => x.checkVisibility({ visibilityProperty: true }) && !seen.includes(name(x)));
      el?.focus({ preventScroll: true });
      return el && name(el);
    }, [...done]);
    if (!key) break;
    done.add(key);
    await page.keyboard.press("Enter");
    const where = () => page.evaluate(() => { const el = document.activeElement; return !el || el === document.body ? "nowhere" : el.matches("dialog, dialog *") ? "dialog" : el.matches(".menu *") ? "menu" : "page"; });
    if (["dialog", "menu"].includes(await where())) await page.keyboard.press("Escape");
    await page.waitForTimeout(30);
    if ((await where()) === "nowhere") lost.push(key);
  }
  return { lost, pressed: done.size };
}
for (const hasTouch of [false, true]) test.describe(hasTouch ? "with fingers" : "with a mouse", () => {
  test.use({ hasTouch, viewport: hasTouch ? { width: 390, height: 664 } : { width: 1532, height: 748 }, contextOptions: { reducedMotion: "reduce" } });

  for (const [lesson, id] of [[FIRST, "fork"], [FIRST, "commit"], [CONFLICTS, "choose"]] as const) test(`the focus is never lost: ${lesson.id}, from ${id}`, async ({ page }) => {
    test.slow();
    const w = walker(lesson);
    await w.open(page);
    if (lesson.steps[0].id !== id) await w.goTo(page, id);
    const { lost, pressed } = await pressAll(page, 60);
    expect(pressed).toBeGreaterThan(20);
    expect(lost).toEqual([]);
  });

  test("the focus is never lost: the playground", async ({ page }) => {
    test.slow();
    await playground(page);
    const { lost, pressed } = await pressAll(page, 70);
    expect(pressed).toBeGreaterThan(40);
    expect(lost).toEqual([]);
  });
});

for (const hasTouch of [false, true]) test.describe(hasTouch ? "after a choice, with fingers" : "after a choice, with a mouse", () => {
  test.use({ hasTouch, viewport: hasTouch ? { width: 390, height: 664 } : { width: 1532, height: 748 }, contextOptions: { reducedMotion: "reduce" } });
  const home = (page: Page) => expect(hasTouch ? page.locator("h1").first() : page.locator("#in")).toBeFocused(); // on a phone the input would open the keyboard

  test("the focus comes home after Save and after a menu choice", async ({ page }) => {
    await playground(page);
    await page.click('[data-scene="branch"]');
    for (const save of [(p: Page) => p.click('dialog.edit [value="save"]'), (p: Page) => p.keyboard.press("Control+Enter")]) {
      await page.click("#laptop .pen");
      await page.locator("dialog.edit textarea").press("a");
      await save(page);
      await expect(page.locator("dialog.edit")).toBeHidden();
      await home(page);
    }
    await page.locator("#laptop .tag").first().focus();
    await page.keyboard.press("Enter");
    await page.locator(".menu button").first().press("Enter");
    await expect(page.locator(".menu")).toHaveCount(0);
    await home(page);
  });

  test("Enter goes on after Show me", async ({ page }) => {
    const w = walker(FIRST);
    await w.open(page);
    await showMe(page);
    await page.waitForTimeout(450); // a double Enter is ignored for a moment
    await page.keyboard.press("Enter");
    await w.onStep(page, 1);
  });
});

test("a won step is said once, with its words, and the terminal's text is not said again", async ({ page }) => {
  await walker(FIRST).open(page);
  await page.evaluate(() => {
    const all: string[] = ((window as any).heard = []);
    new MutationObserver(() => all.push(document.querySelector(".said")!.textContent!)).observe(document.querySelector(".said")!, { childList: true, characterData: true, subtree: true });
  });
  await type(page, FIRST.steps[0].command!);
  await expect(page.locator(".cbody .won")).toBeVisible();
  const [heading, words] = await Promise.all([page.locator(".won b").innerText(), page.locator(".won p").innerText()]);
  await page.waitForTimeout(300);
  const heard: string[] = await page.evaluate(() => (window as any).heard);
  expect(heard).toHaveLength(1);
  expect(heard[0].replace(/\s+/g, " ")).toContain(`${heading}. ${words.replace(/\s+/g, " ")}`);
  expect(heard[0]).not.toContain("$");
  expect(await page.locator('[role="log"]').count()).toBe(1);
});

test("the playground by keyboard only", async ({ page }) => {
  await playground(page);
  const press = async (sel: string, key = "Enter") => { await page.locator(sel).first().focus(); await page.keyboard.press(key); };
  await press('[data-scene="pr"]');
  await expect(page.locator("#original .st")).toHaveText("Open");
  const before = await page.locator("#original .commit").count(), jonas = page.getByRole("group", { name: /^Jonas/ }).getByRole("button"), mira = page.getByRole("group", { name: /^Mira/ });
  await jonas.first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#original .commit")).toHaveCount(before + 1);
  await mira.getByRole("button", { name: "Merge", exact: true }).focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#original .st")).toHaveText("Merged");
  await page.locator("#in").focus();
  await page.keyboard.type("git fetch upstream");
  await page.keyboard.press("Enter");
  await expect(page.locator(".log")).toContainText("upstream/main");
  await press('[data-a="undo"]');
  await press('[data-a="undo"]');
  await expect(page.locator("#original .st")).toHaveText("Open");
});

test("arrow keys stay in the graph you are in, and the graph scrolls with them", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await playground(page);
  for (let i = 0; i < 6; i++) await type(page, `git commit --allow-empty -m "Commit ${i}"`);
  const scroll = page.locator("#laptop .gscroll");
  expect(await scroll.evaluate((el) => el.scrollWidth - el.clientWidth), "the graph is wider than its place").toBeGreaterThan(100);
  await page.locator('#laptop .ginner button[tabindex="0"]').focus();
  for (const [key, side] of [["Home", "left"], ["End", "right"], ["ArrowLeft", ""], ["ArrowLeft", ""], ["ArrowLeft", ""]]) {
    await page.keyboard.press(key);
    const at = () => page.evaluate(() => { const el = document.activeElement!, r = el.getBoundingClientRect(), p = el.closest(".gscroll")?.getBoundingClientRect(); return p && { lane: el.closest(".lane")!.id, room: Math.min(r.left - p.left, p.right - r.right) }; });
    expect((await at())?.lane, key).toBe("laptop");
    await expect.poll(async () => (await at())?.room, { message: `${key} ${side}` }).toBeGreaterThanOrEqual(-1); // a browser may scroll a moment after the focus
  }
});
