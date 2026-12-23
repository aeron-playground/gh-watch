import { expect, test } from "@playwright/test";
import { STEPS, enterTo, goTo, nth, onStep, open, out, showMe, ready, title, type, won, next } from "./page.ts";

const command = (i: number, branch = "fix-typo") => STEPS[i].command?.replaceAll("{branch}", branch);

test("lesson 1 by typing", async ({ page }) => {
  test.slow();
  const errors = await open(page);
  expect(await page.evaluate(() => [innerWidth, innerHeight])).toEqual([1532, 748]); // a device profile can change it
  for (let i = 0; i < STEPS.length; i++) {
    await onStep(page, i);
    await expect(title(page)).toHaveText(STEPS[i].title);
    if (STEPS[i].edit) await page.click('.doc [data-a="fix"]');
    const line = command(i);
    if (line) await type(page, line);
    await expect(won(page)).toBeVisible();
    if (i < STEPS.length - 1) await enterTo(page, i + 1);
  }
  await expect(won(page)).toContainText("You did it");
  await expect(page.locator(".known li")).not.toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Show me alone finishes the lesson", async ({ page }) => {
  test.slow();
  const errors = await open(page);
  for (let i = 0; i < STEPS.length; i++) {
    await onStep(page, i);
    await showMe(page);
    if (i < STEPS.length - 1) await next(page);
  }
  await expect(won(page)).toContainText("You did it");
  expect(errors).toEqual([]);
});

test("a wrong command shows git's error and a hint, and the hint's command fills the input", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  await type(page, "git switch nowhere");
  await expect(out(page).locator(".err").last()).toContainText("fatal: invalid reference: nowhere");
  const button = out(page).locator(".hint button").last();
  const text = await button.textContent();
  await button.click();
  await expect(page.locator("#in")).toHaveValue(text!);
  await expect(page.locator("#in")).toBeFocused();
});

test("off the path, the coach says so and Restart this step goes back", async ({ page }) => {
  await open(page);
  await goTo(page, "upstream");
  await type(page, "cd ~");
  await expect(page.locator(".off")).toContainText("You left the project folder.");
  await expect(page.locator(".line label")).toHaveText("~ $");
  await page.click('.off [data-a="restart"]');
  await expect(page.locator(".off")).toHaveCount(0);
  await expect(page.locator(".line label")).toHaveText("~/lumen (main) $");
  await showMe(page);
});

test("git commit without a message puts the command in the input, the cursor between the quotes", async ({ page }) => {
  await open(page);
  await goTo(page, "commit");
  await type(page, "git commit");
  await expect(page.locator("#in")).toHaveValue('git commit -m ""');
  await page.keyboard.type("Fix it");
  await expect(page.locator("#in")).toHaveValue('git commit -m "Fix it"');
  await page.keyboard.press("Enter");
  await expect(won(page)).toBeVisible();
});

test("the learner's branch name shows up in the texts", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  await type(page, "git switch -c my-fix");
  await expect(won(page)).toContainText("on my-fix");
  await next(page);
  for (const id of ["typo", "look", "stage", "commit"]) {
    await onStep(page, nth(id));
    await showMe(page);
    await next(page);
  }
  await expect(page.locator(".cmd code")).toHaveText("git push -u origin my-fix");
  await expect(page.locator("#laptop .tag.head")).toHaveText("HEADmy-fix");
});

test("a paste of three lines runs all three in order", async ({ page }) => {
  await open(page);
  await page.focus("#in");
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "$ gh repo fork lumen-dev/lumen\n\ngit clone https://github.com/you/lumen.git\r\ncd lumen\n");
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: data }); // Firefox ignores it in new ClipboardEvent
    document.querySelector("#in")!.dispatchEvent(paste);
  });
  await expect(page.locator(".line label")).toHaveText("~/lumen (main) $");
  await expect(out(page).locator(".cmdline")).toHaveText(["~ $ gh repo fork lumen-dev/lumen", "~ $ git clone https://github.com/you/lumen.git", "~ $ cd lumen"]);
});

test("Tab takes the grey text, finishes words and lists choices", async ({ page }) => {
  await open(page);
  await goTo(page, "branch");
  const input = page.locator("#in");
  await page.click(".term .log");
  await page.keyboard.type("git switch -c f");
  await expect(page.locator(".sug")).toContainText("git switch -c fix-typo");
  await page.keyboard.press("Tab");
  await expect(input).toHaveValue("git switch -c fix-typo");
  await input.fill("");
  await page.keyboard.type("git sw");
  await page.keyboard.press("Tab"); // the step's command is the grey text here too
  await expect(input).toHaveValue("git switch -c fix-typo");
  await input.fill("");
  await page.keyboard.type("git merge or");
  await page.keyboard.press("Tab");
  await expect(input).toHaveValue("git merge origin/main ");
  await input.fill("");
  await page.keyboard.type("git re");
  await page.keyboard.press("Tab");
  await expect(out(page)).toContainText("rebase");
  await expect(out(page)).toContainText("restore");
  await expect(input).toHaveValue("git re");
  await expect(input).toBeFocused();
});

