// What the browser tests do with a lesson page, in a learner's words.
import { expect, type Locator, type Page } from "@playwright/test";
import type { Lesson } from "../src/learn/lesson.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";

export const ready = (page: Page) => expect(page.locator("#learn")).toHaveAttribute("data-ready", "");

export async function type(page: Page, line: string): Promise<void> {
  await page.fill("#in", line);
  await page.press("#in", "Enter");
}
export const title = (page: Page) => page.locator(".cbody h1");
export const won = (page: Page) => page.locator(".cbody .won");
export const out = (page: Page) => page.locator(".log");


export async function showMe(page: Page): Promise<void> {
  await page.click('[data-a="show"]');
  await expect(won(page)).toBeVisible();
}
export const next = (page: Page) => page.click('[data-a="next"]');

// How high the words of a control are, without the space around them. One line is less than 26 px.
export const words = (l: Locator) => l.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().height; });

// Something on the board, and where it can go.
export const thing = (page: Page, what: string) => page.locator(`[data-drag="${what}"]`);
export function spot(page: Page, onto: string): Locator {
  const [, kind, name] = /^(\w+):?(.*)$/.exec(onto)!;
  if (kind === "place") return page.locator(`#${name}`);
  return kind === "label" ? page.locator(`#laptop .tag[data-name="${name}"]`) : page.locator(`[data-drop="${kind}"]`);
}
export const middle = async (l: Locator) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
export async function pick(page: Page, what: string, to: Locator): Promise<void> {
  const a = await middle(thing(page, what)), b = await middle(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 12, a.y + 4);
  await page.mouse.move(b.x, b.y, { steps: 4 });
}

// Presses Tab until the wanted element has the focus.
export async function tabTo(page: Page, sel: string, key = "Tab"): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (await page.evaluate((s) => !!document.activeElement?.matches(s), sel)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`Tab never reached ${sel}`);
}

// Safari does not know this setting for Android's keyboard, and says so.
const SKIPPED = /^Viewport argument key "interactive-widget" not recognized/;

// The helpers that need to know the lesson.
export function walker(lesson: Lesson) {
  const URL = `/gh-watch/learn/${lesson.id}/`, STEPS = lesson.steps;
  const nth = (id: string): number => STEPS.findIndex((s) => s.id === id);
  // Opens the lesson, and collects every error the page reports.
  async function open(page: Page, how?: Parameters<Page["goto"]>[1]): Promise<string[]> {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.stack ?? e.message));
    page.on("console", (m) => { if (m.type() === "error" && !SKIPPED.test(m.text())) errors.push(m.text()); });
    await page.goto(URL, how);
    await ready(page).catch((e: Error) => { throw new Error(`The app did not start. ${errors.join("\n") || e.message}`); });
    return errors;
  }
  const onStep = (page: Page, i: number, timeout = 8000) => expect(page.locator(".meta")).toContainText(`Step ${i + 1} of ${STEPS.length}`, { timeout });
  // An empty Enter goes on to step i. Right after a win the page ignores it for a moment, so press again.
  const enterTo = (page: Page, i: number) => expect(async () => {
    await page.press("#in", "Enter");
    await onStep(page, i, 600);
  }).toPass({ timeout: 8000 });
  // Walks to a step by its chapter button and Show me.
  async function goTo(page: Page, id: string): Promise<void> {
    const to = nth(id), chapter = STEPS[to].chapter;
    await page.click(`[data-ch="${chapter}"]`);
    for (let i = STEPS.findIndex((s) => s.chapter === chapter); i < to; i++) {
      await onStep(page, i);
      await showMe(page);
      await next(page);
    }
    await onStep(page, to);
  }
  return { URL, STEPS, nth, open, onStep, enterTo, goTo };
}
export const { URL, STEPS, nth, open, onStep, enterTo, goTo } = walker(FIRST); // most tests use lesson 1
