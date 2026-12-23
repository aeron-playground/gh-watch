// The small window where you can write any text into a file.
import { expect, test, type Page } from "@playwright/test";
import { STEPS, goTo, nth, onStep, open, out, type } from "./page.ts";

const file = (page: Page) => page.locator("#laptop .doc");
const pen = (page: Page) => page.locator("#laptop [data-edit]");
const area = (page: Page) => page.locator("dialog.edit textarea");
const save = (page: Page) => page.click('dialog.edit [value="save"]');
const cancel = (page: Page) => page.click('dialog.edit [value=""]');
const run = async (page: Page, ...lines: string[]) => { for (const l of lines) await type(page, l); };
async function start(page: Page): Promise<string[]> {
  const errors = await open(page);
  await goTo(page, "branch");
  return errors;
}

test("an edit is saved as a change that git sees", async ({ page }) => {
  const errors = await start(page);
  await pen(page).click();
  await expect(page.getByRole("dialog", { name: "README.md" })).toBeVisible();
  await expect(area(page)).toBeFocused();
  const text = await area(page).inputValue();
  await area(page).fill(text.replace("License: MIT.", "License: ISC.").trimEnd()); // without the last line break
  await save(page);
  await expect(page.locator("dialog.edit")).toBeHidden();
  await expect(file(page).locator(".fresh")).toHaveText("License: ISC.");
  await expect(page.locator("#in")).toBeFocused(); // the next thing is a command
  await type(page, "git diff");
  await expect(out(page)).toContainText("-License: MIT.");
  await expect(out(page)).toContainText("+License: ISC.");
  await expect(out(page)).not.toContainText("No newline at end of file");
  expect(errors).toEqual([]);
});

test("a save without a change does nothing, and Ctrl+Enter saves", async ({ page }) => {
  await start(page);
  const undo = page.locator('[data-a="undo"]');
  const notes = await out(page).locator(".note").count();
  await pen(page).click();
  await save(page);
  await expect(page.locator("dialog.edit")).toBeHidden();
  expect(await out(page).locator(".note").count()).toBe(notes);
  await pen(page).click();
  await area(page).fill("short");
  await area(page).press("Control+Enter");
  await expect(file(page)).toHaveText("short");
  await undo.click();
  await expect(file(page)).toContainText("License: MIT.");
});

test("Escape keeps what you wrote, and there is a way back to the file", async ({ page }) => {
  await start(page);
  await pen(page).click();
  await area(page).fill("my own words\n");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.edit")).toBeHidden();
  await expect(pen(page)).toBeFocused();
  await expect(file(page)).toContainText("License: MIT.");
  await pen(page).click();
  await expect(area(page)).toHaveValue("my own words\n");
  await page.locator("dialog.edit").getByRole("button", { name: "Show the file instead" }).click();
  await expect(area(page)).toHaveValue(/License: MIT/);
  await expect(area(page)).toBeFocused();
  await cancel(page);
  await pen(page).click();
  await expect(area(page)).toHaveValue(/License: MIT/); // the old words are gone now
});

test("words for a file that changed meanwhile do not come back", async ({ page }) => {
  await start(page);
  await pen(page).click();
  await area(page).fill("my own words\n");
  await cancel(page);
  await type(page, "echo more >> README.md");
  await pen(page).click();
  await expect(area(page)).toHaveValue(/License: MIT[^]*more\n$/);
  const gone = page.getByText("The file changed since then, so your old words are gone.");
  await expect(gone).toBeVisible();
  await expect(page.locator("dialog.edit .old button")).toBeHidden();
  await cancel(page);
  await pen(page).click();
  await expect(gone).toBeHidden(); // said once
});

test("saving without a real change does not leave words behind", async ({ page }) => {
  await start(page);
  await pen(page).click();
  await area(page).fill((await area(page).inputValue()).trimEnd()); // only the last line break is gone
  await save(page);
  await pen(page).click();
  await expect(page.locator("dialog.edit .old")).toBeHidden();
});

test("words that were saved, or given up, do not come back after a reload", async ({ page }) => {
  await start(page);
  for (const [text, end] of [["saved words\n", save], ["other words\n", async () => { await page.getByRole("button", { name: "Cancel" }).click(); await pen(page).click(); await page.getByRole("button", { name: "Show the file instead" }).click(); await cancel(page); }]] as const) {
    await pen(page).click();
    await area(page).fill(text);
    await end(page);
    await page.reload();
    await pen(page).click();
    await expect(page.locator("dialog.edit .old")).toBeHidden();
    await expect(area(page)).toHaveValue("saved words\n");
    await cancel(page);
  }
});

test("given-up words are forgotten at once, not when the window closes", async ({ page }) => {
  await start(page);
  await pen(page).click();
  await area(page).fill("not these words\n");
  await cancel(page);
  await pen(page).click();
  await page.getByRole("button", { name: "Show the file instead" }).click();
  await page.reload(); // the window is still open
  await pen(page).click();
  await expect(area(page)).toHaveValue(/License: MIT/);
  await expect(page.locator("dialog.edit .old")).toBeHidden();
});