test("a chapter button starts that chapter with the steps before it done", async ({ page }) => {
  await open(page);
  await page.click('[data-ch="3"]');
  await onStep(page, nth("review"));
  await expect(page.locator("#original .pr")).toContainText("Mira Chen: Nice!");
  await expect(page.locator("#fork .tag")).toHaveCount(2);
  await showMe(page);
});

test("two failed commands bring one gentle line that points at Show me", async ({ page }) => {
  await open(page);
  const nudge = out(page).getByText("Press Show me", { exact: false });
  await type(page, "git status");
  await expect(nudge).toHaveCount(0);
  await type(page, "git log");
  await expect(nudge).toHaveCount(1);
  await type(page, "git log");
  await type(page, "git log");
  await expect(nudge).toHaveCount(1);
});

test("typing anywhere goes to the terminal, and the arrows walk the history", async ({ page }) => {
  await open(page);
  await page.click(".board");
  await page.keyboard.type("ls");
  await page.keyboard.press("Enter");
  await type(page, "pwd");
  await page.keyboard.type("draft");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#in")).toHaveValue("pwd");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#in")).toHaveValue("ls");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#in")).toHaveValue("draft");
});

test("Undo takes back the last change, and is off when there is nothing to undo", async ({ page }) => {
  await open(page);
  const undo = page.locator('[data-a="undo"]');
  await expect(undo).toBeDisabled();
  await showMe(page);
  await expect(page.locator("#fork .commit")).toHaveCount(3);
  await undo.click();
  await expect(page.locator("#fork")).toContainText("Your fork goes here");
  await expect(won(page)).toHaveCount(0);
  await expect(undo).toBeDisabled();
});

test("the Learn page leads into the lesson, and the lesson leads back", async ({ page }) => {
  await page.goto("/gh-watch/learn/");
  await page.getByRole("link", { name: "Start lesson 1" }).click();
  await ready(page);
  await onStep(page, 0);
  await page.getByRole("link", { name: "Learn git" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Learn git by doing it");
});

test("a screen reader hears that you left the path, and that you are back", async ({ page }) => {
  await open(page);
  await goTo(page, "upstream");
  const said = page.locator(".said");
  await expect(said).toHaveText(/^Step 4: [^.]+\.$/);
  await type(page, "cd ~");
  await expect(said).toContainText("You left the project folder.");
  await type(page, "cd lumen");
  await expect(said).toHaveText(/^Step 4: [^.]+\.$/);
});

test("the page says that it is a simulator, at every width", async ({ page }) => {
  await open(page);
  await type(page, "ls"); // the first note is gone after this
  for (const width of [1532, 1100, 800, 390]) {
    await page.setViewportSize({ width, height: 748 });
    const name = page.locator(".th h2");
    await expect(name).toHaveText("Git simulator");
    await expect(name).toBeVisible();
    expect((await page.locator(".th").boundingBox())!.height).toBeLessThan(45); // one line
  }
});

test("Enter goes on when the focus is nowhere, as after a click on the empty board", async ({ page }) => {
  const nowhere = () => page.evaluate(() => (document.activeElement as HTMLElement).blur()); // Safari does this for every clicked button
  await open(page);
  await showMe(page);
  await nowhere();
  await page.waitForTimeout(700);
  await page.keyboard.press("Enter");
  await onStep(page, 1);
  await expect(page.locator("#in")).toBeFocused();
  await showMe(page);
  await page.click('[data-a="over"]');
  await nowhere();
  await page.waitForTimeout(700);
  await page.keyboard.press("Enter"); // a question is open, so nothing behind it moves
  await page.locator('.ask [value="no"]').click();
  await onStep(page, 1);
});

test("the end of lesson 1 leads to lesson 2", async ({ page }) => {
  await open(page);
  await goTo(page, "cleanup");
  await showMe(page);
  await expect(won(page)).toContainText("You did it");
  await page.getByRole("link", { name: "Lesson 2: Fix a conflict" }).click();
  await ready(page);
  await expect(title(page)).toHaveText("Open your pull request");
});
