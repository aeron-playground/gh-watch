// What the browser tests do with a lesson page, in a learner's words.
import { expect, type Page } from "@playwright/test";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";

export const URL = "/gh-watch/learn/first-contribution/";
export const STEPS = FIRST.steps;
export const nth = (id: string): number => STEPS.findIndex((s) => s.id === id);

// Opens the lesson, and collects every error the page reports.
export async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.stack ?? e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(URL);
  await ready(page).catch((e: Error) => { throw new Error(`The app did not start. ${errors.join("\n") || e.message}`); });
  return errors;
}
export const ready = (page: Page) => expect(page.locator("#learn")).toHaveAttribute("data-ready", "");

export async function type(page: Page, line: string): Promise<void> {
  await page.fill("#in", line);
  await page.press("#in", "Enter");
}
export const title = (page: Page) => page.locator(".cbody h1");
export const won = (page: Page) => page.locator(".cbody .won");
export const out = (page: Page) => page.locator(".log");
export const onStep = (page: Page, i: number, timeout = 8000) => expect(page.locator(".meta")).toContainText(`Step ${i + 1} of ${STEPS.length}`, { timeout });

// An empty Enter goes on to step i. Right after a win the page ignores it for a moment, so press again.
export const enterTo = (page: Page, i: number) => expect(async () => {
  await page.press("#in", "Enter");
  await onStep(page, i, 600);
}).toPass({ timeout: 8000 });

export async function showMe(page: Page): Promise<void> {
  await page.click('[data-a="show"]');
  await expect(won(page)).toBeVisible();
}
export const next = (page: Page) => page.click('[data-a="next"]');

// Walks to a step by its chapter button and Show me.
export async function goTo(page: Page, id: string): Promise<void> {
  const to = nth(id), chapter = STEPS[to].chapter;
  await page.click(`[data-ch="${chapter}"]`);
  for (let i = STEPS.findIndex((s) => s.chapter === chapter); i < to; i++) {
    await onStep(page, i);
    await showMe(page);
    await next(page);
  }
  await onStep(page, to);
}