test("the window works when the browser refuses to keep anything", async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; });
  const errors = await start(page);
  await pen(page).click();
  await area(page).fill("only for now\n");
  await cancel(page);
  await pen(page).click();
  await expect(area(page)).toHaveValue("only for now\n");
  await save(page);
  await expect(file(page)).toHaveText("only for now");
  expect(errors).toEqual([]);
});

test("each file keeps its own words", async ({ page }) => {
  await start(page);
  await pen(page).click();
  await area(page).fill("for the readme");
  await cancel(page);
  await page.locator("#laptop .tabs button", { hasText: "router.js" }).click();
  await pen(page).click();
  await expect(page.getByRole("dialog", { name: "src/router.js" })).toBeVisible();
  await expect(area(page)).not.toHaveValue("for the readme");
});

test("your own words end a conflict, and a reload with the window open keeps it", async ({ page }) => {
  await start(page);
  await run(page, "git switch -c theirs", "echo theirs > docs/setup.md", 'git commit -am "Theirs"', "git switch -c mine main", "echo mine > docs/setup.md", 'git commit -am "Mine"', "git merge theirs");
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
  await pen(page).click();
  await area(page).fill("half done\n");
  await page.reload();
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(3);
  await pen(page).click();
  await expect(area(page)).toHaveValue("half done\n"); // nobody loses words to a reload
  await expect(page.locator("dialog.edit .old")).toBeVisible();
  await page.getByRole("button", { name: "Show the file instead" }).click();
  await expect(area(page)).toHaveValue(/^<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> theirs\n$/);
  await area(page).fill("<b>mine and theirs</b>");
  await save(page);
  await expect(page.locator("#laptop [data-keep]")).toHaveCount(0);
  await expect(file(page)).toHaveText("<b>mine and theirs</b>");
  await run(page, "git add docs/setup.md", "git commit --no-edit");
  await expect(page.locator(".status")).toContainText("nothing changed");
});

test("a new empty file can be opened and filled", async ({ page }) => {
  await start(page);
  await type(page, "touch notes.txt");
  await page.locator("#laptop .tabs button", { hasText: "notes.txt" }).click();
  await pen(page).click();
  await expect(area(page)).toHaveValue("");
  await area(page).fill("one");
  await save(page);
  await expect(file(page)).toHaveText("one");
});

test("5,000 lines stay in the window with the reason, and 400 lines save quickly", async ({ page }) => {
  const errors = await start(page);
  const put = (n: number) => area(page).evaluate((el: HTMLTextAreaElement, n) => { el.value = Array.from({ length: n }, (_, i) => `line ${i} of a long file`).join("\n"); }, n); // typing it in is slow in Chromium itself
  await pen(page).click();
  await put(5000);
  await save(page);
  await expect(page.locator("dialog.edit .no")).toContainText("This simulator keeps files under 400 lines.");
  await expect(area(page)).toHaveValue(/line 4999/);
  await put(400);
  await save(page);
  await expect(page.locator("dialog.edit")).toBeHidden();
  await expect(file(page)).toContainText("line 399 of a long file");
  const took = await page.evaluate(async () => {
    const input = document.querySelector<HTMLInputElement>("#in")!, t = performance.now();
    input.value = "git add README.md";
    input.form!.requestSubmit();
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    return performance.now() - t;
  });
  expect(took).toBeLessThan(500);
  await expect(page.locator("#laptop .chip.st")).toHaveText("README.md");
  await pen(page).click();
  await expect(page.locator("dialog.edit .no")).toBeHidden(); // the old reason is gone
  expect(errors).toEqual([]);
});

for (const [width, height] of [[1280, 720], [390, 844], [844, 390]]) {
  test(`the window fits at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page);
    await pen(page).click();
    for (const el of [page.locator("dialog.edit"), area(page), page.locator('dialog.edit [value="save"]')]) {
      const r = (await el.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(width);
      expect(r.y + r.height).toBeLessThanOrEqual(height);
    }
    expect((await area(page).boundingBox())!.height).toBeGreaterThan(120);
  });
}

test.describe("with motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("opening the window stops a Show me that still types", async ({ page }) => {
    await start(page);
    await page.click('[data-a="show"]');
    await expect(page.locator("#in")).not.toHaveValue("");
    await pen(page).click();
    await expect(area(page)).toBeFocused();
    const before = await out(page).locator(".cmdline").count();
    await page.waitForTimeout(900); // longer than the typing takes
    expect(await out(page).locator(".cmdline").count()).toBe(before);
    await cancel(page);
    await onStep(page, nth("branch"));
    expect(STEPS[nth("branch")].command).toBeTruthy();
  });
});
