// A small window to write any text into a file.
import type { Result } from "@gh-watch/git-sim/start";
import { build } from "./dom.ts";

export interface Edit { open(path: string, text: string): void }
// save: changes the file. saved: the window closed, and the file has the new text.
interface Page { save(path: string, text: string): Result; saved(): void }

export function createEdit(root: HTMLElement, page: Page): Edit {
  const box = build(`<dialog class="ask edit" aria-labelledby="edit"><form method="dialog"><h2 id="edit"></h2><p class="old">You wrote this before and did not save it. <button type="button">Show the file instead</button></p>` +
    `<textarea aria-labelledby="edit" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea><p class="no" role="alert"></p><div><button value="save">Save</button><button value="">Cancel</button></div></form></dialog>`) as HTMLDialogElement;
  const title = box.querySelector("h2")!, area = box.querySelector("textarea")!, old = box.querySelector<HTMLElement>(".old")!, no = box.querySelector<HTMLElement>(".no")!;
  const drafts = new Map<string, { of: string; text: string }>(); // what was not saved, and for which text of the file
  let path = "", file = "", start = ""; // start: the file's text the way the text field gives it back
  root.append(box);

  // Puts a text in the field, with the cursor at the first conflict.
  function show(text: string): void {
    area.value = text;
    const at = Math.max(0, area.value.search(/^<{7} /m)), above = area.value.slice(0, at).split("\n").length - 1;
    area.focus();
    area.setSelectionRange(at, at);
    area.scrollTop = (above / area.value.split("\n").length) * area.scrollHeight;
  }
  // True when the window can close.
  function save(): boolean {
    const text = area.value && !area.value.endsWith("\n") ? `${area.value}\n` : area.value;
    if (area.value === start || text === file) return true;
    const r = page.save(path, text);
    no.textContent = r.code ? r.lines.map((l) => l.spans.map((s) => s.text).join("")).join(" ") : "";
    if (!r.code) start = area.value;
    return !r.code;
  }

  old.querySelector("button")!.addEventListener("click", () => { old.hidden = true; show(file); });
  area.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); box.querySelector<HTMLButtonElement>('[value="save"]')!.click(); }
  });
  box.querySelector("form")!.addEventListener("submit", (e) => { if ((e.submitter as HTMLButtonElement).value && !save()) e.preventDefault(); });
  box.addEventListener("close", () => {
    if (area.value === start) drafts.delete(path);
    else drafts.set(path, { of: file, text: area.value });
    if (box.returnValue) page.saved();
    else root.querySelector<HTMLElement>("[data-edit]")?.focus();
  });
  return {
    open(to, text) {
      const draft = drafts.get(to), again = draft?.of === text;
      path = to;
      file = area.value = text;
      start = area.value;
      title.textContent = to;
      no.textContent = box.returnValue = "";
      old.hidden = !again;
      box.showModal();
      show(again ? draft!.text : text);
    },
  };
}
